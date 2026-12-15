//! Turns scripts into files: MP4 / GIF / WebM / PNG through Remotion (Node), and a self-contained HTML page.
//! The Remotion renderer is installed once into Application Support on first use (npm, about 1 minute);
//! Remotion downloads its own headless Chrome the first time it renders.

use anyhow::{anyhow, Context, Result};
use serde_json::Value;
use std::path::{Path, PathBuf};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

pub const REMOTION_VERSION: &str = "4.0.544";

#[derive(Clone)]
pub struct Renderer {
    /// folder with dist-remotion/, dist-player/ and renderer/render.mjs
    pub assets: PathBuf,
    /// Application Support/Bowerbird
    pub data: PathBuf,
}

pub fn find_node() -> Option<PathBuf> {
    let home = dirs::home_dir().unwrap_or_default();
    for p in ["/opt/homebrew/bin/node", "/usr/local/bin/node"] {
        if Path::new(p).exists() {
            return Some(p.into());
        }
    }
    // newest nvm node
    if let Ok(rd) = std::fs::read_dir(home.join(".nvm/versions/node")) {
        let mut v: Vec<PathBuf> = rd.flatten().map(|e| e.path().join("bin/node")).filter(|p| p.exists()).collect();
        v.sort_by_key(|p| {
            p.parent().and_then(|b| b.parent()).and_then(|d| d.file_name()).map(|n| {
                n.to_string_lossy().trim_start_matches('v').split('.').map(|x| x.parse::<u32>().unwrap_or(0)).collect::<Vec<_>>()
            })
        });
        if let Some(p) = v.pop() {
            return Some(p);
        }
    }
    let volta = home.join(".volta/bin/node");
    if volta.exists() {
        return Some(volta);
    }
    crate::ai::login_shell_which("node")
}

impl Renderer {
    fn script_path(&self) -> PathBuf {
        self.assets.join("renderer/render.mjs")
    }

    /// Where render.mjs runs from, so that `import '@remotion/renderer'` resolves.
    fn runtime(&self) -> PathBuf {
        if self.assets.join("node_modules/@remotion/renderer").exists() {
            self.assets.join("renderer") // dev checkout: the repo's node_modules
        } else {
            self.data.join("renderer")
        }
    }

    pub fn status(&self) -> Value {
        let node = find_node();
        let rt = self.runtime();
        let installed = rt.join("node_modules/@remotion/renderer").exists() || self.assets.join("node_modules/@remotion/renderer").exists();
        serde_json::json!({
            "node": node.map(|p| p.to_string_lossy().to_string()),
            "installed": installed,
            "bundle": self.assets.join("dist-remotion/index.html").exists(),
            "player": self.assets.join("dist-player/player.js").exists(),
        })
    }

    async fn ensure(&self, progress: &(dyn Fn(f64, &str) + Send + Sync)) -> Result<(PathBuf, PathBuf)> {
        let node = find_node().ok_or_else(|| anyhow!("ต้องมี Node.js ก่อนจึงจะทำวิดีโอได้ (brew install node) ส่วน HTML ใช้ได้เลย"))?;
        let rt = self.runtime();
        if rt.starts_with(&self.data) {
            std::fs::create_dir_all(&rt)?;
            std::fs::copy(self.script_path(), rt.join("render.mjs")).context("copy render.mjs")?;
            if !rt.join("node_modules/@remotion/renderer").exists() {
                progress(0.0, "กำลังติดตั้งตัว render (ครั้งแรกครั้งเดียว ~1 นาที)…");
                std::fs::write(
                    rt.join("package.json"),
                    format!("{{\"name\":\"bowerbird-renderer\",\"private\":true,\"type\":\"module\",\"dependencies\":{{\"@remotion/renderer\":\"{REMOTION_VERSION}\"}}}}"),
                )?;
                let npm = node.with_file_name("npm");
                let out = Command::new(&npm)
                    .args(["install", "--no-audit", "--no-fund", "--loglevel", "error"])
                    .current_dir(&rt)
                    .env("PATH", path_with(&node))
                    .output()
                    .await
                    .context("npm")?;
                if !out.status.success() {
                    return Err(anyhow!("ติดตั้งตัว render ไม่สำเร็จ: {}", String::from_utf8_lossy(&out.stderr).trim()));
                }
            }
            return Ok((node, rt.join("render.mjs")));
        }
        Ok((node, self.script_path()))
    }

