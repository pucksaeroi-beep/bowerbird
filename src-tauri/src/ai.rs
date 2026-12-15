//! Asks a Claude model (Haiku by default) to write or change a movie script.
//! Two ways in: an Anthropic API key (HTTPS through curl) or the Claude Code login (`claude -p`).
//! The reply is checked; real mistakes go back to the model for a fix (at most twice).

use crate::store::Settings;
use crate::validate;
use anyhow::{anyhow, Context, Result};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::time::Instant;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

pub const DIAGRAM_SPEC: &str = include_str!("../../prompt/diagram.md");
pub const SPEC: &str = include_str!("../../prompt/spec.md");

#[derive(Default, Clone, serde::Deserialize)]
#[serde(default)]
pub struct Opts {
    pub aspect: Option<String>,
    pub theme: Option<String>,
    pub seconds: Option<u32>,
    pub model: Option<String>,
    /// "diagram" (architecture / flow / sequence / erd / code) or "movie" (cartoon explainer)
    pub mode: Option<String>,
}

/// The system prompt for diagram scripts: the guide plus the asset catalog.
pub fn diagram_system() -> &'static str {
    static S: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    S.get_or_init(|| {
        format!(
            "You write Bowerbird diagram scripts: JSON that Bowerbird lays out and animates. Reply with the JSON script only.\n\n{DIAGRAM_SPEC}\n\n## Asset catalog (node \"asset\")\n{}",
            crate::diagram::catalog_text()
        )
    })
}

fn is_diagram(v: &Value) -> bool {
    v.get("scenes").and_then(Value::as_array).is_some_and(|a| a.iter().any(|s| s.get("diagram").is_some()))
}

#[derive(Debug, Default, serde::Serialize)]
pub struct Gen {
    pub script: Value,
    pub warnings: Vec<String>,
    pub model: String,
    pub via: String,
    pub cost_usd: f64,
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub ms: u64,
    pub repairs: u32,
}

struct Reply {
    text: String,
    cost: f64,
    input: u64,
    output: u64,
}

pub fn brief(prompt: &str, o: &Opts) -> String {
    let mut s = format!("Make a Bowerbird script for this request:\n<request>\n{}\n</request>\n", prompt.trim());
    match o.aspect.as_deref() {
        Some(a) if !a.is_empty() && a != "auto" => s += &format!("Aspect: {a}.\n"),
        _ => s += "Aspect: choose (16:9 unless the request mentions Reels, TikTok, Shorts, Stories or vertical).\n",
    }
    match o.theme.as_deref() {
        Some(t) if !t.is_empty() && t != "auto" => s += &format!("Theme: {t}.\n"),
        _ => s += "Theme: choose one that suits the topic.\n",
    }
    if let Some(n) = o.seconds.filter(|n| *n > 0) {
        s += &format!("Length: about {n} seconds in total.\n");
    }
    s += "Write the visible text in the language of the request. Reply with the JSON script only.";
    s
}

pub fn edit_brief(current: &Value, instruction: &str) -> String {
    format!(
        "Current script:\n{}\n\nChange it as asked below. Keep everything the request does not mention. \
Reply with the full updated script (JSON only).\n<request>\n{}\n</request>",
        serde_json::to_string(current).unwrap_or_default(),
        instruction.trim()
    )
}

fn price(model: &str) -> (f64, f64) {
    let m = model.to_lowercase();
    if m.contains("haiku-5") { (0.10, 0.50) }
    else if m.contains("haiku") { (1.0, 5.0) }
    else if m.contains("sonnet") { (2.0, 10.0) }
    else if m.contains("opus-5-5") { (4.0, 20.0) }
    else if m.contains("opus") { (5.0, 25.0) }
    else if m.contains("fable") { (8.0, 40.0) }
    else { (1.0, 5.0) }
}

/// Which way in will be used: ("api", key) or ("claude-code", path to claude).
pub fn route(s: &Settings) -> Result<(String, String)> {
    let key = if s.api_key.trim().is_empty() { std::env::var("ANTHROPIC_API_KEY").unwrap_or_default() } else { s.api_key.trim().to_string() };
    match s.auth.as_str() {
        "api" => {
            if key.is_empty() { return Err(anyhow!("ยังไม่ได้ใส่ API key (ตั้งค่า → การเชื่อมต่อ)")); }
            Ok(("api".into(), key))
        }
        "claude-code" => Ok(("claude-code".into(), find_claude().ok_or_else(|| anyhow!("ไม่พบ Claude Code (คำสั่ง claude) บนเครื่องนี้"))?.to_string_lossy().into())),
        _ => {
            if !key.is_empty() { return Ok(("api".into(), key)); }
            if let Some(c) = find_claude() { return Ok(("claude-code".into(), c.to_string_lossy().into())); }
            Err(anyhow!("ยังไม่มีทางเรียก Claude: ใส่ API key หรือติดตั้ง Claude Code แล้ว login"))
        }
    }
}

