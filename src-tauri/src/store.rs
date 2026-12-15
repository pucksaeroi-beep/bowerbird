//! Settings and projects on disk, under ~/Library/Application Support/Bowerbird.
//! A project keeps every version of its script, so any step can be undone.

use anyhow::{anyhow, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// "auto" (API key if set, else Claude Code), "api", "claude-code"
    pub auth: String,
    pub api_key: String,
    pub model: String,
    pub effort: String,
    pub export_dir: String,
    pub mcp: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            auth: "auto".into(),
            api_key: String::new(),
            model: "claude-haiku-5-5".into(),
            effort: "low".into(),
            export_dir: String::new(),
            mcp: true,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Version {
    pub at: u64,
    /// create | edit | manual | mcp
    pub kind: String,
    pub prompt: String,
    pub model: String,
    pub via: String,
    pub cost_usd: f64,
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub ms: u64,
    pub repairs: u32,
    pub warnings: Vec<String>,
    pub script: Value,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Project {
    pub id: String,
    pub title: String,
    pub created: u64,
    pub updated: u64,
    pub current: usize,
    pub versions: Vec<Version>,
}

impl Project {
    pub fn script(&self) -> Option<&Value> {
        self.versions.get(self.current).map(|v| &v.script)
    }
    pub fn total_cost(&self) -> f64 {
        self.versions.iter().map(|v| v.cost_usd).sum()
    }
}

#[derive(Serialize)]
pub struct Summary {
    pub id: String,
    pub title: String,
    pub updated: u64,
    pub versions: usize,
    pub aspect: String,
    pub cost_usd: f64,
}

pub fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

pub struct Store {
    pub root: PathBuf,
    lock: Mutex<()>,
}

impl Store {
    pub fn new() -> Self {
        let root = std::env::var("BOWERBIRD_DATA").map(PathBuf::from).unwrap_or_else(|_| {
            dirs::data_dir().unwrap_or_else(|| PathBuf::from(".")).join("Bowerbird")
        });
        let _ = std::fs::create_dir_all(root.join("projects"));
        Store { root, lock: Mutex::new(()) }
    }

    fn settings_path(&self) -> PathBuf {
        self.root.join("settings.json")
    }

    pub fn settings(&self) -> Settings {
        std::fs::read(self.settings_path()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
    }

    pub fn save_settings(&self, s: &Settings) -> Result<()> {
        write_atomic(&self.settings_path(), &serde_json::to_vec_pretty(s)?)
    }

    pub fn export_dir(&self) -> PathBuf {
        let s = self.settings();
        let d = if s.export_dir.trim().is_empty() {
            dirs::video_dir().unwrap_or_else(|| dirs::home_dir().unwrap_or_default().join("Movies")).join("Bowerbird")
        } else {
            PathBuf::from(s.export_dir.trim())
        };
        let _ = std::fs::create_dir_all(&d);
        d
    }

    fn path(&self, id: &str) -> Result<PathBuf> {
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
            return Err(anyhow!("bad project id: {id}"));
        }
        Ok(self.root.join("projects").join(format!("{id}.json")))
    }

    pub fn list(&self) -> Vec<Summary> {
        let mut out = vec![];
        if let Ok(rd) = std::fs::read_dir(self.root.join("projects")) {
            for e in rd.flatten() {
                if e.path().extension().is_some_and(|x| x == "json") {
                    if let Ok(p) = std::fs::read(e.path()).map_err(anyhow::Error::from).and_then(|b| Ok(serde_json::from_slice::<Project>(&b)?)) {
                        out.push(Summary {
                            aspect: p.script().and_then(|s| s.get("aspect")).and_then(Value::as_str).unwrap_or("16:9").into(),
                            cost_usd: p.total_cost(),
                            versions: p.versions.len(),
                            id: p.id,
                            title: p.title,
                            updated: p.updated,
                        });
                    }
                }
            }
        }
        out.sort_by(|a, b| b.updated.cmp(&a.updated));
        out
    }

    pub fn get(&self, id: &str) -> Result<Project> {
        let b = std::fs::read(self.path(id)?).with_context(|| format!("no project {id}"))?;
        Ok(serde_json::from_slice(&b)?)
    }

    pub fn save(&self, p: &Project) -> Result<()> {
        let _g = self.lock.lock().unwrap();
        write_atomic(&self.path(&p.id)?, &serde_json::to_vec_pretty(p)?)
    }

    pub fn create(&self, title: &str) -> Result<Project> {
        let t = now();
        let p = Project { id: format!("p{t:x}"), title: if title.trim().is_empty() { "ไม่มีชื่อ".into() } else { title.trim().into() }, created: t, updated: t, current: 0, versions: vec![] };
        self.save(&p)?;
        Ok(p)
    }

    pub fn delete(&self, id: &str) -> Result<()> {
        std::fs::remove_file(self.path(id)?)?;
        Ok(())
    }

    /// Adds a version and makes it current. Versions after the current one (undone steps) are dropped.
    pub fn push(&self, id: &str, v: Version) -> Result<Project> {
        let mut p = self.get(id)?;
        if !p.versions.is_empty() && p.current + 1 < p.versions.len() {
            p.versions.truncate(p.current + 1);
        }
        if let Some(t) = v.script.get("title").and_then(Value::as_str) {
            if p.versions.is_empty() || p.title == "ไม่มีชื่อ" {
                p.title = t.to_string();
            }
        }
        p.versions.push(v);
        p.current = p.versions.len() - 1;
        p.updated = now();
        self.save(&p)?;
        Ok(p)
    }

    pub fn select(&self, id: &str, index: usize) -> Result<Project> {
        let mut p = self.get(id)?;
        if index >= p.versions.len() {
            return Err(anyhow!("no version {index}"));
        }
        p.current = index;
        p.updated = now();
        self.save(&p)?;
        Ok(p)
    }

    pub fn rename(&self, id: &str, title: &str) -> Result<Project> {
        let mut p = self.get(id)?;
        p.title = title.trim().to_string();
        p.updated = now();
        self.save(&p)?;
        Ok(p)
    }
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn versions_and_undo() {
        let dir = std::env::temp_dir().join(format!("bb-test-{}", now()));
        std::env::set_var("BOWERBIRD_DATA", &dir);
        let s = Store::new();
        let p = s.create("").unwrap();
        let v = |n: i32| Version { script: json!({"title": format!("t{n}"), "scenes": []}), ..Default::default() };
        s.push(&p.id, v(1)).unwrap();
        let p2 = s.push(&p.id, v(2)).unwrap();
        assert_eq!(p2.title, "t1");
        assert_eq!(p2.current, 1);
        s.select(&p.id, 0).unwrap();
        let p3 = s.push(&p.id, v(3)).unwrap();
        assert_eq!(p3.versions.len(), 2, "the undone version is replaced");
        assert_eq!(s.list().len(), 1);
        assert!(s.get("../etc").is_err());
        std::fs::remove_dir_all(dir).ok();
    }
}