    /// Renders a script to `out` (format from its extension: mp4, gif, webm, png). `frame` for png.
    pub async fn render(&self, script: &Value, out: &Path, frame: Option<u32>, progress: impl Fn(f64, &str) + Send + Sync) -> Result<PathBuf> {
        let (node, js) = self.ensure(&progress).await?;
        let tmp = std::env::temp_dir().join(format!("bowerbird-script-{}.json", crate::store::now()));
        std::fs::write(&tmp, serde_json::to_vec(script)?)?;
        let fmt = out.extension().and_then(|e| e.to_str()).unwrap_or("mp4").to_lowercase();
        let mut cmd = Command::new(&node);
        cmd.arg(&js)
            .arg("--bundle").arg(self.assets.join("dist-remotion"))
            .arg("--script").arg(&tmp)
            .arg("--out").arg(out)
            .arg("--format").arg(&fmt);
        if let Some(f) = frame {
            cmd.arg("--frame").arg(f.to_string());
        }
        let res = self.run(cmd, &node, &progress).await;
        let _ = std::fs::remove_file(&tmp);
        res?;
        Ok(out.to_path_buf())
    }

    /// Standalone SVG files of the diagram scenes (final picture). Needs only Node.
    pub async fn svg(&self, script: &Value, out: &Path) -> Result<PathBuf> {
        let node = find_node().ok_or_else(|| anyhow!("ต้องมี Node.js ก่อนจึงจะทำ SVG ได้ (brew install node)"))?;
        let js = self.assets.join("dist-svg/svg.mjs");
        if !js.exists() {
            return Err(anyhow!("dist-svg/svg.mjs missing (npm run build)"));
        }
        let tmp = std::env::temp_dir().join(format!("bowerbird-script-{}.json", crate::store::now()));
        std::fs::write(&tmp, serde_json::to_vec(script)?)?;
        let o = Command::new(&node).arg(&js).arg("--script").arg(&tmp).arg("--out").arg(out).output().await.context("node")?;
        let _ = std::fs::remove_file(&tmp);
        let line = String::from_utf8_lossy(&o.stdout).lines().last().unwrap_or("").to_string();
        let v: Value = serde_json::from_str(&line).unwrap_or(Value::Null);
        if let Some(e) = v.get("error").and_then(Value::as_str) {
            return Err(anyhow!("SVG ไม่สำเร็จ: {e}"));
        }
        if !o.status.success() {
            return Err(anyhow!("SVG ไม่สำเร็จ: {}", String::from_utf8_lossy(&o.stderr).lines().next().unwrap_or("")));
        }
        Ok(out.to_path_buf())
    }

    /// A contact sheet (PNG bytes) of `n` frames across the movie, small, for an AI to look at.
    /// n = 0: the end of every diagram step instead.
    pub async fn sheet(&self, script: &Value, n: u32, scale: f64) -> Result<Vec<u8>> {
        let (node, js) = self.ensure(&|_, _| {}).await?;
        let stamp = crate::store::now();
        let tmp = std::env::temp_dir().join(format!("bowerbird-script-{stamp}.json"));
        let png = std::env::temp_dir().join(format!("bowerbird-sheet-{stamp}.png"));
        std::fs::write(&tmp, serde_json::to_vec(script)?)?;
        let mut cmd = Command::new(&node);
        cmd.arg(&js)
            .arg("--bundle").arg(self.assets.join("dist-remotion"))
            .arg("--script").arg(&tmp)
            .arg("--out").arg(&png)
            .arg("--sheet").arg(if n == 0 { "stops".to_string() } else { n.to_string() })
            .arg("--scale").arg(scale.to_string());
        let res = self.run(cmd, &node, &|_, _| {}).await;
        let _ = std::fs::remove_file(&tmp);
        res?;
        let bytes = std::fs::read(&png)?;
        let _ = std::fs::remove_file(&png);
        Ok(bytes)
    }

