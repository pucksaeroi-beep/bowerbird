//! Checks a `diagram` scene (architecture / flow / sequence / erd / code) so an AI gets precise errors
//! to fix. Mirrors src/diagram/model.ts; the asset list is src/diagram/assets.json.

use crate::validate::Report;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

const ASSETS_JSON: &str = include_str!("../../src/diagram/assets.json");

pub struct Asset {
    pub name: String,
    pub cat: String,
    pub aliases: Vec<String>,
}

pub fn assets() -> &'static Vec<Asset> {
    static A: OnceLock<Vec<Asset>> = OnceLock::new();
    A.get_or_init(|| {
        let v: Vec<Value> = serde_json::from_str(ASSETS_JSON).unwrap_or_default();
        v.iter()
            .map(|a| Asset {
                name: s(a.get("name")),
                cat: s(a.get("cat")),
                aliases: a.get("aliases").and_then(Value::as_array).map(|x| x.iter().map(|y| s(Some(y))).collect()).unwrap_or_default(),
            })
            .collect()
    })
}

fn key(x: &str) -> String {
    x.trim().to_lowercase().chars().map(|c| if c.is_whitespace() || c == '_' || c == '.' { '-' } else { c }).filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '+' || *c == '#').collect()
}
fn flat(x: &str) -> String {
    key(x).replace('-', "")
}

fn index() -> &'static HashMap<String, String> {
    static I: OnceLock<HashMap<String, String>> = OnceLock::new();
    I.get_or_init(|| {
        let mut m = HashMap::new();
        for a in assets() {
            for n in std::iter::once(&a.name).chain(a.aliases.iter()) {
                m.entry(key(n)).or_insert_with(|| a.name.clone());
                m.entry(flat(n)).or_insert_with(|| a.name.clone());
            }
        }
        m
    })
}

/// The catalog name for what a script wrote, if any (same rules as assetFor in assets.ts, minus lucide fallbacks).
pub fn resolve_asset(name: &str) -> Option<String> {
    let i = index();
    if let Some(n) = i.get(&key(name)).or_else(|| i.get(&flat(name))) {
        return Some(n.clone());
    }
    let mut parts: Vec<String> = key(name).split('-').filter(|p| !p.is_empty()).map(String::from).collect();
    parts.sort_by_key(|p| std::cmp::Reverse(p.len()));
    parts.iter().find_map(|p| i.get(p).cloned())
}

/// Asset names containing `q` (or all of a category).
pub fn search_assets(q: &str) -> Vec<String> {
    let q = q.trim().to_lowercase();
    assets()
        .iter()
        .filter(|a| q.is_empty() || a.cat == q || a.name.contains(&q) || a.aliases.iter().any(|x| x.contains(&q)))
        .map(|a| a.name.clone())
        .collect()
}

pub fn catalog_text() -> String {
    let mut by: Vec<(String, Vec<String>)> = Vec::new();
    for a in assets() {
        match by.iter_mut().find(|(c, _)| *c == a.cat) {
            Some((_, v)) => v.push(a.name.clone()),
            None => by.push((a.cat.clone(), vec![a.name.clone()])),
        }
    }
    by.iter().map(|(c, v)| format!("{c}: {}", v.join(", "))).collect::<Vec<_>>().join("\n")
}

fn s(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}
fn arr(v: Option<&Value>) -> Vec<Value> {
    match v {
        Some(Value::Array(a)) => a.clone(),
        Some(Value::Null) | None => vec![],
        Some(x) => vec![x.clone()],
    }
}

const ARROWS: &[&str] = &["<-->", "<==>", "-->>", "-.->", "<->", "->>", "..>", ".->", "-->", "==>", "->", "=>", "~>", "→"];

