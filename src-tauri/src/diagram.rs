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
    pub icon: String,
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
                icon: s(a.get("icon")),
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
        // the icon a generic asset draws ("mail" → email) is a name too, after every real name
        for a in assets().iter().filter(|a| !a.icon.is_empty()) {
            m.entry(key(&a.icon)).or_insert_with(|| a.name.clone());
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
    ("walkthrough", "code"), ("snippet", "code"), ("summary", "summary"), ("text", "summary"), ("slide", "summary"),
    ("points", "summary"), ("bullets", "summary"), ("cards", "summary"), ("list", "summary"), ("recap", "summary"),
    ("tldr", "summary"), ("key-points", "summary"), ("keypoints", "summary"), ("highlights", "summary"), ("page", "summary"),
    ("สรุป", "summary"), ("timeline", "timeline"), ("roadmap", "timeline"), ("milestones", "timeline"), ("history", "timeline"),
    ("events", "timeline"), ("changelog", "timeline"), ("chronology", "timeline"), ("plan", "timeline"), ("ไทม์ไลน์", "timeline"),
    ("mindmap", "mindmap"), ("mind-map", "mindmap"), ("mind", "mindmap"), ("tree", "mindmap"), ("brainstorm", "mindmap"),
    ("topics", "mindmap"), ("outline", "mindmap"), ("แผนผังความคิด", "mindmap"),
];
const DIFF_TYPES: &[&str] = &["diff", "compare", "comparison", "before-after", "beforeafter", "change", "changes", "pr", "pull-request", "delta", "เทียบ"];
pub const ENTERS: &[&str] = &["pop", "fade", "rise", "drop", "zoom", "slide", "flip", "bounce", "wipe", "none"];
pub const FOCUSES: &[&str] = &["ring", "pulse", "glow", "shake", "bounce", "spotlight"];
pub const EDGE_STYLES: &[&str] = &["draw", "fade", "flow"];
pub const MASCOTS: &[&str] = &["pip", "nova", "bolt", "mo", "bowie", "hoot"];
pub const MOODS: &[&str] = &["neutral", "happy", "excited", "thinking", "surprised", "sad", "angry"];
const ENTER_ALIASES: &[&str] = &["spring", "fade-in", "fadein", "up", "slide-up", "down", "fall", "grow", "scale", "left", "slide-in", "turn", "jelly", "draw", "reveal", "type", "typewriter", "instant", "cut"];
const FOCUS_ALIASES: &[&str] = &["outline", "highlight", "beat", "shine", "wiggle", "jiggle", "jump", "spot", "dim"];

fn raw_type(d: &Value) -> String {
    s(d.get("type").or(d.get("kind"))).to_lowercase().replace(' ', "-")
}

pub fn is_diff(d: &Value) -> bool {
    DIFF_TYPES.contains(&raw_type(d).as_str()) || (d.get("before").is_some() && d.get("after").is_some())
}

/// before + after → one diagram holding everything from both (what Bowerbird draws, with added / removed / changed marks)
pub fn merge_diff(d: &Value) -> Value {
    let b = d.get("before").or(d.get("old")).or(d.get("from")).cloned().unwrap_or(Value::Null);
    let a = d.get("after").or(d.get("new")).or(d.get("to")).cloned().unwrap_or(Value::Null);
    let key = |v: &Value| match v {
        Value::String(t) => t.trim().to_lowercase(),
        _ => s(v.get("id").or(v.get("name")).or(v.get("key")).or(v.get("label")).or(v.get("title"))).trim().to_lowercase(),
    };
    let mut out = serde_json::Map::new();
    let ty = { let t = s(a.get("type").or(b.get("type"))); if t.is_empty() { "architecture".to_string() } else { t } };
    out.insert("type".into(), Value::String(ty));
    for field in ["nodes", "groups", "edges", "tables", "relations", "actors", "messages"] {
        let mut seen = HashSet::new();
        let mut list = vec![];
        for v in arr(a.get(field)).into_iter().chain(arr(b.get(field))) {
            let k = if field == "edges" || field == "relations" || field == "messages" { v.to_string() } else { key(&v) };
            if seen.insert(k) {
                list.push(v);
            }
        }
        if !list.is_empty() {
            out.insert(field.into(), Value::Array(list));
        }
    }
    Value::Object(out)
}