pub fn find_claude() -> Option<PathBuf> {
    let home = dirs::home_dir().unwrap_or_default();
    let cands = [
        home.join(".local/bin/claude"),
        home.join(".claude/local/claude"),
        PathBuf::from("/opt/homebrew/bin/claude"),
        PathBuf::from("/usr/local/bin/claude"),
    ];
    cands.into_iter().find(|p| p.exists()).or_else(|| login_shell_which("claude"))
}

pub fn login_shell_which(name: &str) -> Option<PathBuf> {
    let out = std::process::Command::new("/bin/zsh").args(["-lc", &format!("command -v {name}")]).output().ok()?;
    let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (!p.is_empty() && PathBuf::from(&p).exists()).then(|| PathBuf::from(p))
}

/// Generates (or edits, when `current` is given) a script.
pub async fn write_script(s: &Settings, prompt: &str, o: &Opts, current: Option<&Value>, progress: impl Fn(&str)) -> Result<Gen> {
    let (via, cred) = route(s)?;
    let model = o.model.clone().filter(|m| !m.is_empty()).unwrap_or_else(|| s.model.clone());
    let effort = if s.effort.is_empty() { "low".to_string() } else { s.effort.clone() };
    let diagram = match current {
        Some(c) => is_diagram(c),
        None => o.mode.as_deref() != Some("movie"),
    };
    let system: &str = if diagram { diagram_system() } else { SPEC };
    let first = match current {
        Some(c) => edit_brief(c, prompt),
        None if diagram => brief(prompt, o).replace("Make a Bowerbird script", "Make a Bowerbird diagram script (one or more diagram scenes with steps)"),
        None => brief(prompt, o),
    };
    let started = Instant::now();
    let mut g = Gen { model: model.clone(), via: via.clone(), ..Default::default() };
    let mut msgs: Vec<Value> = vec![json!({"role": "user", "content": first})];
    progress(if current.is_some() { "กำลังแก้บท…" } else { "กำลังเขียนบท…" });
    for attempt in 0..3 {
        let reply = if via == "api" { call_api(&cred, &model, &effort, system, &msgs).await? } else { call_cli(&cred, &model, &effort, system, &msgs).await? };
        g.cost_usd += reply.cost;
        g.input_tokens += reply.input;
        g.output_tokens += reply.output;
        let problem = match validate::extract(&reply.text) {
            Ok(v) => {
                let r = validate::check(&v);
                if r.ok() || attempt == 2 {
                    if !r.ok() {
                        // last try: keep it, the renderer skips what it can't draw
                        g.warnings.extend(r.errors.iter().map(|e| format!("(ยังไม่ถูก) {e}")));
                    }
                    g.warnings.extend(r.warnings);
                    g.script = v;
                    g.ms = started.elapsed().as_millis() as u64;
                    return Ok(g);
                }
                format!("That script has problems:\n- {}\nReply with the full corrected script (JSON only).", r.errors.join("\n- "))
            }
            Err(e) => {
                if attempt == 2 {
                    return Err(anyhow!("โมเดลตอบกลับมาไม่ใช่บท JSON ({e})"));
                }
                format!("I could not read that: {e}. Reply with the JSON script only, starting with {{.")
            }
        };
        g.repairs += 1;
        progress(&format!("ตรวจเจอจุดผิด กำลังให้แก้ (รอบ {})…", attempt + 1));
        msgs.push(json!({"role": "assistant", "content": reply.text}));
        msgs.push(json!({"role": "user", "content": problem}));
    }
    unreachable!()
}

