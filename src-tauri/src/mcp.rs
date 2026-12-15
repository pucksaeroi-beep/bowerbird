//! MCP server (Streamable HTTP, JSON responses) on 127.0.0.1 so Claude Code can make animations.
//!   claude mcp add --transport http bowerbird http://127.0.0.1:7436/mcp
//! The expensive model only says what it wants; Haiku writes the script, so a whole video costs ~฿0.1.

use crate::{ai, validate, Core};
use anyhow::{anyhow, Result};
use axum::{extract::State, http::StatusCode, response::IntoResponse, routing::post, Json, Router};
use base64::Engine;
use serde_json::{json, Value};
use std::sync::Arc;

pub const DEFAULT_PORT: u16 = 7436;

pub fn port() -> u16 {
    std::env::var("BOWERBIRD_MCP_PORT").ok().and_then(|v| v.parse().ok()).unwrap_or(DEFAULT_PORT)
}

pub fn url() -> String {
    format!("http://127.0.0.1:{}/mcp", port())
}

pub async fn serve(core: Arc<Core>) {
    let app = Router::new().route("/mcp", post(handle).get(|| async { StatusCode::METHOD_NOT_ALLOWED })).with_state(core);
    match tokio::net::TcpListener::bind(("127.0.0.1", port())).await {
        Ok(l) => {
            let _ = axum::serve(l, app).await;
        }
        Err(e) => eprintln!("bowerbird: MCP port {} busy: {e}", port()),
    }
}

async fn handle(State(core): State<Arc<Core>>, Json(req): Json<Value>) -> impl IntoResponse {
    if let Some(batch) = req.as_array() {
        let mut out = vec![];
        for r in batch {
            if let Some(v) = dispatch(&core, r).await {
                out.push(v);
            }
        }
        return (StatusCode::OK, Json(Value::Array(out))).into_response();
    }
    match dispatch(&core, &req).await {
        Some(v) => (StatusCode::OK, Json(v)).into_response(),
        None => StatusCode::ACCEPTED.into_response(),
    }
}

async fn dispatch(core: &Arc<Core>, req: &Value) -> Option<Value> {
    let id = req.get("id").cloned()?;
    let method = req.get("method").and_then(Value::as_str).unwrap_or("");
    let result = match method {
        "initialize" => Ok(json!({
            "protocolVersion": req.pointer("/params/protocolVersion").and_then(Value::as_str).unwrap_or("2025-06-18"),
            "capabilities": { "tools": { "listChanged": false } },
            "serverInfo": { "name": "bowerbird", "version": env!("CARGO_PKG_VERSION") },
            "instructions": INSTRUCTIONS,
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tools() })),
        "tools/call" => {
            let name = req.pointer("/params/name").and_then(Value::as_str).unwrap_or("");
            let args = req.pointer("/params/arguments").cloned().unwrap_or(json!({}));
            Ok(match call(core, name, &args).await {
                Ok(content) => json!({ "content": content }),
                Err(e) => json!({ "content": [text(format!("Error: {e}"))], "isError": true }),
            })
        }
        _ => Err(json!({ "code": -32601, "message": format!("method not found: {method}") })),
    };
    Some(match result {
        Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
        Err(e) => json!({ "jsonrpc": "2.0", "id": id, "error": e }),
    })
}

const INSTRUCTIONS: &str = "Bowerbird draws animated technical diagrams — architecture, logic flows, sequence diagrams, \
database ERDs, code walkthroughs, text summaries, timelines/roadmaps, mindmaps and before/after diffs — that play step by step, and exports them as an HTML page (click through the steps, or \
autoplay), MP4/GIF video, PNG or SVG. You give only the structure (boxes, groups, edges, steps); Bowerbird lays it out with \
ELK, adds logos and animates it with Remotion. Workflow: 1) read what you need (code, docs, or a Claude Code session via \
read_session); 2) call diagram_guide once for the format, and list_templates / get_template for a ready-made script to start \
from; 3) create_diagram — it returns a preview image of every step, so \
look at it and call create_diagram again with the same id to fix things; 4) export (steps | html | mp4 | gif | png | svg). \
Older mode: create_animation turns a plain description into a cartoon-style explainer video (Haiku writes it).";

fn tool(name: &str, desc: &str, props: Value, required: &[&str]) -> Value {
    json!({ "name": name, "description": desc, "inputSchema": { "type": "object", "properties": props, "required": required } })
}

