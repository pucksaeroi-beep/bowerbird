pub mod ai;
pub mod diagram;
pub mod mcp;
pub mod render;
pub mod session;
pub mod store;
pub mod templates;
pub mod validate;

use anyhow::{anyhow, Result};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::{Arc, OnceLock};
use store::{Project, Settings, Store, Version};
use tauri::{Emitter, Manager, State};

/// Everything the window and the MCP server share.
pub struct Core {
    pub store: Store,
    pub renderer: OnceLock<render::Renderer>,
    pub app: OnceLock<tauri::AppHandle>,
}

impl Core {
    pub fn new() -> Arc<Self> {
        Arc::new(Core { store: Store::new(), renderer: OnceLock::new(), app: OnceLock::new() })
    }

    pub fn renderer(&self) -> &render::Renderer {
        self.renderer.get().expect("renderer not ready")
    }

    pub fn emit(&self, event: &str, payload: Value) {
        if let Some(a) = self.app.get() {
            let _ = a.emit(event, payload);
        }
    }

    fn job(&self, id: &str, kind: &str, stage: &str, progress: f64) {
        self.emit("job", json!({ "id": id, "kind": kind, "stage": stage, "progress": progress }));
    }

    /// Writes a new script (no project id, or an empty project) or changes the current one.
    pub async fn generate(&self, id: Option<&str>, prompt: &str, opts: &ai::Opts, kind: &str) -> Result<Project> {
        if prompt.trim().is_empty() {
            return Err(anyhow!("พิมพ์สิ่งที่อยากให้อธิบายก่อน"));
        }
        let p = match id {
            Some(id) => self.store.get(id)?,
            None => self.store.create("")?,
        };
        self.emit("projects", json!({}));
        let current = p.script().cloned();
        let pid = p.id.clone();
        let res = ai::write_script(&self.store.settings(), prompt, opts, current.as_ref(), |s| self.job(&pid, "write", s, 0.0)).await;
        let g = match res {
            Ok(g) => g,
            Err(e) => {
                self.emit("job", json!({ "id": pid, "kind": "write", "error": e.to_string() }));
                return Err(e);
            }
        };
        let v = Version {
            at: store::now(),
            kind: if current.is_some() { "edit".into() } else { kind.into() },
            prompt: prompt.trim().into(),
            model: g.model,
            via: g.via,
            cost_usd: g.cost_usd,
            input_tokens: g.input_tokens,
            output_tokens: g.output_tokens,
            ms: g.ms,
            repairs: g.repairs,
            warnings: g.warnings,
            script: g.script,
        };
        let p = self.store.push(&pid, v)?;
        self.emit("job", json!({ "id": pid, "kind": "write", "done": true }));
        self.emit("projects", json!({ "id": pid }));
        Ok(p)
    }

    /// Saves a script written by hand (or by another AI through MCP). Refuses scripts with errors.
    pub fn set_script(&self, id: Option<&str>, script: Value, kind: &str, note: &str) -> Result<(Project, validate::Report)> {
        let r = validate::check(&script);
        if !r.ok() {
            return Err(anyhow!("บทยังมีจุดผิด:\n- {}", r.errors.join("\n- ")));
        }
        let pid = match id {
            Some(id) => self.store.get(id)?.id,
            None => self.store.create("")?.id,
        };
        let v = Version { at: store::now(), kind: kind.into(), prompt: note.into(), warnings: r.warnings.clone(), script, ..Default::default() };
        let p = self.store.push(&pid, v)?;
        self.emit("projects", json!({ "id": pid }));
        Ok((p, r))
    }

    /// Exports the current script: mp4 | gif | webm | png | html (plays) | steps (html, one step per click) | svg.
    /// Returns the file (for svg with several diagram scenes, the first; the others are name-2.svg, …).
    pub async fn export(&self, id: &str, format: &str, frame: Option<u32>) -> Result<PathBuf> {
        let p = self.store.get(id)?;
        let script = p.script().cloned().ok_or_else(|| anyhow!("โปรเจกต์นี้ยังไม่มีบท"))?;
        let fmt = format.to_lowercase();
        if !["mp4", "gif", "webm", "png", "html", "steps", "svg"].contains(&fmt.as_str()) {
            return Err(anyhow!("format must be mp4, gif, webm, png, html, steps or svg"));
        }
        let dir = self.store.export_dir();
        let base = render::file_name(&p.title);
        let (stem, ext) = if fmt == "steps" { (format!("{base} (steps)"), "html") } else { (base.clone(), fmt.as_str()) };
        let mut out = dir.join(format!("{stem}.{ext}"));
        let mut n = 2;
        while out.exists() {
            out = dir.join(format!("{stem} {n}.{ext}"));
            n += 1;
        }
        if fmt == "html" || fmt == "steps" {
            std::fs::write(&out, self.renderer().html(&script, &p.title, fmt == "steps")?)?;
            return Ok(out);
        }
        if fmt == "svg" {
            return self.renderer().svg(&script, &out).await;
        }
        self.job(id, "render", "กำลังเตรียม…", 0.0);
        let res = self.renderer().render(&script, &out, frame, |pr, st| self.job(id, "render", st, pr)).await;
        match res {
            Ok(path) => {
                self.emit("job", json!({ "id": id, "kind": "render", "done": true, "path": path }));
                Ok(path)
            }
            Err(e) => {
                self.emit("job", json!({ "id": id, "kind": "render", "error": e.to_string() }));
                Err(e)
            }
        }
    }
}