async fn call_api(key: &str, model: &str, effort: &str, system: &str, msgs: &[Value]) -> Result<Reply> {
    let body = json!({
        "model": model,
        "max_tokens": 16000,
        "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
        "messages": msgs,
        "output_config": {"effort": effort},
    });
    let tmp = std::env::temp_dir().join(format!("bowerbird-req-{}.json", crate::store::now()));
    std::fs::write(&tmp, serde_json::to_vec(&body)?)?;
    let mut child = Command::new("/usr/bin/curl")
        .args(["-sS", "--max-time", "240", "-K", "-", "https://api.anthropic.com/v1/messages", "--data-binary"])
        .arg(format!("@{}", tmp.display()))
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .context("curl")?;
    // the key goes through stdin, never the command line
    let cfg = format!(
        "header = \"x-api-key: {}\"\nheader = \"anthropic-version: 2023-06-01\"\nheader = \"content-type: application/json\"\n",
        key.replace(['"', '\n', '\\'], "")
    );
    child.stdin.take().unwrap().write_all(cfg.as_bytes()).await?;
    let out = child.wait_with_output().await?;
    let _ = std::fs::remove_file(&tmp);
    if !out.status.success() {
        return Err(anyhow!("เชื่อมต่อ API ไม่ได้: {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    let v: Value = serde_json::from_slice(&out.stdout).context("API reply")?;
    if let Some(e) = v.get("error") {
        return Err(anyhow!("API: {}", e.get("message").and_then(Value::as_str).unwrap_or("error")));
    }
    if v.get("stop_reason").and_then(Value::as_str) == Some("refusal") {
        return Err(anyhow!("โมเดลปฏิเสธคำขอนี้"));
    }
    let text: String = v.get("content").and_then(Value::as_array).map(|a| {
        a.iter().filter(|b| b.get("type").and_then(Value::as_str) == Some("text")).filter_map(|b| b.get("text").and_then(Value::as_str)).collect::<Vec<_>>().join("")
    }).unwrap_or_default();
    let u = v.get("usage").cloned().unwrap_or(json!({}));
    let g = |k: &str| u.get(k).and_then(Value::as_u64).unwrap_or(0);
    let (pi, po) = price(model);
    let cost = (g("input_tokens") as f64 * pi + g("cache_creation_input_tokens") as f64 * pi * 1.25 + g("cache_read_input_tokens") as f64 * pi * 0.1
        + g("output_tokens") as f64 * po) / 1e6;
    Ok(Reply { text, cost, input: g("input_tokens") + g("cache_creation_input_tokens") + g("cache_read_input_tokens"), output: g("output_tokens") })
}

async fn call_cli(claude: &str, model: &str, effort: &str, system: &str, msgs: &[Value]) -> Result<Reply> {
    // claude -p takes one prompt: replay the conversation as text
    let mut prompt = String::new();
    for (i, m) in msgs.iter().enumerate() {
        let c = m.get("content").and_then(Value::as_str).unwrap_or("");
        if i == 0 {
            prompt += c;
        } else if m.get("role").and_then(Value::as_str) == Some("assistant") {
            prompt += &format!("\n\nYour previous reply:\n{c}");
        } else {
            prompt += &format!("\n\n{c}");
        }
    }
    let spec = std::env::temp_dir().join(if std::ptr::eq(system, SPEC) { "bowerbird-spec.md" } else { "bowerbird-diagram-spec.md" });
    std::fs::write(&spec, system)?;
    let mut child = Command::new(claude)
        .args(["-p", "--model", model, "--effort", effort, "--system-prompt-file"])
        .arg(&spec)
        .args(["--tools", "", "--output-format", "json", "--no-session-persistence", "--strict-mcp-config", "--setting-sources", ""])
        .current_dir(std::env::temp_dir())
        .env("PATH", format!("{}:/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin", std::env::var("PATH").unwrap_or_default()))
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .context("claude")?;
    child.stdin.take().unwrap().write_all(prompt.as_bytes()).await?;
    let out = tokio::time::timeout(std::time::Duration::from_secs(300), child.wait_with_output()).await.map_err(|_| anyhow!("Claude Code ตอบช้าเกิน 5 นาที"))??;
    let v: Value = serde_json::from_slice(&out.stdout).map_err(|_| {
        anyhow!("Claude Code: {}", String::from_utf8_lossy(&out.stderr).lines().last().unwrap_or("no reply"))
    })?;
    if v.get("is_error").and_then(Value::as_bool) == Some(true) {
        return Err(anyhow!("Claude Code: {}", v.get("result").and_then(Value::as_str).unwrap_or("error")));
    }
    let u = v.get("usage").cloned().unwrap_or(json!({}));
    let g = |k: &str| u.get(k).and_then(Value::as_u64).unwrap_or(0);
    Ok(Reply {
        text: v.get("result").and_then(Value::as_str).unwrap_or("").to_string(),
        cost: v.get("total_cost_usd").and_then(Value::as_f64).unwrap_or(0.0),
        input: g("input_tokens") + g("cache_creation_input_tokens") + g("cache_read_input_tokens"),
        output: g("output_tokens"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn brief_mentions_choices() {
        let b = brief("อธิบาย DNS", &Opts { aspect: Some("9:16".into()), theme: None, seconds: Some(30), model: None, mode: None });
        assert!(b.contains("9:16") && b.contains("30 seconds") && b.contains("อธิบาย DNS"));
    }

    #[test]
    fn haiku_is_cheap() {
        assert_eq!(price("claude-haiku-5-5"), (0.10, 0.50));
        assert!(price("claude-opus-5-5").0 > 1.0);
    }

    #[test]
    fn spec_lists_every_type() {
        for t in validate::TYPES {
            assert!(SPEC.contains(&format!("\n{t} ")) || SPEC.contains(&format!("\n{t}\t")) || SPEC.contains(&format!("{t}  ")), "spec misses {t}");
        }
    }
}