fn tools() -> Vec<Value> {
    let preview = json!({ "type": "boolean", "description": "Also return a contact sheet image of the result (renders 4 frames, a few seconds)" });
    let scene = json!({
        "type": "object",
        "properties": {
            "title": { "type": "string" },
            "diagram": { "type": "object", "description": "{type: architecture|flow|sequence|erd|code|summary|timeline|mindmap|diff, animate: {enter, focus, packet, edges}, ...} — see diagram_guide" },
            "mascot": { "type": ["string", "object"], "description": "Optional presenter character: pip|nova|bolt|mo|bowie|hoot, or {who, side, color}" },
            "steps": { "type": "array", "items": { "type": "object" }, "description": "[{say, show, flow, focus, note, zoom, seconds, mascot: {mood, pose, say}}] or for code [{title, say, lines, vars}]" }
        },
        "required": ["diagram"]
    });
    vec![
        tool(
            "diagram_guide",
            "How to describe a diagram for create_diagram: the diagram types (architecture, flow, sequence, erd, code, summary = a page of readable text, timeline = roadmap / history, mindmap, diff = before/after), steps, animation presets, the mascot presenter, and the logo/icon catalog. Read it once before your first create_diagram.",
            json!({}),
            &[],
        ),
        tool(
            "create_diagram",
            "Draw animated diagrams from a structure you write (no coordinates: Bowerbird lays them out, adds logos and animates each step). \
Returns the id, an outline, any problems to fix, and (preview, on by default) one image with the end of every step. \
Pass id to replace an existing diagram with a new version.",
            json!({
                "title": { "type": "string" },
                "scenes": { "type": "array", "items": scene, "description": "One diagram per scene; 1–5 scenes" },
                "theme": { "type": "string", "enum": ["light", "dark", "paper", "blueprint", "candy"] },
                "aspect": { "type": "string", "enum": ["16:9", "9:16", "1:1"] },
                "id": { "type": "string", "description": "Update this diagram (keeps the history)" },
                "preview": { "type": "boolean", "description": "Return a preview image (default true)" }
            }),
            &["title", "scenes"],
        ),
        tool(
            "list_assets",
            "Logos and icons you can use as a node's \"asset\". query: a word (\"aws\", \"queue\", \"db\") or a category (database, messaging, cloud, devops, language, framework, ai, saas, generic). Empty: everything.",
            json!({ "query": { "type": "string" } }),
            &[],
        ),
        tool(
            "list_templates",
            "Ready-made diagram scripts (web 3-tier, microservices, CI/CD, RAG, login flow, payment sequence, ERD, agent loop, roadmap, incident timeline, tech mindmap, PR diff, session recap, pros/cons). Pick one, get_template, change the names, then create_diagram.",
            json!({}),
            &[],
        ),
        tool("get_template", "The JSON script of a template from list_templates, to edit and pass to create_diagram.", json!({ "name": { "type": "string" } }), &["name"]),
        tool(
            "read_session",
            "Read a Claude Code session transcript as short text (user requests, Claude's replies, tool calls and files), to summarise or diagram it. Without id: lists recent sessions.",
            json!({ "id": { "type": "string", "description": "Session id (or its first 8+ characters) or a path to a .jsonl" }, "max_chars": { "type": "integer", "description": "Default 40000" } }),
            &[],
        ),
        tool(
            "create_animation",
            "Describe what to explain; Haiku writes the animation script and Bowerbird saves it as a new project. Returns the project id and an outline.",
            json!({
                "prompt": { "type": "string", "description": "What to explain and how, in any language (the video uses the same language)" },
                "aspect": { "type": "string", "enum": ["16:9", "9:16", "1:1"] },
                "theme": { "type": "string", "enum": ["light", "dark", "paper", "blueprint", "candy"] },
                "seconds": { "type": "integer", "description": "Rough total length" },
                "model": { "type": "string", "description": "Override the script writer (default claude-haiku-5-5)" },
                "preview": preview,
            }),
            &["prompt"],
        ),
        tool(
            "edit_animation",
            "Change an existing animation with an instruction (\"make scene 2 show a packet going to the database\", \"use dark theme\"). Haiku rewrites the script; the old version stays in the history.",
            json!({ "id": { "type": "string" }, "instruction": { "type": "string" }, "preview": preview }),
            &["id", "instruction"],
        ),
        tool("preview", "Contact sheet image: for diagrams the end of every step, otherwise frames spread over the movie.", json!({ "id": { "type": "string" }, "frames": { "type": "integer", "description": "2–8 frames spread evenly (default: every step for diagrams, 4 otherwise)" } }), &["id"]),
        tool(
            "export",
            "Render to a file in ~/Movies/Bowerbird and return its path. steps = one HTML page where the viewer clicks/arrow-keys through the steps; \
html = a self-contained page that plays by itself (both embed with an iframe); mp4/webm/gif = video (needs Node.js); png = one frame \
(diagrams: the finished picture); svg = the finished diagram as a vector file per scene.",
            json!({ "id": { "type": "string" }, "format": { "type": "string", "enum": ["steps", "html", "mp4", "gif", "webm", "png", "svg"] }, "frame": { "type": "integer", "description": "png only: frame number (30 per second)" } }),
            &["id", "format"],
        ),
        tool("list_animations", "List saved animations (id, title, aspect, versions, cost so far).", json!({}), &[]),
        tool("get_script", "The current JSON script of an animation.", json!({ "id": { "type": "string" } }), &["id"]),
        tool("guide", "The cartoon-explainer script format (elements, characters, icons) for set_script. For diagrams use diagram_guide.", json!({}), &[]),
        tool(
            "set_script",
            "Save a script you wrote (format: see guide). Checked first; errors are returned so you can fix them. Without id it creates a new animation.",
            json!({ "script": { "type": ["object", "string"] }, "id": { "type": "string" }, "preview": preview }),
            &["script"],
        ),
    ]
}

