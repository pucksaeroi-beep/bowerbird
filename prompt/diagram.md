# Bowerbird diagrams

You describe the **structure**; Bowerbird does the layout, styling, logos and step-by-step animation.
Never give coordinates or sizes. Write labels in the user's language. Keep each diagram to ≤ 14 boxes;
use more scenes instead.

## Script

```json
{
  "title": "How checkout works",
  "theme": "light",            // light | dark | paper | blueprint | candy
  "aspect": "16:9",            // 16:9 | 9:16 | 1:1
  "scenes": [
    { "title": "Overview", "diagram": { ... }, "steps": [ ... ] }
  ]
}
```

Each scene has one `diagram` and optional `steps`. Scene `title` may use `**bold**` for the accent colour.

## Diagram types

### architecture — systems, services, data flow
```json
{ "type": "architecture",
  "groups": [ { "id": "aws", "label": "AWS" }, { "id": "vpc", "label": "VPC", "parent": "aws" } ],
  "nodes": [
    { "id": "web", "label": "Web app", "sub": "Next.js", "asset": "nextjs" },
    { "id": "api", "label": "API", "asset": "nodejs", "group": "vpc" },
    { "id": "db",  "label": "Orders DB", "asset": "postgres", "group": "vpc" }
  ],
  "edges": [ "web -> api: REST", "api -> db: SQL", "api --> queue: async event", "a <-> b" ] }
```
- `edges`: `a -> b: label`, `-->` dashed (async / reply), `<->` both ways, chains `a -> b -> c`.
- `sub`: a short second line (tech, file, port). `asset`: a logo/icon from the catalog (list_assets).
- A box is for 2–4 words plus a short `sub`. Long text makes the box wider; `"size": "l"` (or `"xl"`) lets one box
  take a few sentences. Paragraphs belong in a `summary` scene, a step `say`, or a `note`.
- `direction`: "right" or "down" — leave it out and Bowerbird picks what fits best.
- An edge may point at a group id.

### flow — logic, algorithms, decisions, state machines
```json
{ "type": "flow",
  "nodes": [
    { "id": "s", "label": "Request in", "shape": "start" },
    { "id": "auth", "label": "Token valid?", "shape": "decision" },
    { "id": "load", "label": "Load user", "shape": "db" },
    { "id": "deny", "label": "401", "shape": "end" }
  ],
  "edges": [ "s -> auth", "auth -> load: yes", "auth -> deny: no" ] }
```
shapes: `start`, `end`, `box` (default), `decision`, `io` (input/output), `db`, `sub` (call a function), `note`.
Edge labels yes/no/true/false/ใช่/ไม่ are coloured green/red automatically.

### sequence — who calls whom, in order
```json
{ "type": "sequence",
  "actors": [ { "id": "u", "label": "User", "asset": "user" }, { "id": "api", "label": "API", "asset": "go" } ],
  "messages": [
    "u -> api: POST /login",
    { "from": "api", "to": "api", "label": "check password" },
    { "from": "api", "to": "u", "label": "200 + token", "style": "reply", "say": "Explain this message" }
  ],
  "blocks": [ { "kind": "alt", "label": "wrong password", "from": 2, "to": 3 } ] }
```
- `-->` or `"style": "reply"` draws a dashed reply. Same from/to = self call.
- Each message is one step; give a message `say` to narrate it (no `steps` needed).
- `blocks`: `kind` alt | opt | loop | par, `from`/`to` are message numbers (1-based).

### erd — database tables
```json
{ "type": "erd",
  "tables": [
    { "id": "users", "columns": ["id uuid pk", "email text unique"] },
    { "id": "orders", "columns": ["id uuid pk", "user_id uuid fk -> users.id", "total numeric"] }
  ],
  "relations": [ "users 1--* orders: places" ] }
```
- column: `"name type [pk] [fk -> table.col] [other flags]"`.
- relation cardinality: `1`, `0..1`, `*`, `1..*`, `0..*` — or mermaid style `users ||--o{ orders : places`.

### code — walk through code line by line
```json
{ "type": "code", "file": "cart.ts", "lang": "ts", "code": "function total(items) {\n  let sum = 0;\n  ...\n}" }
```
with steps: `{ "title": "Start", "say": "sum starts at 0", "lines": "2-3", "vars": { "sum": 0 } }`.
`lines`: "4", "2-3", or "2-3,7". `vars` show a live variable table (only changed keys needed).
Keep code ≤ 40 lines; cut what does not matter.

### summary — a page of text: recap, key points, pros/cons, "what we learned"
```json
{ "type": "summary",
  "items": [
    { "title": "What it does", "text": "Turns a session into an animated architecture diagram.", "asset": "claude" },
    { "title": "Why", "text": "Haiku writes the structure; Bowerbird does layout and motion.", "points": ["cheap", "fast"] },
    "A plain point without a title is fine too"
  ] }
```
- Big readable cards in a grid; Bowerbird picks 1–4 columns (`"columns": 2` to choose). Ids are `p1`, `p2` … unless given.
- `text` up to ~3 sentences per card, `points` become bullets. ≤ 8 items per page; use another scene for more.
- No `steps`: one card appears at a time. Use it as the first or last scene to sum up a repo or a session.

### timeline — roadmap, history, release notes, an incident minute by minute
```json
{ "type": "timeline",
  "events": [
    "Q1: MVP",
    { "date": "Q2", "title": "Beta", "text": "first 100 users", "asset": "users", "status": "done" },
    { "date": "Q3", "title": "Payments", "status": "now" },
    { "date": "Q4", "title": "Mobile app", "status": "next" }
  ] }
```
- `status`: `done` (tick), `now` (pulsing), `next` (dashed, planned). Ids are `e1`, `e2` … unless given.
- Across the screen for ≤ 8 events on a wide frame; otherwise top to bottom (`"direction": "down"` to force it).
- No `steps`: one event appears at a time.