pub fn diagram_type(d: &Value) -> String {
    if is_diff(d) {
        return format!("diff of {}", diagram_type(&merge_diff(d)));
    }
    let raw = raw_type(d);
    if let Some((_, t)) = TYPES.iter().find(|(a, _)| *a == raw) {
        return t.to_string();
    }
    if d.get("messages").is_some() || d.get("actors").is_some() || d.get("participants").is_some() {
        "sequence".into()
    } else if d.get("tables").is_some() || d.get("entities").is_some() {
        "erd".into()
    } else if d.get("code").is_some() {
        "code".into()
    } else if d.get("events").is_some() || d.get("milestones").is_some() {
        "timeline".into()
    } else if d.get("root").is_some() || d.get("branches").is_some() || d.get("center").is_some() || d.get("topic").is_some() {
        "mindmap".into()
    } else if (d.get("items").is_some() || d.get("points").is_some() || d.get("bullets").is_some()) && d.get("edges").is_none() {
        "summary".into()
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
    check_extras(&at, sc, d, r);
    if is_diff(d) {
        for k in ["before", "after"] {
            if !d.get(k).map(Value::is_object).unwrap_or(false) {
                r.errors.push(format!("{at}: a diff needs \"before\" and \"after\", each a diagram object (nodes + edges)"));
                return;
            }
        }
        let mut sc2 = sc.clone();
        sc2["diagram"] = merge_diff(d);
        if let Some(st) = d.get("steps") {
            sc2["diagram"]["steps"] = st.clone();
        }
        if let Some(e) = d.get("edit") {
            sc2["diagram"]["edit"] = e.clone();
        }
        return check_scene(n, &sc2, r);
    }
    let raw = s(d.get("type").or(d.get("kind")));
    let ty = diagram_type(d);
    if !raw.is_empty() && !TYPES.iter().any(|(a, _)| *a == raw.to_lowercase().replace(' ', "-")) {
        r.warnings.push(format!("{at}: type \"{raw}\" is unknown, {ty} is used (architecture, flow, sequence, erd, code, summary, timeline, mindmap, or diff with before/after)"));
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
                // a box holds a short label and one line of detail; paragraphs belong in a summary scene
                let sub = s(nd.get("sub").or(nd.get("description")).or(nd.get("desc")).or(nd.get("detail")).or(nd.get("body")));
                let big = nd.get("size").is_some() || nd.get("wide").is_some();
                if !big && (sub.chars().count() > 90 || label_of(nd).chars().count() > 48) {
                    r.warnings.push(format!(
                        "{at}: node \"{}\" has long text; a box shows about 4 short lines, so keep the label short and move the detail to a step \"say\", a \"note\", \"size\": \"l\", or a summary scene",
                        id_of(nd)
                    ));
                }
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
        "summary" => {
            let items = arr(d.get("items").or(d.get("points")).or(d.get("bullets")).or(d.get("cards")).or(d.get("nodes")).or(d.get("sections")));
            if items.is_empty() {
                r.errors.push(format!("{at}: \"items\" must be a non-empty array of strings or {{\"title\", \"text\"}}"));
            }
            for (i, it) in items.iter().enumerate() {
                if it.is_string() {
                    add(&format!("p{}", i + 1), "", r, "item");
                    continue;
                }
                let id = s(it.get("id").or(it.get("key")));
                let id = if id.trim().is_empty() { format!("p{}", i + 1) } else { id };
                add(&id, &label_of(it), r, "item");
                check_asset(it, r, &format!("item \"{id}\""));
                let text = s(it.get("text").or(it.get("body")).or(it.get("description")).or(it.get("sub")));
                if text.chars().count() > 420 {
                    r.warnings.push(format!("{at}: item \"{id}\" is long ({} characters); a card shows about 16 lines, so split it", text.chars().count()));
                }
            }
            if items.len() > 9 {
                r.warnings.push(format!("{at}: {} items is a lot for one page; split them into two summary scenes", items.len()));
            }
            node_count = items.len();
        }
        "timeline" => {
            let events = arr(d.get("events").or(d.get("milestones")).or(d.get("items")).or(d.get("nodes")));
            if events.is_empty() {
                r.errors.push(format!("{at}: \"events\" must be a non-empty array of \"date: title\" strings or {{\"date\", \"title\", \"text\", \"status\"}}"));
            }
            for (i, ev) in events.iter().enumerate() {
                if let Some(t) = ev.as_str() {
                    let title = t.split_once(':').map(|(_, b)| b.trim()).unwrap_or(t);
                    add(&format!("e{}", i + 1), title, r, "event");
                    continue;
                }
                let id = s(ev.get("id").or(ev.get("key")));
                let id = if id.trim().is_empty() { format!("e{}", i + 1) } else { id };
                add(&id, &label_of(ev), r, "event");
                check_asset(ev, r, &format!("event \"{id}\""));
                let st = s(ev.get("status").or(ev.get("state"))).to_lowercase();
                if !st.is_empty() && !["done", "complete", "completed", "shipped", "past", "now", "current", "doing", "in-progress", "in progress", "active", "wip", "next", "todo", "planned", "future", "later", "soon", "เสร็จ", "กำลังทำ", "ต่อไป", "แผน"].contains(&st.as_str()) {
                    r.warnings.push(format!("{at}: event \"{id}\": status \"{st}\" is not done / now / next"));
                }
            }
            if events.len() > 12 {
                r.warnings.push(format!("{at}: {} events is a lot for one timeline; split it into two scenes", events.len()));
            }
            node_count = events.len().min(18);
        }
        "mindmap" => {
            fn topic(v: &Value, level: usize, path: &str, out: &mut Vec<(String, String, Value)>) {
                let v = match v {
                    Value::String(t) => serde_json::json!({ "label": t }),
                    Value::Number(x) => serde_json::json!({ "label": x.to_string() }),
                    Value::Object(_) => v.clone(),
                    _ => return,
                };
                let label = s(v.get("label").or(v.get("title")).or(v.get("name")).or(v.get("text")).or(v.get("topic")));
                let id = s(v.get("id").or(v.get("key")));
                let id = if !id.trim().is_empty() { id } else if level == 0 { "root".into() } else if !label.trim().is_empty() { label.trim().to_lowercase().split_whitespace().collect::<Vec<_>>().join("_") } else { path.to_string() };
                out.push((id, label, v.clone()));
                for (i, c) in arr(v.get("children").or(v.get("branches")).or(v.get("items")).or(v.get("nodes")).or(v.get("topics"))).iter().enumerate() {
                    topic(c, level + 1, &format!("{path}_{}", i + 1), out);
                }
            }
            let mut topics = vec![];
            let flat = arr(d.get("nodes")).iter().any(|x| x.get("parent").is_some());
            if flat {
                for x in arr(d.get("nodes")) {
                    let id = id_of(&x);
                    topics.push((id, label_of(&x), x));
                }
            } else {
                let rt = d.get("root").or(d.get("center")).or(d.get("topic")).or(d.get("title")).cloned().unwrap_or(Value::String("Topic".into()));
                let mut root = if rt.is_object() { rt } else { serde_json::json!({ "label": s(Some(&rt)) }) };
                let mut kids = arr(root.get("children"));
                kids.extend(arr(d.get("branches").or(d.get("children")).or(d.get("items")).or(d.get("nodes"))));
                root["children"] = Value::Array(kids);
                topic(&root, 0, "r", &mut topics);
            }
            let mut seen = HashSet::new();
            for (id, label, v) in &topics {
                let id = if seen.insert(id.to_lowercase()) { id.clone() } else { format!("{id}_dup") };
                add(&id, label, r, "topic");
                if v.is_object() {
                    check_asset(v, r, &format!("topic \"{id}\""));
                }
            }
            if topics.len() <= 1 {
                r.errors.push(format!("{at}: a mindmap needs \"root\" and \"branches\" (each a string or {{\"label\", \"children\": [...]}})"));
            }
            if topics.len() > 32 {
                r.warnings.push(format!("{at}: {} topics is a lot for one mindmap; split a branch into its own scene", topics.len()));
            }
            node_count = topics.len().min(18);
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

fn check_extras(at: &str, sc: &Value, d: &Value, r: &mut Report) {
    // animate: {"enter", "focus", "packet", "edges"} or a single enter word
    let anim = d.get("animate").or(d.get("animation")).or(d.get("motion"));
    let pick = |v: Option<&Value>, ok: &[&str], alias: &[&str], what: &str, r: &mut Report| {
        let w = s(v).to_lowercase();
        if !w.is_empty() && !ok.contains(&w.as_str()) && !alias.contains(&w.as_str()) {
            r.warnings.push(format!("{at}: animate {what} \"{w}\" is unknown; use one of {}", ok.join(", ")));
        }
    };
    match anim {
        Some(Value::String(_)) => pick(anim, ENTERS, ENTER_ALIASES, "enter", r),
        Some(a @ Value::Object(_)) => {
            pick(a.get("enter").or(a.get("in")).or(a.get("appear")), ENTERS, ENTER_ALIASES, "enter", r);
            pick(a.get("focus").or(a.get("emphasis")).or(a.get("highlight")), FOCUSES, FOCUS_ALIASES, "focus", r);
            pick(a.get("edges").or(a.get("edge")).or(a.get("lines")), EDGE_STYLES, &["marching", "ants", "live"], "edges", r);
            let p = s(a.get("packet").or(a.get("packets")).or(a.get("token")));
            if !p.is_empty() && !["dot", "comet", "pulse"].contains(&p.to_lowercase().as_str()) && resolve_asset(&p).is_none() {
                r.warnings.push(format!("{at}: animate packet \"{p}\" is not dot / comet / pulse or an asset name"));
            }
        }
        Some(_) => r.warnings.push(format!("{at}: \"animate\" must be an object {{\"enter\", \"focus\", \"packet\", \"edges\"}}")),
        None => {}
    }
    // mascot presenter on the scene
    if let Some(m) = sc.get("mascot").or(sc.get("presenter")).or(d.get("mascot")) {
        let who = match m { Value::String(t) => t.clone(), _ => s(m.get("who").or(m.get("name")).or(m.get("character"))) };
        if !who.is_empty() && !MASCOTS.contains(&who.to_lowercase().as_str()) {
            r.warnings.push(format!("{at}: mascot \"{who}\" is unknown; use one of {} (bowie is used)", MASCOTS.join(", ")));
        }
        let side = s(m.get("side"));
        if !side.is_empty() && side != "left" && side != "right" {
            r.warnings.push(format!("{at}: mascot side must be left or right"));
        }
    }
    for (k, st) in arr(sc.get("steps").or(d.get("steps"))).iter().enumerate() {
        if let Some(sec) = st.get("seconds").or(st.get("duration")) {
            if !sec.as_f64().map(|x| x > 0.0 && x <= 60.0).unwrap_or(false) {
                r.errors.push(format!("{at}: step {}: \"seconds\" must be a number between 0 and 60", k + 1));
            }
        }
        if let Some(m) = st.get("mascot") {
            let mood = match m { Value::String(t) => t.clone(), _ => s(m.get("mood")) };
            if !mood.is_empty() && !MOODS.contains(&mood.to_lowercase().as_str()) {
                r.warnings.push(format!("{at}: step {}: mascot mood \"{mood}\" is unknown; use one of {}", k + 1, MOODS.join(", ")));
            }
        }
    }
    // edit: manual positions from the editor, {"id": {"x", "y", "w", "h", "font"}}
    if let Some(e) = d.get("edit").or(d.get("edits")) {
        match e.as_object() {
            None => r.errors.push(format!("{at}: \"edit\" must be an object of {{\"id\": {{\"x\", \"y\", \"w\", \"h\", \"font\"}}}}")),
            Some(o) => {
                for (id, v) in o {
                    for (k, x) in v.as_object().into_iter().flatten() {
                        if ["x", "y", "w", "h", "font"].contains(&k.as_str()) && !x.is_number() {
                            r.errors.push(format!("{at}: edit \"{id}\".{k} must be a number"));
                        }
                    }
                }
            }
        }
    }
}

/// "architecture: 6 nodes, 6 edges, 5 steps"
pub fn outline(sc: &Value) -> String {
    let d = &sc["diagram"];
    if is_diff(d) {
        let m = merge_diff(d);
        let count = |v: &Value, k: &str| arr(v.get(k)).len();
        let steps = arr(sc.get("steps").or(d.get("steps"))).len();
        return format!(
            "diff: before {} nodes, after {} nodes ({} in all), {steps} steps",
            count(&d["before"], "nodes"), count(&d["after"], "nodes"), count(&m, "nodes")
        );
    }
    let ty = diagram_type(d);
    let steps = arr(sc.get("steps").or(d.get("steps"))).len();
    let count = |k: &[&str]| k.iter().map(|x| arr(d.get(*x)).len()).max().unwrap_or(0);
    let body = match ty.as_str() {
        "sequence" => format!("{} actors, {} messages", count(&["actors", "participants"]), count(&["messages"])),
        "erd" => format!("{} tables, {} relations", count(&["tables", "entities"]), count(&["relations", "relationships"])),
        "code" => format!("{} lines", s(d.get("code")).lines().count()),
        "summary" => format!("{} items", count(&["items", "points", "bullets", "cards", "nodes"])),
        "timeline" => format!("{} events", count(&["events", "milestones", "items", "nodes"])),
        "mindmap" => format!("{} branches", count(&["branches", "children", "items", "nodes"])),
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
    fn summary_and_long_boxes() {
        let mut r = Report::default();
        let sc = json!({"diagram": {"type": "สรุป", "items": ["a point", {"title": "Why", "text": "short"}, {"id": "x", "title": "T"}]},
                        "steps": [{"show": ["p1", "p2"]}, {"show": ["x"], "focus": ["nope"]}]});
        check_scene(1, &sc, &mut r);
        assert_eq!(diagram_type(&sc["diagram"]), "summary");
        assert_eq!(r.errors, vec!["scene 1 (diagram): step 2: focus \"nope\" is not an id in this diagram".to_string()]);
        assert_eq!(outline(&sc), "summary: 3 items, 2 steps");
        let mut r = Report::default();
        let long = "x".repeat(120);
        check_scene(1, &json!({"diagram": {"nodes": [{"id": "a", "sub": long}, {"id": "b", "sub": long, "size": "l"}]}}), &mut r);
        assert_eq!(r.warnings.iter().filter(|w| w.contains("long text")).count(), 1, "{:?}", r.warnings);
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

    #[test]
    fn timeline_mindmap_diff() {
        let mut r = Report::default();
        let sc = json!({"diagram": {"type": "roadmap", "events": ["Q1: MVP", {"date": "Q2", "title": "Beta", "status": "now"}, {"id": "ga", "title": "GA", "status": "someday"}]},
                        "steps": [{"show": ["e1", "Beta"]}, {"focus": ["ga"], "seconds": 3}]});
        check_scene(1, &sc, &mut r);
        assert_eq!(diagram_type(&sc["diagram"]), "timeline");
        assert!(r.errors.is_empty(), "{:?}", r.errors);
        assert!(r.warnings.iter().any(|w| w.contains("someday")));
        assert_eq!(outline(&sc), "timeline: 3 events, 2 steps");

        let mut r = Report::default();
        let sc = json!({"diagram": {"root": "App", "branches": [{"label": "Front end", "children": ["React"]}, "API"]}, "steps": [{"show": ["root", "front_end", "React"]}, {"focus": ["nope"]}]});
        check_scene(1, &sc, &mut r);
        assert_eq!(diagram_type(&sc["diagram"]), "mindmap");
        assert_eq!(r.errors.len(), 1, "{:?}", r.errors);

        let mut r = Report::default();
        let sc = json!({"diagram": {"type": "diff", "before": {"nodes": ["a", "b"], "edges": ["a -> b"]}, "after": {"nodes": ["a", "c"], "edges": ["a -> c"]}},
                        "steps": [{"show": ["a", "b"]}, {"focus": ["c"]}]});
        check_scene(1, &sc, &mut r);
        assert!(r.errors.is_empty(), "{:?}", r.errors);
        assert_eq!(diagram_type(&sc["diagram"]), "diff of architecture");
        assert!(outline(&sc).starts_with("diff: before 2 nodes, after 2 nodes (3 in all)"));
        let mut r = Report::default();
        check_scene(1, &json!({"diagram": {"type": "diff", "before": {"nodes": ["a"]}}}), &mut r);
        assert!(r.errors[0].contains("before"));
    }

    #[test]
    fn animate_mascot_edit() {
        let mut r = Report::default();
        let sc = json!({"mascot": {"who": "gandalf"}, "diagram": {"nodes": ["a", "b"], "edges": ["a -> b"],
            "animate": {"enter": "rise", "focus": "wobble", "packet": "mail", "edges": "flow"}, "edit": {"a": {"x": "left"}}},
            "steps": [{"show": ["a"], "seconds": 0, "mascot": {"mood": "sleepy"}}]});
        check_scene(1, &sc, &mut r);
        let all = format!("{} {}", r.errors.join(" | "), r.warnings.join(" | "));
        for w in ["gandalf", "wobble", "sleepy", "seconds", "edit \"a\".x"] {
            assert!(all.contains(w), "{w} missing in {all}");
        }
        assert!(!all.contains("\"rise\"") && !all.contains("\"mail\""), "{all}");
    }
}