fn text(s: impl Into<String>) -> Value {
    json!({ "type": "text", "text": s.into() })
}

fn string<'a>(a: &'a Value, k: &str) -> Result<&'a str> {
    a.get(k).and_then(Value::as_str).filter(|s| !s.trim().is_empty()).ok_or_else(|| anyhow!("missing text: {k}"))
}

fn summary(p: &crate::store::Project) -> String {
    let v = &p.versions[p.current];
    let mut s = format!(
        "Animation \"{}\" (id {}), version {} of {}.\n{}",
        p.title,
        p.id,
        p.current + 1,
        p.versions.len(),
        validate::outline(&v.script).join("\n")
    );
    if v.cost_usd > 0.0 {
        s += &format!("\nWritten by {} in {:.1}s for ${:.4} ({} repair rounds).", v.model, v.ms as f64 / 1000.0, v.cost_usd, v.repairs);
    }
    if !v.warnings.is_empty() {
        s += &format!("\nWarnings:\n- {}", v.warnings.join("\n- "));
    }
    s
}

fn is_diagram(script: &Value) -> bool {
    script.get("scenes").and_then(Value::as_array).is_some_and(|a| a.iter().any(|s| s.get("diagram").is_some()))
}

/// frames 0 = the end of every step (diagrams).
async fn sheet(core: &Arc<Core>, id: &str, frames: u32) -> Result<Value> {
    let p = core.store.get(id)?;
    let script = p.script().cloned().ok_or_else(|| anyhow!("no script yet"))?;
    let n = if frames == 0 && is_diagram(&script) { 0 } else { frames.clamp(2, 8) };
    let png = core.renderer().sheet(&script, n, 0.3).await?;
    Ok(json!({ "type": "image", "mimeType": "image/png", "data": base64::engine::general_purpose::STANDARD.encode(png) }))
}

async fn with_preview(core: &Arc<Core>, a: &Value, p: &crate::store::Project) -> Vec<Value> {
    let mut out = vec![text(summary(p))];
    if a.get("preview").and_then(Value::as_bool) == Some(true) {
        match sheet(core, &p.id, if p.script().is_some_and(is_diagram) { 0 } else { 4 }).await {
            Ok(img) => out.push(img),
            Err(e) => out.push(text(format!("(preview failed: {e})"))),
        }
    }
    out
}