/// "a -> b -> c: label" → [(a, b), (b, c)]; empty when there is no arrow.
pub fn edge_ends(t: &str) -> Vec<(String, String)> {
    let mut body = t.to_string();
    // the label is after the first ':' that follows the last arrow
    let last_arrow = ARROWS.iter().filter_map(|a| body.rfind(a).map(|i| i + a.len())).max();
    if let Some(la) = last_arrow {
        if let Some(ci) = body[la..].find(':') {
            body.truncate(la + ci);
        }
    }
    let mut parts = vec![];
    let mut cur = String::new();
    let mut i = 0;
    let b = body.as_str();
    while i < b.len() {
        if let Some(a) = ARROWS.iter().find(|a| b[i..].starts_with(**a)) {
            parts.push(cur.trim().to_string());
            cur.clear();
            i += a.len();
        } else {
            let ch = b[i..].chars().next().unwrap();
            cur.push(ch);
            i += ch.len_utf8();
        }
    }
    parts.push(cur.trim().to_string());
    if parts.len() < 2 {
        return vec![];
    }
    parts.windows(2).filter(|w| !w[0].is_empty() && !w[1].is_empty()).map(|w| (w[0].clone(), w[1].clone())).collect()
}

/// "users.id 1--* orders.user_id: x" or "USERS ||--o{ ORDERS : x" → (users, orders)
fn relation_ends(t: &str) -> Option<(String, String)> {
    let body = t.split(" :").next().unwrap_or(t);
    let body = body.split(": ").next().unwrap_or(body);
    let w: Vec<&str> = body.split_whitespace().collect();
    if w.len() >= 3 && (w[1].contains("--") || w[1].contains("..")) {
        return Some((w[0].split('.').next()?.to_string(), w[2].split('.').next()?.to_string()));
    }
    // "a 1--* b" without spaces around the cardinality is also fine: "a 1--*b" is not
    edge_ends(t).first().map(|(a, b)| (a.split('.').next().unwrap_or(a).to_string(), b.split('.').next().unwrap_or(b).to_string()))
}

const TYPES: &[(&str, &str)] = &[
    ("architecture", "architecture"), ("arch", "architecture"), ("system", "architecture"), ("infra", "architecture"),
    ("infrastructure", "architecture"), ("component", "architecture"), ("components", "architecture"), ("c4", "architecture"),
    ("deployment", "architecture"), ("graph", "architecture"), ("dataflow", "architecture"), ("data-flow", "architecture"),
    ("network", "architecture"), ("overview", "architecture"), ("flow", "flow"), ("flowchart", "flow"), ("logic", "flow"),
    ("process", "flow"), ("algorithm", "flow"), ("decision", "flow"), ("state", "flow"), ("state-machine", "flow"),
    ("activity", "flow"), ("sequence", "sequence"), ("sequence-diagram", "sequence"), ("sequencediagram", "sequence"),
    ("interaction", "sequence"), ("erd", "erd"), ("er", "erd"), ("database", "erd"), ("db", "erd"), ("schema", "erd"),
    ("er-diagram", "erd"), ("erdiagram", "erd"), ("tables", "erd"), ("code", "code"), ("code-walkthrough", "code"),
    ("walkthrough", "code"), ("snippet", "code"),
];

pub fn diagram_type(d: &Value) -> String {
    let raw = s(d.get("type").or(d.get("kind"))).to_lowercase().replace(' ', "-");
    if let Some((_, t)) = TYPES.iter().find(|(a, _)| *a == raw) {
        return t.to_string();
    }
    if d.get("messages").is_some() || d.get("actors").is_some() || d.get("participants").is_some() {
        "sequence".into()
    } else if d.get("tables").is_some() || d.get("entities").is_some() {
        "erd".into()
    } else if d.get("code").is_some() {
        "code".into()
    } else {
        "architecture".into()
    }
}

