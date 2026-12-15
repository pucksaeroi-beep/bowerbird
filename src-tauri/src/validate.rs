//! Checks a movie script before it is saved, so the model can be asked to fix real mistakes.
//! Errors break the movie (unknown types, arrows to nothing); warnings are cosmetic.
//! Keep the type list in sync with src/scene/normalize.ts.

use serde_json::Value;
use std::collections::HashSet;

pub const TYPES: &[&str] = &[
    "title", "text", "node", "icon", "emoji", "character", "arrow", "packet", "steps", "timeline", "list", "bar", "line", "pie",
    "counter", "progress", "code", "terminal", "table", "callout", "svg",
];

const ALIASES: &[(&str, &str)] = &[
    ("box", "node"), ("card", "node"), ("service", "node"), ("block", "node"), ("shape", "node"), ("label", "text"),
    ("paragraph", "text"), ("heading", "title"), ("headline", "title"), ("chart", "bar"), ("bar-chart", "bar"), ("bars", "bar"),
    ("line-chart", "line"), ("pie-chart", "pie"), ("donut", "pie"), ("number", "counter"), ("stat", "counter"), ("kpi", "counter"),
    ("bullets", "list"), ("checklist", "list"), ("bubble", "callout"), ("note", "callout"), ("speech", "callout"), ("tip", "callout"),
    ("edge", "arrow"), ("connector", "arrow"), ("link", "arrow"), ("connection", "arrow"), ("person", "character"),
    ("avatar", "character"), ("mascot", "character"), ("token", "packet"), ("message", "packet"), ("dot", "packet"),
    ("console", "terminal"), ("shell", "terminal"), ("snippet", "code"), ("progressbar", "progress"), ("drawing", "svg"),
];

const WHO: &[&str] = &["pip", "nova", "bolt", "mo"];
const MOODS: &[&str] = &["neutral", "happy", "excited", "thinking", "surprised", "sad", "angry"];