async fn call(core: &Arc<Core>, name: &str, a: &Value) -> Result<Vec<Value>> {
    match name {
        "create_animation" => {
            let opts = ai::Opts {
                aspect: a.get("aspect").and_then(Value::as_str).map(String::from),
                theme: a.get("theme").and_then(Value::as_str).map(String::from),
                seconds: a.get("seconds").and_then(Value::as_u64).map(|v| v as u32),
                model: a.get("model").and_then(Value::as_str).map(String::from),
                mode: Some("movie".into()),
            };
            let p = core.generate(None, string(a, "prompt")?, &opts, "mcp").await?;
            Ok(with_preview(core, a, &p).await)
        }
        "edit_animation" => {
            let p = core.generate(Some(string(a, "id")?), string(a, "instruction")?, &ai::Opts::default(), "mcp").await?;
            Ok(with_preview(core, a, &p).await)
        }
        "preview" => {
            let n = a.get("frames").and_then(Value::as_u64).unwrap_or(0) as u32;
            Ok(vec![sheet(core, string(a, "id")?, n).await?])
        }
        "export" => {
            let fmt = string(a, "format")?;
            let frame = a.get("frame").and_then(Value::as_u64).map(|v| v as u32);
            let path = core.export(string(a, "id")?, fmt, frame).await?;
            let mut out = vec![text(format!("Saved {}", path.display()))];
            if fmt == "png" {
                if let Ok(b) = std::fs::read(&path) {
                    out.push(json!({ "type": "image", "mimeType": "image/png", "data": base64::engine::general_purpose::STANDARD.encode(b) }));
                }
            }
            Ok(out)
        }
        "list_animations" => {
            let list = core.store.list();
            if list.is_empty() {
                return Ok(vec![text("No animations yet.")]);
            }
            Ok(vec![text(
                list.iter()
                    .map(|s| format!("{} — {} ({}, {} versions, ${:.4})", s.id, s.title, s.aspect, s.versions, s.cost_usd))
                    .collect::<Vec<_>>()
                    .join("\n"),
            )])
        }
        "get_script" => {
            let p = core.store.get(string(a, "id")?)?;
            Ok(vec![text(serde_json::to_string_pretty(p.script().unwrap_or(&Value::Null))?)])
        }
        "guide" => Ok(vec![text(ai::SPEC)]),
        "diagram_guide" => Ok(vec![text(format!("{}\n\n## Asset catalog (node \"asset\")\n{}", ai::DIAGRAM_SPEC, crate::diagram::catalog_text()))]),
        "list_assets" => {
            let q = a.get("query").and_then(Value::as_str).unwrap_or("");
            let found = crate::diagram::search_assets(q);
            Ok(vec![text(if found.is_empty() { format!("Nothing matches \"{q}\". Categories: database, messaging, cloud, devops, language, framework, ai, saas, generic.") } else { found.join(", ") })])
        }
        "list_templates" => Ok(vec![text(format!("Templates (name · type · title — what it shows):\n{}", crate::templates::list()))]),
        "get_template" => {
            let n = string(a, "name")?;
            let v = crate::templates::get(n).ok_or_else(|| anyhow!("no template \"{n}\"; list_templates shows them"))?;
            Ok(vec![text(serde_json::to_string_pretty(&v)?)])
        }
        "read_session" => match a.get("id").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
            None => Ok(vec![text(format!("Recent Claude Code sessions (id · folder · first request):\n{}", crate::session::recent(15)))]),
            Some(id) => {
                let max = a.get("max_chars").and_then(Value::as_u64).unwrap_or(40_000).clamp(2_000, 200_000) as usize;
                let path = crate::session::find(id)?;
                Ok(vec![text(crate::session::condense(&path, max)?)])
            }
        },
        "create_diagram" => {
            let mut script = json!({ "title": string(a, "title")?, "scenes": a.get("scenes").cloned().unwrap_or(json!([])) });
            for k in ["theme", "aspect"] {
                if let Some(v) = a.get(k).and_then(Value::as_str) {
                    script[k] = json!(v);
                }
            }
            if !script["scenes"].as_array().is_some_and(|x| !x.is_empty()) {
                return Err(anyhow!("scenes must be a non-empty array of {{title, diagram, steps}}"));
            }
            if script["scenes"].as_array().unwrap().iter().any(|s| s.get("diagram").is_none()) {
                return Err(anyhow!("every scene needs a \"diagram\" object (see diagram_guide)"));
            }
            let id = a.get("id").and_then(Value::as_str).filter(|s| !s.is_empty());
            let (p, _) = core.set_script(id, script, "diagram", "create_diagram (MCP)")?;
            let mut out = vec![text(summary(&p) + "\nNext: look at the preview; fix with create_diagram(id); then export (steps | html | mp4 | gif | png | svg).")];
            if a.get("preview").and_then(Value::as_bool) != Some(false) {
                match sheet(core, &p.id, 0).await {
                    Ok(img) => out.push(img),
                    Err(e) => out.push(text(format!("(preview failed: {e})"))),
                }
            }
            Ok(out)
        }
        "set_script" => {
            let script = match a.get("script") {
                Some(Value::String(s)) => validate::extract(s).map_err(|e| anyhow!(e))?,
                Some(v @ Value::Object(_)) => v.clone(),
                _ => return Err(anyhow!("script must be a JSON object")),
            };
            let id = a.get("id").and_then(Value::as_str).filter(|s| !s.is_empty());
            let (p, _) = core.set_script(id, script, "mcp", "set_script (MCP)")?;
            Ok(with_preview(core, a, &p).await)
        }
        _ => Err(anyhow!("unknown tool {name}")),
    }
}