    async fn run(&self, mut cmd: Command, node: &Path, progress: &(dyn Fn(f64, &str) + Send + Sync)) -> Result<()> {
        // Remotion keeps its browser in <cwd>/.remotion; a GUI app starts in "/", which is read-only
        let cwd = self.data.join("renderer");
        let _ = std::fs::create_dir_all(&cwd);
        let mut child = cmd
            .current_dir(&cwd)
            .env("PATH", path_with(node))
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .context("node")?;
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let mut error = None;
        while let Some(line) = lines.next_line().await? {
            let Ok(v) = serde_json::from_str::<Value>(&line) else { continue };
            if let Some(p) = v.get("progress").and_then(Value::as_f64) {
                let stage = v.get("stage").and_then(Value::as_str).unwrap_or("rendering");
                progress(p, if stage == "download-browser" { "กำลังโหลด Chrome สำหรับ render (ครั้งแรก)…" } else { "กำลัง render…" });
            } else if let Some(s) = v.get("stage").and_then(Value::as_str) {
                progress(0.0, match s {
                    "browser" => "กำลังเตรียม…",
                    "rendering" => "กำลัง render…",
                    _ => "กำลังเตรียม…",
                });
            }
            if let Some(e) = v.get("error").and_then(Value::as_str) {
                error = Some(e.lines().next().unwrap_or(e).to_string());
            }
        }
        let st = child.wait().await?;
        if let Some(e) = error {
            return Err(anyhow!("render ไม่สำเร็จ: {e}"));
        }
        if !st.success() {
            return Err(anyhow!("render ไม่สำเร็จ (exit {})", st.code().unwrap_or(-1)));
        }
        Ok(())
    }

    /// A single HTML file that plays the movie: player, fonts and script inlined. Works offline and in an iframe.
    pub fn html(&self, script: &Value, title: &str, steps: bool) -> Result<String> {
        let js = std::fs::read_to_string(self.assets.join("dist-player/player.js")).context("dist-player/player.js missing (npm run build)")?;
        let css = std::fs::read_to_string(self.assets.join("dist-player/bowerbird.css")).unwrap_or_default();
        let (w, h) = match script.get("aspect").and_then(Value::as_str).unwrap_or("16:9") {
            "9:16" => (9, 16),
            "1:1" => (1, 1),
            "4:5" => (4, 5),
            _ => (16, 9),
        };
        let data = serde_json::to_string(script)?.replace("</", "<\\/");
        let esc = title.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
        Ok(format!(
            r#"<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Bowerbird">
<title>{esc}</title>
<style>{css}
html,body{{margin:0;height:100%;background:#0f1013}}
body{{display:flex;align-items:center;justify-content:center}}
#bowerbird{{width:min(100vw, calc((100vh - {bar}px) * {w} / {h}));}}
</style>
</head>
<body>
<div id="bowerbird"></div>
<script>{js}</script>
<script>
// Bowerbird.mount(element, script, {{ mode: "auto" | "steps", autoplay, loop, controls }})
Bowerbird.mount(document.getElementById("bowerbird"), {data}, {{ mode: "{mode}", autoplay: true, loop: true, controls: true }});
</script>
</body>
</html>
"#,
            js = js.replace("</script", "<\\/script"),
            mode = if steps { "steps" } else { "auto" },
            bar = if steps { 72 } else { 0 },
        ))
    }
}

fn path_with(node: &Path) -> String {
    format!("{}:/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin", node.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default())
}

/// A safe file name from a title.
pub fn file_name(title: &str) -> String {
    // Thai vowel and tone marks are not "alphanumeric" but belong to the word
    let t: String = title.chars().map(|c| if c.is_alphanumeric() || ('\u{0E00}'..='\u{0E7F}').contains(&c) || c == ' ' || c == '-' { c } else { ' ' }).collect();
    let t = t.split_whitespace().collect::<Vec<_>>().join(" ");
    let t: String = t.chars().take(60).collect();
    if t.is_empty() { "bowerbird".into() } else { t }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn file_names_are_safe() {
        assert_eq!(file_name("HTTPS ทำงาน/ยังไง?"), "HTTPS ทำงาน ยังไง");
        assert_eq!(file_name("../../"), "bowerbird");
        assert_eq!(file_name("ทำงานอย่างไร"), "ทำงานอย่างไร");
    }

    #[test]
    fn html_escapes_script_end() {
        let dir = std::env::temp_dir().join(format!("bb-html-{}", crate::store::now()));
        std::fs::create_dir_all(dir.join("dist-player")).unwrap();
        std::fs::write(dir.join("dist-player/player.js"), "window.Bowerbird={mount(){}}").unwrap();
        let r = Renderer { assets: dir.clone(), data: dir.clone() };
        let html = r.html(&serde_json::json!({"aspect": "9:16", "scenes": [{"elements": [{"type": "text", "text": "</script><b>"}]}]}), "a<b", false).unwrap();
        assert!(!html.contains("</script><b>"));
        assert!(html.contains("a&lt;b"));
        assert!(html.contains("calc((100vh - 0px) * 9 / 16)"));
        std::fs::remove_dir_all(dir).ok();
    }
}
