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

## Steps (architecture / flow / erd)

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