pub fn check_scene(n: usize, sc: &Value, r: &mut Report) {
    let d = sc.get("diagram").unwrap();
    let at = format!("scene {n} (diagram)");
    if !d.is_object() {
        r.errors.push(format!("{at}: \"diagram\" must be an object"));
        return;
    }
    let raw = s(d.get("type").or(d.get("kind")));
    let ty = diagram_type(d);
    if !raw.is_empty() && !TYPES.iter().any(|(a, _)| *a == raw.to_lowercase().replace(' ', "-")) {
        r.warnings.push(format!("{at}: type \"{raw}\" is unknown, {ty} is used (architecture, flow, sequence, erd, code)"));
    }

    // every id (and label) a step or edge may point at
    let mut names: HashSet<String> = HashSet::new();
    let mut ids: HashSet<String> = HashSet::new();
    let mut add = |id: &str, label: &str, r: &mut Report, what: &str| {
        let k = id.trim().to_lowercase();
        if k.is_empty() {
            r.errors.push(format!("{at}: a {what} has no \"id\""));
            return;
        }
        if !ids.insert(k.clone()) {
            r.errors.push(format!("{at}: two {what}s have id \"{id}\""));
        }
        names.insert(k);
        if !label.is_empty() {
            names.insert(label.trim().to_lowercase());
        }
    };
    let check_asset = |v: &Value, r: &mut Report, who: &str| {
        let a = s(v.get("asset").or(v.get("icon")).or(v.get("logo")));
        if !a.is_empty() && resolve_asset(&a).is_none() {
            let similar = search_assets(&a.chars().take(4).collect::<String>().to_lowercase());
            r.warnings.push(format!(
                "{at}: {who}: asset \"{a}\" is not in the catalog{}",
                if similar.is_empty() { " (list_assets shows them)".to_string() } else { format!("; similar: {}", similar.iter().take(6).cloned().collect::<Vec<_>>().join(", ")) }
            ));
        }
    };
    let id_of = |v: &Value| s(v.get("id").or(v.get("name")).or(v.get("key")).or(v.get("label")).or(v.get("title")));
    let label_of = |v: &Value| s(v.get("label").or(v.get("title")).or(v.get("name")));

    let mut node_count = 0;
    match ty.as_str() {
        "architecture" | "flow" => {
            fn walk_groups(g: &Value, out: &mut Vec<Value>, nodes: &mut Vec<Value>) {
                out.push(g.clone());
                for c in arr(g.get("nodes").or(g.get("children")).or(g.get("items"))) {
                    if c.get("nodes").is_some() || c.get("children").is_some() {
                        walk_groups(&c, out, nodes);
                    } else {
                        nodes.push(c);
                    }
                }
                for c in arr(g.get("groups")) {
                    walk_groups(&c, out, nodes);
                }
            }
            let mut groups = vec![];
            let mut nodes = arr(d.get("nodes").or(d.get("components")).or(d.get("services")));
            for g in arr(d.get("groups").or(d.get("zones")).or(d.get("boundaries")).or(d.get("clusters"))) {
                walk_groups(&g, &mut groups, &mut nodes);
            }
            for g in &groups {
                add(&id_of(g), &label_of(g), r, "group");
            }
            let group_ids: HashSet<String> = groups.iter().map(|g| id_of(g).to_lowercase()).collect();
            for nd in &nodes {
                if let Some(t) = nd.as_str() {
                    add(t, "", r, "node");
                    continue;
                }
                add(&id_of(nd), &label_of(nd), r, "node");
                check_asset(nd, r, &format!("node \"{}\"", id_of(nd)));
                let g = s(nd.get("group").or(nd.get("parent")));
                if !g.is_empty() && !group_ids.contains(&g.to_lowercase()) {
                    r.warnings.push(format!("{at}: node \"{}\" is in group \"{g}\" which is not declared; it is created", id_of(nd)));
                }
            }
            node_count = nodes.len();
            if nodes.is_empty() {
                r.errors.push(format!("{at}: \"nodes\" must be a non-empty array"));
            }
            for e in arr(d.get("edges").or(d.get("links")).or(d.get("connections")).or(d.get("arrows"))) {
                let pairs = match &e {
                    Value::String(t) => {
                        let p = edge_ends(t);
                        if p.is_empty() {
                            r.errors.push(format!("{at}: edge \"{t}\" has no arrow; write \"a -> b: label\" (--> dashed, <-> both ways)"));
                        }
                        p
                    }
                    Value::Object(_) => vec![(s(e.get("from").or(e.get("source"))), s(e.get("to").or(e.get("target"))))],
                    _ => vec![],
                };
                for (a, b) in pairs {
                    for x in [a, b] {
                        if !names.contains(&x.trim().to_lowercase()) {
                            r.errors.push(format!("{at}: edge end \"{x}\" is not a node or group id"));
                        }
                    }
                }
            }
        }
        "sequence" => {
            let actors = arr(d.get("actors").or(d.get("participants")));
            if actors.is_empty() {
                r.errors.push(format!("{at}: \"actors\" must be a non-empty array"));
            }
            for a in &actors {
                if let Some(t) = a.as_str() {
                    add(t, "", r, "actor");
                } else {
                    add(&id_of(a), &label_of(a), r, "actor");
                    check_asset(a, r, &format!("actor \"{}\"", id_of(a)));
                }
            }
            let msgs = arr(d.get("messages").or(d.get("calls")));
            if msgs.is_empty() {
                r.errors.push(format!("{at}: \"messages\" must be a non-empty array"));
            }
            for m in &msgs {
                let pairs = match m {
                    Value::String(t) => edge_ends(t),
                    _ => vec![(s(m.get("from")), s(m.get("to")))],
                };
                if pairs.is_empty() {
                    r.errors.push(format!("{at}: message {m} has no arrow; write \"a -> b: call\" (--> for a reply)"));
                }
                for (a, b) in pairs {
                    for x in [a, b] {
                        if !names.contains(&x.trim().to_lowercase()) {
                            r.errors.push(format!("{at}: message end \"{x}\" is not an actor id"));
                        }
                    }
                }
            }
            for b in arr(d.get("blocks").or(d.get("fragments"))) {
                let from = b.get("from").and_then(Value::as_u64).unwrap_or(0);
                let to = b.get("to").and_then(Value::as_u64).unwrap_or(0);
                if from < 1 || to < from || to as usize > msgs.len() {
                    r.errors.push(format!("{at}: block \"{}\": from/to are message numbers 1..{} (from ≤ to)", s(b.get("label")), msgs.len()));
                }
            }
            node_count = actors.len();
        }
        "erd" => {
            let tables = arr(d.get("tables").or(d.get("entities")));
            if tables.is_empty() {
                r.errors.push(format!("{at}: \"tables\" must be a non-empty array"));
            }
            for t in &tables {
                add(&id_of(t), &label_of(t), r, "table");
                if arr(t.get("columns").or(t.get("fields"))).is_empty() {
                    r.warnings.push(format!("{at}: table \"{}\" has no columns", id_of(t)));
                }
            }
            for rel in arr(d.get("relations").or(d.get("relationships")).or(d.get("edges"))) {
                let ends = match &rel {
                    Value::String(t) => relation_ends(t),
                    _ => Some((s(rel.get("from")).split('.').next().unwrap_or("").to_string(), s(rel.get("to")).split('.').next().unwrap_or("").to_string())),
                };
                match ends {
                    None => r.errors.push(format!("{at}: can't read relation {rel}; write \"users 1--* orders: places\" or \"users ||--o{{ orders\"")),
                    Some((a, b)) => {
                        for x in [a, b] {
                            if !names.contains(&x.trim().to_lowercase()) {
                                r.errors.push(format!("{at}: relation end \"{x}\" is not a table id"));
                            }
                        }
                    }
                }
            }
            node_count = tables.len();
        }
        "code" => {
            let code = s(d.get("code").or(d.get("source")));
            if code.trim().is_empty() {
                r.errors.push(format!("{at}: \"code\" is missing"));
            }
            let lines = code.lines().count().max(1);
            for (k, st) in arr(sc.get("steps").or(d.get("steps"))).iter().enumerate() {
                let l = st.get("lines").or(st.get("line"));
                let mut nums: Vec<u64> = vec![];
                match l {
                    Some(Value::Number(x)) => nums.push(x.as_u64().unwrap_or(0)),
                    Some(Value::Array(a)) => nums.extend(a.iter().filter_map(Value::as_u64)),
                    Some(Value::String(t)) => nums.extend(t.split(|c: char| !c.is_ascii_digit()).filter_map(|x| x.parse::<u64>().ok())),
                    _ => {}
                }
                if nums.iter().any(|&x| x < 1 || x as usize > lines) {
                    r.errors.push(format!("{at}: step {}: lines must be within 1..{lines}", k + 1));
                }
            }
            return;
        }
        _ => {}
    }
    if node_count > 18 {
        r.warnings.push(format!("{at}: {node_count} boxes is a lot for one frame; split it into two scenes"));
    }

    // steps may only point at things that exist
    let known = |x: &str| {
        let k = x.trim().to_lowercase();
        if names.contains(&k) {
            return true;
        }
        // "a->b" or "a>b>c" paths
        let hops: Vec<String> = k.split(|c| c == '>' || c == ',').map(|h| h.trim().trim_end_matches(['-', '=', '<']).trim_start_matches(['-', '=', '<']).trim().to_string()).filter(|h| !h.is_empty()).collect();
        hops.len() > 1 && hops.iter().all(|h| names.contains(h))
    };
    for (k, st) in arr(sc.get("steps").or(d.get("steps"))).iter().enumerate() {
        if st.is_string() {
            continue;
        }
        for key in ["show", "focus", "flow", "highlight", "path"] {
            for x in arr(st.get(key)) {
                let x = s(Some(&x));
                if !x.is_empty() && !known(&x) {
                    r.errors.push(format!("{at}: step {}: {key} \"{x}\" is not an id in this diagram", k + 1));
                }
            }
        }
        for nt in arr(st.get("note")) {
            let on = s(nt.get("on").or(nt.get("target")));
            if !on.is_empty() && !known(&on) {
                r.errors.push(format!("{at}: step {}: note on \"{on}\" is not an id in this diagram", k + 1));
            }
        }
    }
}