#[derive(Debug, Default, serde::Serialize)]
pub struct Report {
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

impl Report {
    pub fn ok(&self) -> bool {
        self.errors.is_empty()
    }
}

/// Pulls the JSON object out of a model reply (a ```json fence or prose around it).
pub fn extract(text: &str) -> Result<Value, String> {
    let mut t = text.trim();
    if let Some(start) = t.find("```") {
        let rest = &t[start + 3..];
        let rest = rest.strip_prefix("json").unwrap_or(rest);
        if let Some(end) = rest.find("```") {
            t = rest[..end].trim();
        }
    }
    let a = t.find('{').ok_or("no JSON object in the reply")?;
    let b = t.rfind('}').ok_or("no JSON object in the reply")?;
    if b <= a {
        return Err("no JSON object in the reply".into());
    }
    serde_json::from_str(&t[a..=b]).map_err(|e| format!("invalid JSON: {e}"))
}

pub fn norm_type(t: &str) -> String {
    let k = t.trim().to_lowercase().replace(' ', "-");
    if TYPES.contains(&k.as_str()) {
        return k;
    }
    for (a, b) in ALIASES {
        if *a == k || a.replace('-', "") == k.replace('-', "") {
            return b.to_string();
        }
    }
    k
}

fn label_of(e: &Value) -> Option<String> {
    for k in ["label", "text", "title", "name"] {
        if let Some(s) = e.get(k).and_then(Value::as_str) {
            return Some(s.trim().to_lowercase());
        }
    }
    None
}

fn s(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

pub fn check(script: &Value) -> Report {
    let mut r = Report::default();
    let Some(obj) = script.as_object() else {
        r.errors.push("the script must be a JSON object".into());
        return r;
    };
    if let Some(a) = obj.get("aspect").and_then(Value::as_str) {
        if !["16:9", "9:16", "1:1", "4:5"].contains(&a) {
            r.errors.push(format!("aspect \"{a}\" must be one of 16:9, 9:16, 1:1"));
        }
    }
    if let Some(t) = obj.get("theme").and_then(Value::as_str) {
        if !["light", "dark", "paper", "blueprint", "candy"].contains(&t) {
            r.warnings.push(format!("theme \"{t}\" is unknown, light is used"));
        }
    }
    let scenes = match obj.get("scenes") {
        Some(Value::Array(a)) if !a.is_empty() => a,
        _ => {
            r.errors.push("\"scenes\" must be a non-empty array".into());
            return r;
        }
    };
    for (si, sc) in scenes.iter().enumerate() {
        let n = si + 1;
        if sc.get("diagram").is_some() {
            crate::diagram::check_scene(n, sc, &mut r);
            continue;
        }
        let Some(els) = sc.get("elements").and_then(Value::as_array) else {
            r.errors.push(format!("scene {n}: \"elements\" must be an array"));
            continue;
        };
        if els.len() > 14 {
            r.warnings.push(format!("scene {n}: {} elements is crowded", els.len()));
        }
        let mut ids: HashSet<String> = HashSet::new();
        let mut labels: HashSet<String> = HashSet::new();
        for e in els {
            if let Some(id) = e.get("id") {
                let id = s(Some(id)).trim().to_lowercase();
                if !id.is_empty() && !ids.insert(id.clone()) {
                    r.errors.push(format!("scene {n}: two elements have id \"{id}\""));
                }
            }
            if let Some(l) = label_of(e) {
                labels.insert(l);
            }
        }
        let exists = |x: &str| {
            let x = x.trim().to_lowercase();
            !x.is_empty() && (ids.contains(&x) || labels.contains(&x))
        };
        for (ei, e) in els.iter().enumerate() {
            let Some(o) = e.as_object() else {
                r.errors.push(format!("scene {n}, element {}: must be an object", ei + 1));
                continue;
            };
            let raw = s(o.get("type").or(o.get("kind")));
            let t = norm_type(&raw);
            let at = format!("scene {n}, element {} ({})", ei + 1, if raw.is_empty() { "no type" } else { &raw });
            if raw.is_empty() && !(o.contains_key("from") && o.contains_key("to")) {
                r.errors.push(format!("{at}: \"type\" is missing"));
                continue;
            }
            if !raw.is_empty() && !TYPES.contains(&t.as_str()) {
                r.errors.push(format!("{at}: unknown type; use one of {}", TYPES.join(", ")));
                continue;
            }
            for k in ["x", "y"] {
                if let Some(v) = o.get(k) {
                    match v.as_f64() {
                        Some(f) if (0.0..=100.0).contains(&f) => {}
                        _ => r.errors.push(format!("{at}: \"{k}\" must be a number from 0 to 100 (percent)")),
                    }
                }
            }
            if o.contains_key("x") != o.contains_key("y") {
                r.warnings.push(format!("{at}: give both x and y, or neither"));
            }
            for k in ["at", "until", "duration"] {
                if let Some(v) = o.get(k) {
                    if v.as_f64().map(|f| f < 0.0).unwrap_or(true) {
                        r.errors.push(format!("{at}: \"{k}\" must be seconds (a number)"));
                    }
                }
            }
            match t.as_str() {
                "arrow" | "packet" => {
                    for k in ["from", "to"] {
                        let v = s(o.get(k));
                        if v.is_empty() {
                            r.errors.push(format!("{at}: \"{k}\" is missing"));
                        } else if !exists(&v) {
                            r.errors.push(format!("{at}: \"{k}\": \"{v}\" is not the id of an element in this scene"));
                        }
                    }
                }
                "callout" => {
                    let v = s(o.get("target"));
                    if !v.is_empty() && !exists(&v) {
                        r.errors.push(format!("{at}: target \"{v}\" is not an element id in this scene"));
                    }
                    if s(o.get("text")).is_empty() {
                        r.errors.push(format!("{at}: \"text\" is missing"));
                    }
                }
                "character" => {
                    let who = s(o.get("who")).to_lowercase();
                    if !who.is_empty() && !WHO.contains(&who.as_str()) {
                        r.warnings.push(format!("{at}: who \"{who}\" is unknown (pip, nova, bolt, mo); pip is used"));
                    }
                    let mood = s(o.get("mood")).to_lowercase();
                    if !mood.is_empty() && !MOODS.contains(&mood.as_str()) {
                        r.warnings.push(format!("{at}: mood \"{mood}\" is unknown"));
                    }
                }
                "steps" | "timeline" | "list" => {
                    if !o.get("items").or(o.get("steps")).map(|v| v.as_array().is_some_and(|a| !a.is_empty())).unwrap_or(false) {
                        r.errors.push(format!("{at}: \"items\" must be a non-empty array"));
                    }
                }
                "bar" | "pie" => {
                    match o.get("data").and_then(Value::as_array) {
                        Some(d) if !d.is_empty() => {
                            for p in d {
                                let v = p.get("value").or(Some(p));
                                if v.and_then(Value::as_f64).is_none() {
                                    r.errors.push(format!("{at}: every data value must be a plain number"));
                                    break;
                                }
                            }
                        }
                        _ => r.errors.push(format!("{at}: \"data\" must be a non-empty array of {{\"label\", \"value\"}}")),
                    }
                }
                "line" => {
                    let ok = o.get("series").and_then(Value::as_array).is_some_and(|a| {
                        !a.is_empty() && a.iter().all(|sr| sr.get("values").and_then(Value::as_array).is_some_and(|v| v.iter().all(|x| x.is_number())))
                    }) || o.get("data").and_then(Value::as_array).is_some_and(|a| !a.is_empty());
                    if !ok {
                        r.errors.push(format!("{at}: needs \"series\": [{{\"name\", \"values\": [numbers]}}] and \"labels\""));
                    }
                }
                "code" => {
                    if s(o.get("code")).is_empty() {
                        r.errors.push(format!("{at}: \"code\" is missing"));
                    }
                }
                "terminal" => {
                    if !o.get("lines").is_some_and(|v| v.as_array().is_some_and(|a| !a.is_empty())) {
                        r.errors.push(format!("{at}: \"lines\" must be a non-empty array"));
                    }
                }
                "table" => {
                    if !o.get("rows").is_some_and(|v| v.is_array()) {
                        r.errors.push(format!("{at}: \"rows\" must be an array of arrays"));
                    }
                }
                "counter" => {
                    if o.get("to").or(o.get("value")).and_then(Value::as_f64).is_none() {
                        r.errors.push(format!("{at}: \"to\" must be a number"));
                    }
                }
                _ => {}
            }
        }
        if let Some(cam) = sc.get("camera").and_then(Value::as_array) {
            for c in cam {
                let v = s(c.get("target"));
                if !v.is_empty() && !exists(&v) {
                    r.errors.push(format!("scene {n}: camera target \"{v}\" is not an element id"));
                }
            }
        }
    }
    r
}

/// A one-line description of each scene, for MCP replies and the app's history.
pub fn outline(script: &Value) -> Vec<String> {
    script
        .get("scenes")
        .and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .enumerate()
                .map(|(i, sc)| {
                    if sc.get("diagram").is_some() {
                        let title = s(sc.get("title"));
                        return format!("{}. {} [{}]", i + 1, if title.is_empty() { "(no title)" } else { &title }, crate::diagram::outline(sc));
                    }
                    let types: Vec<String> = sc
                        .get("elements")
                        .and_then(Value::as_array)
                        .map(|els| els.iter().map(|e| norm_type(&s(e.get("type")))).collect())
                        .unwrap_or_default();
                    let title = s(sc.get("title"));
                    let cap = s(sc.get("caption"));
                    format!("{}. {} [{}] {}", i + 1, if title.is_empty() { "(no title)" } else { &title }, types.join(", "), cap)
                })
                .collect()
        })
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn extracts_from_fence_and_prose() {
        let v = extract("Here you go:\n```json\n{\"scenes\": []}\n```\nEnjoy").unwrap();
        assert!(v.get("scenes").is_some());
        assert!(extract("no json").is_err());
    }

