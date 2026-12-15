//! Ready-made diagram scripts (templates/*.json): a starting point to copy and change instead of writing from nothing.
use serde_json::Value;

pub const TEMPLATES: &[(&str, &str)] = &[
    ("agent-loop", include_str!("../../templates/agent-loop.json")),
    ("ci-cd-pipeline", include_str!("../../templates/ci-cd-pipeline.json")),
    ("erd-booking", include_str!("../../templates/erd-booking.json")),
    ("incident-timeline", include_str!("../../templates/incident-timeline.json")),
    ("login-flow", include_str!("../../templates/login-flow.json")),
    ("microservices-events", include_str!("../../templates/microservices-events.json")),
    ("payment-webhook", include_str!("../../templates/payment-webhook.json")),
    ("pr-diff", include_str!("../../templates/pr-diff.json")),
    ("project-roadmap", include_str!("../../templates/project-roadmap.json")),
    ("pros-cons", include_str!("../../templates/pros-cons.json")),
    ("rag-pipeline", include_str!("../../templates/rag-pipeline.json")),
    ("session-recap", include_str!("../../templates/session-recap.json")),
    ("tech-stack-mindmap", include_str!("../../templates/tech-stack-mindmap.json")),
    ("web-3-tier", include_str!("../../templates/web-3-tier.json")),
];

fn parse(raw: &str) -> Value {
    serde_json::from_str(raw).unwrap_or(Value::Null)
}

/// One line per template: name · type · what it shows.
pub fn list() -> String {
    TEMPLATES
        .iter()
        .map(|(n, raw)| {
            let v = parse(raw);
            format!("{n} · {} · {} — {}", v["template"]["type"].as_str().unwrap_or("?"), v["title"].as_str().unwrap_or(""), v["template"]["about"].as_str().unwrap_or(""))
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// The script of a template, without the "template" info block.
pub fn get(name: &str) -> Option<Value> {
    let k = name.trim().to_lowercase().replace([' ', '_'], "-");
    TEMPLATES.iter().find(|(n, _)| *n == k).map(|(_, raw)| {
        let mut v = parse(raw);
        if let Some(o) = v.as_object_mut() {
            o.remove("template");
        }
        v
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_template_is_listed_and_valid() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../templates");
        let files: Vec<String> = std::fs::read_dir(dir).unwrap().flatten().map(|e| e.file_name().to_string_lossy().trim_end_matches(".json").to_string()).collect();
        assert_eq!(files.len(), TEMPLATES.len(), "templates/ and TEMPLATES differ: add the new file to src/templates.rs");
        for f in &files {
            let v = get(f).unwrap_or_else(|| panic!("{f} is not in TEMPLATES"));
            let r = crate::validate::check(&v);
            assert!(r.ok() && r.warnings.is_empty(), "{f}: {:?} {:?}", r.errors, r.warnings);
        }
        assert!(list().lines().count() == TEMPLATES.len());
        assert!(get("Web 3 tier").is_some());
    }
}