/// "architecture: 6 nodes, 6 edges, 5 steps"
pub fn outline(sc: &Value) -> String {
    let d = &sc["diagram"];
    let ty = diagram_type(d);
    let steps = arr(sc.get("steps").or(d.get("steps"))).len();
    let count = |k: &[&str]| k.iter().map(|x| arr(d.get(*x)).len()).max().unwrap_or(0);
    let body = match ty.as_str() {
        "sequence" => format!("{} actors, {} messages", count(&["actors", "participants"]), count(&["messages"])),
        "erd" => format!("{} tables, {} relations", count(&["tables", "entities"]), count(&["relations", "relationships"])),
        "code" => format!("{} lines", s(d.get("code")).lines().count()),
        _ => format!("{} nodes, {} groups, {} edges", count(&["nodes"]), count(&["groups"]), count(&["edges", "links"])),
    };
    format!("{ty}: {body}, {steps} steps")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_edges() {
        assert_eq!(edge_ends("a -> b: x: y"), vec![("a".into(), "b".into())]);
        assert_eq!(edge_ends("a --> b -> c").len(), 2);
        assert_eq!(edge_ends("web <-> api"), vec![("web".into(), "api".into())]);
        assert!(edge_ends("just text").is_empty());
    }

    #[test]
    fn finds_assets() {
        assert_eq!(resolve_asset("PostgreSQL").as_deref(), Some("postgres"));
        assert_eq!(resolve_asset("pg").as_deref(), Some("postgres"));
        assert_eq!(resolve_asset("aws lambda").as_deref(), Some("lambda"));
        assert_eq!(resolve_asset("user").as_deref(), Some("user"));
        assert!(resolve_asset("zzqx").is_none());
    }

    #[test]
    fn reports_bad_refs() {
        let mut r = Report::default();
        let sc = json!({"diagram": {"type": "architecture", "nodes": [{"id": "a"}, {"id": "b", "asset": "nopeasset"}], "edges": ["a -> c", "nothing here"]},
                        "steps": [{"show": ["a"], "flow": ["a->b"], "focus": ["x"]}]});
        check_scene(1, &sc, &mut r);
        let all = r.errors.join("\n");
        assert!(all.contains("\"c\""), "{all}");
        assert!(all.contains("no arrow"), "{all}");
        assert!(all.contains("focus \"x\""), "{all}");
        assert!(!all.contains("flow"), "{all}");
        assert!(r.warnings.join(" ").contains("nopeasset"));
    }

    #[test]
    fn sequence_and_erd() {
        let mut r = Report::default();
        check_scene(1, &json!({"diagram": {"actors": ["u", "s"], "messages": ["u -> s: hi", "s --> u: ok", "u -> z: ?"], "blocks": [{"from": 2, "to": 9}]}}), &mut r);
        assert!(r.errors.iter().any(|e| e.contains("\"z\"")));
        assert!(r.errors.iter().any(|e| e.contains("block")));
        let mut r = Report::default();
        check_scene(1, &json!({"diagram": {"tables": [{"id": "users", "columns": ["id pk"]}, {"id": "orders", "columns": ["id pk"]}], "relations": ["users ||--o{ orders : places", "users 1--* order_x"]}}), &mut r);
        assert_eq!(r.errors.len(), 1, "{:?}", r.errors);
    }
}