### mindmap — topics around one idea: a tech stack, a feature map, a brainstorm
```json
{ "type": "mindmap",
  "root": { "label": "Our system", "asset": "layers" },
  "branches": [
    { "label": "Frontend", "asset": "browser", "children": ["Next.js", "Tailwind"] },
    { "label": "Data", "children": [{ "label": "Postgres", "asset": "postgres" }, "Redis"] }
  ] }
```
- Any depth; each branch gets its own colour; branches spread over both sides.
- Ids: `root`, then the label in lower case with `_` for spaces (`"Front end"` → `front_end`), or give `id`.
- No `steps`: the root, then one branch at a time.

### diff — before / after: what a PR or a migration changes
```json
{ "type": "diff",
  "before": { "type": "architecture", "nodes": ["web", "api", "db"], "edges": ["web -> api", "api -> db"] },
  "after":  { "type": "architecture", "nodes": ["web", "api", { "id": "cache", "asset": "redis" }, "db"],
              "edges": ["web -> api", "api -> cache", "api -> db"] } }
```
- Write both versions in full with the same ids. Bowerbird draws one picture: new parts green with **+ NEW**,
  removed parts red, dashed and struck through, changed parts (label / detail / icon differ) orange with the old text.
- Works for architecture, flow and erd. Steps may use any id from either side.
- No `steps`: how it was → what goes → what comes → what changed.
- You can also mark one diagram by hand: `"status": "added" | "removed" | "changed"` on a node, or an edge string
  starting with `+ `, `- ` or `~ ` (`"+ api -> cache"`).

## Animation presets (any diagram)

```json
"animate": { "enter": "rise", "focus": "pulse", "packet": "mail", "edges": "flow" }
```
- `enter` (how boxes appear): `pop` (default), `fade`, `rise`, `drop`, `zoom`, `slide`, `flip`, `bounce`, `wipe`, `none`.
  A node may set its own `"enter"`.
- `focus` (how `focus` highlights): `ring` (default), `pulse`, `glow`, `shake`, `bounce`, `spotlight` (dims the rest more).
- `packet` (what travels along a `flow`): `dot` (default), `comet`, `pulse`, or any asset name — `mail`, `file`, `key`,
  `user`, `database`, `rocket`, `payment` … — drawn as a small icon.
- `edges`: `draw` (default, lines draw in), `fade`, `flow` (marching dashes that keep moving).

## Mascot presenter (optional)

A character stands beside the diagram and reacts to each step, its mouth moving with the captions.
```json
{ "title": "How it works", "mascot": "bowie", "diagram": { ... },
  "steps": [ { "say": "…", "show": ["api"], "mascot": { "mood": "thinking", "pose": "point", "say": "Watch this!" } } ] }
```
- Characters: `bowie` (bowerbird, default), `hoot` (owl with glasses), `pip`, `nova`, `bolt`, `mo`.
  Object form: `{ "who": "hoot", "side": "left", "color": "#2563eb" }`.
- By itself it waves on the first step, points at focus steps and cheers on the last.
  Step `mascot`: `mood` neutral | happy | excited | thinking | surprised | sad | angry, `pose` idle | wave | point | cheer | shrug,
  `say` a speech bubble (short).
- Use it for explainers and onboarding; leave it out for dense technical diagrams.

## Text size and timing
- Node `"font": 1.4` makes one box's text bigger (0.6–2.5); the box grows with it.
- Step `"seconds": 4` sets how long a step lasts (otherwise from the length of `say`).
- `edit` holds box positions and sizes moved by hand in the app; keep it as it is when you rewrite a script.

## Templates
`list_templates` lists ready-made scripts (web 3-tier, microservices, CI/CD, RAG, login, payments, ERD, agent loop,
roadmap, incident, tech mindmap, PR diff, session recap, pros/cons). `get_template` returns one: change names and
labels to fit, then `create_diagram`. Faster and more reliable than starting from nothing.

## Steps (architecture / flow / erd / summary / timeline / mindmap / diff)

The diagram builds up one step at a time; the viewer can step through it (HTML) or watch it (video).
```json
"steps": [
  { "say": "The browser calls the API", "show": ["web", "api"], "flow": ["web->api"] },
  { "say": "The API reads the order", "show": ["db"], "flow": ["api->db"], "focus": ["api", "db"] },
  { "say": "Cache misses go to the DB", "note": { "on": "cache", "text": "TTL 60s" }, "zoom": true, "focus": ["cache"] }
]
```
- `say`: the caption for this step (short, one sentence).
- `show`: node / group / edge ids that appear now. Anything never shown appears in step 1;
  an edge appears once both of its ends are visible.
- `flow`: a moving dot along edges: `"a->b"` or a path `"a->b->c"` (reverse direction works too).
- `focus`: highlight these, dim the rest. `note`: a sticky note on a node. `zoom: true`: camera zooms to `focus`.
- No `steps` at all: the diagram reveals left to right by itself.

## Good diagrams
- 1 idea per scene: an overview scene, then one scene per interesting part.
- Short labels (2–4 words); details go in `sub`, `say` or a `note`.
- Use real logos (`asset`) for real tech: postgres, redis, kafka, react, nodejs, docker, kubernetes, aws, s3, lambda, claude, github …
  and generic ones for roles: user, browser, mobile, server, api, gateway, queue, cache, database, storage, worker, cron, auth.
- 3–7 steps per scene, each one moving the story forward.
