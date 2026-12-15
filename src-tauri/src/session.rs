//! Reads Claude Code session transcripts (~/.claude/projects/*/<id>.jsonl) into a short text an AI can
//! summarise and draw: what the user asked, what Claude said, and which tools touched which files.

use anyhow::{anyhow, Result};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

fn projects() -> PathBuf {
    dirs::home_dir().unwrap_or_default().join(".claude/projects")
}

fn all_sessions() -> Vec<(PathBuf, SystemTime)> {
    let mut out = vec![];
    if let Ok(rd) = std::fs::read_dir(projects()) {
        for d in rd.flatten() {
            if let Ok(files) = std::fs::read_dir(d.path()) {
                for f in files.flatten() {
                    let p = f.path();
                    if p.extension().and_then(|e| e.to_str()) == Some("jsonl") {
                        let t = f.metadata().and_then(|m| m.modified()).unwrap_or(SystemTime::UNIX_EPOCH);
                        out.push((p, t));
                    }
                }
            }
        }
    }
    out.sort_by(|a, b| b.1.cmp(&a.1));
    out
}

/// A session by id (or the start of one), or a path to a .jsonl file.
pub fn find(id: &str) -> Result<PathBuf> {
    let id = id.trim();
    let p = Path::new(id);
    if p.is_file() {
        return Ok(p.to_path_buf());
    }
    let k = id.trim_end_matches(".jsonl").to_lowercase();
    if k.len() < 4 {
        return Err(anyhow!("give at least 4 characters of the session id"));
    }
    all_sessions()
        .into_iter()
        .find(|(p, _)| p.file_stem().and_then(|s| s.to_str()).is_some_and(|s| s.to_lowercase().starts_with(&k)))
        .map(|(p, _)| p)
        .ok_or_else(|| anyhow!("no Claude Code session starts with \"{id}\" in ~/.claude/projects"))
}

fn user_text(m: &Value) -> Option<String> {
    let c = m.get("content")?;
    let t = match c {
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().filter(|b| b.get("type").and_then(Value::as_str) == Some("text")).filter_map(|b| b.get("text").and_then(Value::as_str)).collect::<Vec<_>>().join("\n"),
        _ => return None,
    };
    let t = t.trim();
    // harness noise, not something the person typed
    if t.is_empty() || t.starts_with("<local-command") || t.starts_with("<command-") || t.starts_with("<system-reminder") || t.starts_with("Caveat:") {
        return None;
    }
    Some(t.to_string())
}

fn clip(s: &str, n: usize) -> String {
    let s = s.trim();
    if s.chars().count() <= n {
        return s.to_string();
    }
    format!("{}…", s.chars().take(n).collect::<String>())
}

fn tool_line(b: &Value) -> String {
    let name = b.get("name").and_then(Value::as_str).unwrap_or("tool");
    let i = b.get("input").cloned().unwrap_or(Value::Null);
    let pick = ["file_path", "path", "command", "pattern", "url", "query", "description", "prompt", "skill"]
        .iter()
        .find_map(|k| i.get(*k).and_then(Value::as_str).map(|v| clip(&v.replace('\n', " "), 110)));
    match pick {
        Some(p) => format!("  · {name}: {p}"),
        None => format!("  · {name}"),
    }
}

pub fn first_line(path: &Path) -> (String, String) {
    let Ok(text) = std::fs::read_to_string(path) else { return (String::new(), String::new()) };
    let mut cwd = String::new();
    for l in text.lines() {
        let Ok(v) = serde_json::from_str::<Value>(l) else { continue };
        if cwd.is_empty() {
            if let Some(c) = v.get("cwd").and_then(Value::as_str) {
                cwd = c.to_string();
            }
        }
        if v.get("type").and_then(Value::as_str) == Some("user") {
            if let Some(t) = v.get("message").and_then(user_text) {
                return (cwd, clip(&t.replace('\n', " "), 100));
            }
        }
    }
    (cwd, String::new())
}