type C<'a> = State<'a, Arc<Core>>;
type Res<T> = Result<T, String>;

fn err(e: anyhow::Error) -> String {
    e.to_string()
}

#[tauri::command]
fn app_info(core: C) -> Value {
    let s = core.store.settings();
    let route = ai::route(&s).map(|(via, _)| via).map_err(|e| e.to_string());
    json!({
        "version": env!("CARGO_PKG_VERSION"),
        "data": core.store.root,
        "exportDir": core.store.export_dir(),
        "route": route.as_ref().ok(),
        "routeError": route.as_ref().err(),
        "claudeCode": ai::find_claude().map(|p| p.to_string_lossy().to_string()),
        "renderer": core.renderer().status(),
        "mcp": { "url": mcp::url(), "command": format!("claude mcp add --transport http bowerbird {}", mcp::url()), "on": s.mcp },
    })
}

#[tauri::command]
fn settings_get(core: C) -> Settings {
    core.store.settings()
}

#[tauri::command]
fn settings_set(core: C, settings: Settings) -> Res<Settings> {
    core.store.save_settings(&settings).map_err(err)?;
    Ok(settings)
}

#[tauri::command]
fn projects(core: C) -> Vec<store::Summary> {
    core.store.list()
}

#[tauri::command]
fn project(core: C, id: String) -> Res<Project> {
    core.store.get(&id).map_err(err)
}

#[tauri::command]
fn project_new(core: C) -> Res<Project> {
    core.store.create("").map_err(err)
}

#[tauri::command]
fn project_delete(core: C, id: String) -> Res<()> {
    core.store.delete(&id).map_err(err)
}

#[tauri::command]
fn project_rename(core: C, id: String, title: String) -> Res<Project> {
    core.store.rename(&id, &title).map_err(err)
}

#[tauri::command]
fn version_select(core: C, id: String, index: usize) -> Res<Project> {
    core.store.select(&id, index).map_err(err)
}

#[tauri::command]
async fn generate(core: C<'_>, id: Option<String>, prompt: String, opts: ai::Opts) -> Res<Project> {
    core.generate(id.as_deref(), &prompt, &opts, "create").await.map_err(err)
}

#[tauri::command]
fn script_set(core: C, id: String, script: String, note: Option<String>) -> Res<Project> {
    let v = validate::extract(&script).map_err(|e| e.to_string())?;
    let note = note.filter(|n| !n.trim().is_empty()).unwrap_or_else(|| "แก้บทเอง".into());
    core.set_script(Some(&id), v, "manual", &note).map(|(p, _)| p).map_err(err)
}

#[tauri::command]
fn script_check(script: String) -> Value {
    match validate::extract(&script) {
        Ok(v) => json!(validate::check(&v)),
        Err(e) => json!({ "errors": [e], "warnings": [] }),
    }
}

#[tauri::command]
async fn export(core: C<'_>, id: String, format: String) -> Res<String> {
    core.export(&id, &format, None).await.map(|p| p.to_string_lossy().to_string()).map_err(err)
}

#[tauri::command]
fn reveal(path: String) -> Res<()> {
    std::process::Command::new("/usr/bin/open").arg("-R").arg(&path).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn open_path(path: String) -> Res<()> {
    std::process::Command::new("/usr/bin/open").arg(&path).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn open_url(url: String) -> Res<()> {
    if !url.starts_with("https://") {
        return Err("only https links".into());
    }
    std::process::Command::new("/usr/bin/open").arg(&url).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn run() {
    let core = Core::new();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(core.clone())
        .setup(move |app| {
            let _ = core.app.set(app.handle().clone());
            // packaged app: Resources/; dev: the repo
            let res = app.path().resource_dir().ok().filter(|d| d.join("dist-remotion").exists());
            let assets = res.unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(".."));
            let _ = core.renderer.set(render::Renderer { assets, data: core.store.root.clone() });
            if core.store.settings().mcp {
                tauri::async_runtime::spawn(mcp::serve(core.clone()));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info, settings_get, settings_set, projects, project, project_new, project_delete, project_rename, version_select,
            generate, script_set, script_check, export, reveal, open_path, open_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running Bowerbird");
}