    #[test]
    fn good_script_passes() {
        let v = json!({"scenes": [{"elements": [
            {"id": "a", "type": "node", "label": "App", "x": 20, "y": 50},
            {"type": "box", "label": "DB", "x": 80, "y": 50},
            {"type": "arrow", "from": "a", "to": "db"},
            {"type": "bar", "data": [{"label": "x", "value": 3}]}
        ]}]});
        let r = check(&v);
        assert!(r.ok(), "{:?}", r.errors);
    }

    #[test]
    fn finds_real_mistakes() {
        let v = json!({"aspect": "4:3", "scenes": [{"elements": [
            {"type": "hologram"},
            {"type": "arrow", "from": "a", "to": "b"},
            {"type": "node", "label": "x", "x": 140, "y": 20},
            {"type": "bar", "data": [{"label": "x", "value": "lots"}]}
        ]}]});
        let r = check(&v);
        let all = r.errors.join("\n");
        assert!(all.contains("aspect"));
        assert!(all.contains("unknown type"));
        assert!(all.contains("\"from\""));
        assert!(all.contains("0 to 100"));
        assert!(all.contains("plain number"));
    }

    #[test]
    fn empty_is_an_error() {
        assert!(!check(&json!({"scenes": []})).ok());
        assert!(!check(&json!([1, 2])).ok());
    }
}

#[cfg(test)]
mod example_tests {
    /// Every bundled example (most were written by Haiku) must pass the checks.
    #[test]
    fn examples_pass() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../examples");
        let mut n = 0;
        for e in std::fs::read_dir(dir).unwrap().flatten() {
            let v: serde_json::Value = serde_json::from_slice(&std::fs::read(e.path()).unwrap()).unwrap();
            let r = super::check(&v);
            assert!(r.ok(), "{}: {:?}", e.path().display(), r.errors);
            n += 1;
        }
        assert!(n >= 3);
    }
}