/// Most recent sessions: "id · cwd · first request".
pub fn recent(n: usize) -> String {
    all_sessions()
        .into_iter()
        .take(n)
        .map(|(p, _)| {
            let (cwd, first) = first_line(&p);
            format!("{} · {} · {}", p.file_stem().and_then(|s| s.to_str()).unwrap_or(""), cwd, first)
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// The conversation as plain text, at most `max` characters (keeps the start and the end when cut).
pub fn condense(path: &Path, max: usize) -> Result<String> {
    let text = std::fs::read_to_string(path)?;
    let mut lines: Vec<String> = vec![];
    let (mut users, mut replies, mut tools) = (0, 0, 0);
    let mut cwd = String::new();
    for l in text.lines() {
        let Ok(v) = serde_json::from_str::<Value>(l) else { continue };
        if v.get("isSidechain").and_then(Value::as_bool) == Some(true) {
            continue;
        }
        if cwd.is_empty() {
            if let Some(c) = v.get("cwd").and_then(Value::as_str) {
                cwd = c.to_string();
            }
        }
        match v.get("type").and_then(Value::as_str) {
            Some("user") => {
                if let Some(t) = v.get("message").and_then(user_text) {
                    users += 1;
                    lines.push(format!("\nUSER: {}", clip(&t, 1500)));
                }
            }
            Some("assistant") => {
                let Some(blocks) = v.pointer("/message/content").and_then(Value::as_array) else { continue };
                for b in blocks {
                    match b.get("type").and_then(Value::as_str) {
                        Some("text") => {
                            let t = b.get("text").and_then(Value::as_str).unwrap_or("").trim();
                            if !t.is_empty() {
                                replies += 1;
                                lines.push(format!("CLAUDE: {}", clip(t, 1200)));
                            }
                        }
                        Some("tool_use") => {
                            tools += 1;
                            lines.push(tool_line(b));
                        }
                        _ => {}
                    }
                }
            }
            _ => {}
        }
    }
    let id = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    let head = format!("Session {id}\nFolder: {cwd}\n{users} user messages, {replies} replies, {tools} tool calls\n");
    let mut body = lines.join("\n");
    let n = body.chars().count();
    if n > max {
        let a = max * 35 / 100;
        let b = max - a;
        let start: String = body.chars().take(a).collect();
        let end: String = body.chars().skip(n - b).collect();
        body = format!("{start}\n\n… ({} characters of the middle left out) …\n\n{end}", n - max);
    }
    Ok(format!("{head}{body}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn condenses_a_transcript() {
        let dir = std::env::temp_dir().join(format!("bb-sess-{}", crate::store::now()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("abcd1234-x.jsonl");
        let lines = [
            r#"{"type":"user","cwd":"/tmp/proj","message":{"role":"user","content":"ทำ API ให้หน่อย"}}"#,
            r#"{"type":"user","message":{"role":"user","content":"<local-command-stdout>x</local-command-stdout>"}}"#,
            r#"{"type":"assistant","message":{"content":[{"type":"thinking","thinking":"secret"},{"type":"text","text":"Sure"},{"type":"tool_use","name":"Edit","input":{"file_path":"src/api.ts"}}]}}"#,
            r#"{"type":"user","message":{"role":"user","content":[{"type":"tool_result","content":"ok"}]}}"#,
        ];
        std::fs::write(&p, lines.join("\n")).unwrap();
        let t = condense(&p, 10_000).unwrap();
        assert!(t.contains("USER: ทำ API ให้หน่อย"));
        assert!(t.contains("CLAUDE: Sure"));
        assert!(t.contains("· Edit: src/api.ts"));
        assert!(!t.contains("secret") && !t.contains("local-command"));
        assert!(t.contains("Folder: /tmp/proj"));
        assert_eq!(find(p.to_str().unwrap()).unwrap(), p);
        std::fs::remove_dir_all(dir).ok();
    }
}
