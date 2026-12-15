<div align="center">

<img src="build/icon.png" width="128" alt="Bowerbird icon">

# Bowerbird

**Animated architecture, flow, sequence, ERD, code, timeline, mindmap and before/after diagrams that a cheap model can draw.
Haiku describes the structure; Bowerbird lays it out, adds logos and animates it step by step with Remotion.
Export a click-through HTML page, MP4/GIF, PNG or SVG.**

![macOS](https://img.shields.io/badge/macOS-11%2B-black?logo=apple) ![Rust](https://img.shields.io/badge/Rust-Tauri%202-orange?logo=rust) ![Remotion](https://img.shields.io/badge/Remotion-4-0B84F3) ![License MIT](https://img.shields.io/badge/license-MIT-green)

[![Download for macOS](https://img.shields.io/badge/Download-macOS%20(Apple%20Silicon)-555CE6?style=for-the-badge&logo=apple)](https://github.com/pucksaeroi-beep/bowerbird/releases/latest/download/Bowerbird-mac-arm64.dmg)

[Download](#%EF%B8%8F-download) · [Diagrams](#-diagrams) · [Edit in the app](#%EF%B8%8F-edit-in-the-app) · [MCP](#-use-it-from-claude-code-mcp) · [Diagram format](#-the-diagram-format) · [Explainer videos](#-cartoon-explainer-videos) · [ภาษาไทย](#-ภาษาไทย)

</div>

<img src="docs/screenshots/app-diagram.png" alt="Bowerbird playing an OAuth sequence diagram one step at a time">

## ⬇️ Download

1. Download [Bowerbird-mac-arm64.dmg](https://github.com/pucksaeroi-beep/bowerbird/releases/latest/download/Bowerbird-mac-arm64.dmg), open it, and drag Bowerbird into Applications.
2. The app is not notarized. On the first launch macOS refuses to open it. Go to **System Settings → Privacy & Security → Open Anyway**, or run
   `xattr -dr com.apple.quarantine /Applications/Bowerbird.app`.
3. To let Bowerbird's own prompt box write diagrams, it needs a way to reach Claude: **Claude Code** (if `claude` is installed and logged in,
   no key needed) or **an Anthropic API key** in Settings. Through MCP, the calling model writes the diagram itself and no key is needed.
4. MP4, GIF, WebM, PNG and SVG need **Node.js** (`brew install node`). On the first video export Bowerbird installs the Remotion renderer into
   Application Support and Remotion downloads its own headless Chrome (about a minute). HTML export works without Node.

## Why Bowerbird?

A small model like Haiku already writes good Mermaid or HTML diagrams, but they are static and plain. It is bad at the part that makes
an explanation land: a clean layout, real logos, and motion that shows **what happens first, and what talks to what**. Bowerbird is that part,
as a tool the model calls:

- **The model writes only structure**: boxes, groups, edges, tables, messages, and the steps of the story. No coordinates, no animation code.
- **Bowerbird draws it**:
  - [ELK](https://eclipse.dev/elk/) lays out layers, orthogonal edges and nested groups.
  - 140 brand logos (Postgres, Kafka, Redis, React, AWS-style services, Claude …) and 180 generic icons.
  - Each step can reveal parts, move a packet along edges, focus and dim, zoom, or pin a sticky note.
- **Every diagram is checked.** Edges to nothing, unknown ids in steps, or bad line numbers come back as a precise list to fix.

**Measured.** Claude Haiku 5.5 in Claude Code was asked to *"summarise this repo and draw its architecture with animation"*:

- It read the code and drew three diagrams: an overview, the validation loop, and an MCP sequence.
- It checked the previews and exported HTML and MP4.
- It took **14 turns, 94 s and $0.021**.

## 📐 Diagrams

| | |
|---|---|
| ![Architecture](docs/screenshots/diagram-bowerbird-architecture.png) | **architecture**: services, data stores and clients with real logos, nested groups (VPC, cluster, app), labelled and dashed (async) edges, and packets that travel along a path. |
| ![Flow](docs/screenshots/diagram-flow-ai-repair-loop.png) | **flow**: logic and algorithms: start/end, decisions (yes/no edges turn green/red), input/output, data, sub-routines and loops. |
| ![Sequence](docs/screenshots/diagram-sequence-oauth-login.png) | **sequence**: actors with logos, calls and dashed replies, self calls, and alt/loop/opt blocks. Long sequences scroll with sticky headers. |
| ![ERD](docs/screenshots/diagram-erd-shop.png) | **erd**: tables with types, primary and foreign keys, and crow's-foot cardinality (`1--*`, or mermaid `\|\|--o{`). Foreign keys draw their own relations. |
| ![Code](docs/screenshots/diagram-code-binary-search.png) | **code**: a walkthrough with highlighted lines per step, an explanation card, and a live variable table that flashes what changed. |
| ![Summary](docs/screenshots/diagram-summary-session-recap.png) | **summary**: a page of big, readable text cards (title, text, bullet points, icon) in 1–4 columns, one card per step. For a recap of a repo or a session. |
| ![Timeline](docs/screenshots/diagram-timeline-roadmap.png) | **timeline**: a roadmap, release history or incident log. Events marked done (tick), now (pulsing) or next (dashed); across the screen, or top to bottom when there are many. |
| ![Mindmap](docs/screenshots/diagram-mindmap-features.png) | **mindmap**: one idea in the middle, branches on both sides, one colour per branch, any depth. Plays the root, then one branch at a time. |
| ![Diff](docs/screenshots/diagram-diff-add-cache.png) | **diff**: write the system `before` and `after` a PR. Bowerbird draws one picture: new parts green, removed parts red and struck through, changed parts orange with the old text. |
| ![Presenter](docs/screenshots/diagram-presenter-mascot.png) | **mascot presenter** (any diagram): Bowie the bowerbird, Hoot the owl, Pip, Nova, Bolt or Mo stands beside the diagram, waves, points at the focus, cheers at the end and talks with the captions. |

Boxes in the other diagrams grow with long text instead of cutting it, and `"size": "l"` or `"xl"` gives one box room for a few sentences.

**Animation presets** (`"animate"` on any diagram): boxes enter with `pop`, `fade`, `rise`, `drop`, `zoom`, `slide`, `flip`, `bounce` or
`wipe`; focus shows as a `ring`, `pulse`, `glow`, `shake`, `bounce` or `spotlight`; lines `draw`, `fade` or keep `flow`ing; and the
packet that travels along a flow is a `dot`, a `comet`, a `pulse` or any icon (`mail`, `file`, `key`, `rocket` …).

**14 ready-made templates** (`templates/`): web 3-tier, microservices with an event bus, CI/CD, RAG, login flow, Stripe payment sequence,
booking ERD, agent loop, roadmap, incident timeline, tech-stack mindmap, PR diff, session recap, pros/cons. Start one from the app's
home screen, or let the model fetch one with `get_template` and only change the names.

## ✏️ Edit in the app

<img src="docs/screenshots/app-editor.png" alt="Edit mode: a box selected with handles, the inspector, the timeline and the animation library">

- **แก้ภาพ (edit picture)**: drag boxes, resize them from the edge or corner, and change a box's name, detail, icon, colour and text size.
  Lines keep their route when a box only grows, and groups grow around what they hold. Saved as a new version: positions go to
  `diagram.edit`, text changes go to the node itself, so the model can keep working on the same JSON.
- **Timeline**: a track for scenes, one for steps and one for the mascot, like a video editor. Double-click to rename a scene or rewrite a
  caption, drag a step's right edge to set its length (`"seconds"`), pick the mascot's mood per step. Every block shows its JSON path,
  and **ดูใน JSON** jumps there.
- **คลัง (library)**: templates (add as a scene or open as new work), the six mascots, every animation preset with a live preview on hover,
  and all 320 logos and icons with search. One click applies it to the current scene.

**Exports** (saved to `~/Movies/Bowerbird`)

- **Steps (HTML)**: one self-contained page. The viewer clicks, or uses ← → / space, to go through the steps. Embed it with an `<iframe>`.
- **HTML**: the same page playing by itself. **MP4** (1080p), **WebM**, **GIF**.
- **PNG**: the finished diagram. **SVG**: the finished diagram as a vector file per scene, with the fonts embedded.

## 🤖 Use it from Claude Code (MCP)

While Bowerbird is open, it runs an MCP server on `127.0.0.1:7436`:

```bash
claude mcp add --transport http bowerbird http://127.0.0.1:7436/mcp
claude --model haiku    # then: "summarise this repo and draw its architecture with animation"
```

| Tool | What it does |
|---|---|
| `diagram_guide` | The diagram format and the asset catalog. The model reads it once. |
| `create_diagram` | Saves the diagrams the model describes (`id` makes a new version of an existing one). Returns problems to fix and **one image with the end of every step**, so the model can check its own work. |
| `list_assets` | Finds logos and icons: `"aws"`, `"queue"`, or a category such as `database`. |
| `list_templates`, `get_template` | Ready-made diagram scripts to start from: the model changes the names instead of writing everything. |
| `read_session` | Reads a Claude Code session (`~/.claude/projects/…/<id>.jsonl`) as short text: requests, replies, tool calls and files. Use it for "summarise session X and draw it". Without an id it lists recent sessions. |
| `preview` | Returns the contact sheet again. |
| `export` | Renders `steps`, `html`, `mp4`, `gif`, `webm`, `png` or `svg` and returns the file path. |
| `list_animations`, `get_script` | Lists saved work, or returns one script. |
| `create_animation`, `edit_animation`, `guide`, `set_script` | The cartoon explainer mode (below). |

## 📐 The diagram format

```json
{
  "title": "Checkout", "theme": "light", "aspect": "16:9",
  "scenes": [{
    "title": "How an order is paid",
    "diagram": {
      "type": "architecture",
      "groups": [{ "id": "cloud", "label": "Our cloud" }],
      "nodes": [
        { "id": "web", "label": "Web app", "sub": "Next.js", "asset": "nextjs" },
        { "id": "api", "label": "Orders API", "asset": "go", "group": "cloud" },
        { "id": "db", "label": "Orders DB", "asset": "postgres", "group": "cloud" },
        { "id": "pay", "label": "Stripe", "asset": "stripe" }
      ],
      "edges": ["web -> api: POST /orders", "api -> db", "api -> pay: charge", "pay --> api: webhook"]
    },
    "steps": [
      { "say": "The browser sends the order", "show": ["web", "api"], "flow": ["web->api"] },
      { "say": "The API saves it", "show": ["db"], "flow": ["api->db"], "focus": ["api", "db"] },
      { "say": "Stripe confirms later, by webhook", "show": ["pay"], "flow": ["api->pay->api"], "note": { "on": "pay", "text": "async!" } }
    ]
  }]
}
```

The full reference is [`prompt/diagram.md`](prompt/diagram.md), the same text the model reads. The diagram files in
[`examples/`](examples) show every type, and [`templates/`](templates) holds the ready-made scripts. The app can also write diagrams itself: type a request, keep **ไดอะแกรม** selected, and Haiku
writes the structure.

## 🎬 Cartoon explainer videos

The first Bowerbird mode is still here. Type what to explain and Haiku writes a whole scene script:

- **21 animated building blocks**: nodes and arrows, steps, timelines, charts, counters, code that types itself, a terminal, tables,
  sticky notes, about 200 icons, and any emoji.
- **Four characters**: Pip the bird, Nova, Bolt the robot and Mo the cat, with moods, talking mouths and speech bubbles.
- **Cost**: a 30-second clip takes about 10 seconds and costs about $0.001–0.003.
- **Editing**: chat to change it ("use the dark theme", "make the cat say…"). Every version is kept with its model, time and cost.

The format is [`prompt/spec.md`](prompt/spec.md).

| | |
|---|---|
| ![Explainer](docs/screenshots/app-light.png) | ![Gallery](docs/screenshots/gallery.png) |

## 📦 Install from source

Needs Rust, Node 20+, and the Xcode Command Line Tools.

```bash
npm install
npm run build        # app UI + embeddable player + SVG exporter + Remotion bundle
npm test             # layout, ELK, timeline, SVG tests (node) + script/diagram checks, sessions, storage (cargo)
npm run assets       # rebuild the logo/icon catalog from simple-icons + lucide
npm run dist         # src-tauri/target/release/bundle/macos/Bowerbird.app
npm run install-app  # copy to /Applications
npm run dev          # live app
npm run studio       # Remotion Studio with an example script
```

## 💾 Where data lives

- **Projects and settings**: `~/Library/Application Support/Bowerbird/`. This includes the API key, if you set one.
- **Exports**: `~/Movies/Bowerbird/`, or the folder you choose in Settings.
- **What leaves your Mac**: only the prompt and script that go to Claude (the Anthropic API, or Claude Code).
  `read_session` only reads local transcripts and hands them to the local MCP client that asked.

## 🧱 Project structure

```
prompt/diagram.md         the diagram format the model reads
prompt/spec.md            the cartoon explainer format
src/diagram/              the diagram engine
  model.ts                loose diagram JSON → clean model (edge text, mermaid-style ERD, aliases)
  layout.ts               text sizes + ELK layout (tries a few shapes, keeps the biggest); sequence and code layouts
  timeline.ts             what appears when, focus, packets, notes; one stop per step
  Diagram.tsx             draws one frame as SVG (pure: the player, MP4 and SVG export share it)
  assets.ts               logos (simple-icons) and icons (lucide) by name; brands.gen.ts / assets.json are generated
  edit.ts                 changes the editor and timeline make to a script (node fields, steps, positions)
templates/                ready-made diagram scripts (MCP list_templates / get_template, the app's library)
src/svg/cli.tsx           standalone SVG export (dist-svg/svg.mjs, plain Node)
src/scene/                the explainer engine (React + Remotion); normalize.ts also places diagram scenes
src/app/                  the desktop UI (React), with a browser mock in api.ts for screenshots;
                          Editor.tsx (edit picture), Timeline.tsx (tracks), Library.tsx (templates, mascots, motion, icons)
src/player/embed.tsx      the one-file player used by HTML export (auto or step-by-step)
src/remotion/             the Remotion entry used for video rendering
renderer/render.mjs       Node renderer: mp4 / gif / webm / png / contact sheets
src-tauri/src/            Rust: ai.rs (Claude via API or Claude Code), validate.rs + diagram.rs (checks), session.rs, store.rs, render.rs, mcp.rs
test/                     node tests for both engines
```

## 📄 License

MIT for Bowerbird's own code.

- **Brand logos** come from [Simple Icons](https://simpleicons.org) (CC0). The brands belong to their owners.
- **Layout** uses [ELK](https://eclipse.dev/elk/) (EPL-2.0).
- **Video rendering** uses [Remotion](https://www.remotion.dev), which has [its own license](https://www.remotion.dev/license).
  It is free for individuals and small teams; some companies need a company license.

---

## 🇹🇭 ภาษาไทย

**Bowerbird** เป็นแอป Mac (Rust + Tauri) ที่ให้โมเดลราคาถูกอย่าง **Claude Haiku 5.5** วาดไดอะแกรมเคลื่อนไหว อธิบาย architecture,
logic flow, sequence, ฐานข้อมูล (ERD) และโค้ดทีละบรรทัด ดูทีละขั้นได้

- **แบ่งงานกันทำ:** Haiku เขียน Mermaid ได้ดีอยู่แล้ว แต่ทำแอนิเมชันด้วย Remotion ไม่เก่ง จึงให้มันเขียนแค่ "โครง" ว่ามีกล่องอะไร
  อยู่กลุ่มไหน เชื่อมกันอย่างไร และเล่าเป็นขั้นตอนอย่างไร ส่วน Bowerbird ทำให้ดังนี้
  - จัดวางด้วย ELK
  - ใส่โลโก้จริงกว่า 140 แบรนด์ และไอคอนอีก 180 แบบ
  - ทำแอนิเมชันทีละขั้น เช่น โชว์ส่วนใหม่ มีจุดข้อมูลวิ่งตามเส้น เน้นจุดสำคัญและหรี่ส่วนอื่น ซูม หรือแปะโน้ต
- **มีไดอะแกรม 9 แบบ:**
  - **architecture:** กล่องมีโลโก้ จัดกลุ่มซ้อนกันได้ และใช้เส้นประแทนงานแบบ async
  - **flow:** มีทางแยก ใช่/ไม่ใช่ เส้นเป็นสีเขียวหรือแดงเอง
  - **sequence:** มีกล่อง alt/loop และถ้ายาว กล้องจะเลื่อนตาม
  - **ERD:** แสดง PK/FK และสัญลักษณ์ crow's foot
  - **code:** ไฮไลต์บรรทัดทีละขั้น พร้อมตารางค่าตัวแปร
  - **summary:** หน้าสรุปเป็นข้อความ การ์ดตัวใหญ่อ่านง่าย 1–4 คอลัมน์ ขึ้นทีละการ์ด
  - **timeline:** roadmap ประวัติเวอร์ชัน หรือไทม์ไลน์เหตุขัดข้อง มีสถานะ เสร็จแล้ว / กำลังทำ / ต่อไป
  - **mindmap:** หัวข้อกลางแตกกิ่งสองฝั่ง กิ่งละสี ซ้อนได้หลายชั้น
  - **diff:** เขียนระบบ `before` และ `after` แล้วได้ภาพเดียวที่บอกว่าเพิ่มอะไร (เขียว) ลบอะไร (แดงขีดฆ่า) เปลี่ยนอะไร (ส้ม พร้อมข้อความเดิม)
  - กล่องขยายตามความยาวข้อความแทนการตัดเป็น … และกำหนด `"size": "l"` หรือ `"xl"` ให้กล่องใหญ่ขึ้นได้
- **มาสคอตผู้นำเสนอ:** Bowie (นกบาวเวอร์), Hoot (นกฮูกใส่แว่น), Pip, Nova, Bolt, Mo ยืนข้างไดอะแกรม โบกมือ ชี้จุดที่เน้น
  ดีใจตอนจบ และขยับปากตามคำบรรยาย
- **ชุดแอนิเมชันสำเร็จรูป (`animate`):** กล่องปรากฏ 10 แบบ, การเน้น 6 แบบ, เส้น 3 แบบ และของที่วิ่งตามเส้นเป็นจุด ดาวหาง หรือไอคอนอะไรก็ได้ เช่น ซองจดหมาย
- **เทมเพลต 14 แบบ** พร้อมใช้ ไม่ต้องให้ AI เขียนใหม่ทุกครั้ง (`list_templates` / `get_template` หรือกดจากหน้าแรกของแอป)
- **แก้ในแอปได้เอง (ไม่เสียค่า AI):**
  - **แก้ภาพ:** ลากย้ายกล่อง ลากขอบหรือมุมเพื่อปรับขนาด ดับเบิลคลิกแก้ชื่อ เปลี่ยนรายละเอียด ไอคอน สี ขนาดตัวอักษร
  - **ไทม์ไลน์แบบโปรแกรมตัดต่อ:** แทร็กฉาก แทร็กขั้น และแทร็กมาสคอต ดับเบิลคลิกเปลี่ยนชื่อฉากหรือคำบรรยาย ลากขอบขวาเพื่อตั้งเวลาแต่ละขั้น
    เลือกอารมณ์มาสคอตรายขั้น ทุกบล็อกบอก JSON path และกด "ดูใน JSON" ได้
  - **คลัง:** เทมเพลต มาสคอต แอนิเมชัน (ชี้เมาส์ดูตัวอย่าง) และโลโก้/ไอคอน 320 แบบ คลิกเดียวใช้กับฉากที่เปิดอยู่
  - ทุกการแก้บันทึกเป็นเวอร์ชันใหม่ ย้อนกลับได้
- **ส่งออกได้หลายแบบ:**
  - **HTML แบบกดทีละขั้น:** ไปขั้นถัดไปด้วยลูกศรหรือคลิก ฝังด้วย iframe ได้
  - **HTML ที่เล่นเอง**
  - **MP4 / GIF**
  - **PNG และ SVG:** ภาพไดอะแกรมที่เสร็จแล้ว
- **ใช้ผ่าน Claude Code (MCP):** ติดตั้งด้วย `claude mcp add --transport http bowerbird http://127.0.0.1:7436/mcp`
  แล้วเปิด `claude --model haiku` ในโฟลเดอร์งาน สั่งได้เลย เช่น
  - "สรุปการทำงานของ repo นี้แล้ววาด architecture พร้อมอนิเมชัน"
  - "สรุป session xxxx แล้ววาดให้หน่อย" (เครื่องมือ `read_session` อ่านบทสนทนาในเครื่องให้)

  `create_diagram` ส่งภาพตอนจบของทุกขั้นกลับไปให้ AI ตรวจงานตัวเอง
- **ผลทดสอบจริง:** ให้ Haiku 5.5 อ่าน repo นี้แล้ววาด ได้ไดอะแกรม 3 ฉาก พร้อมไฟล์ HTML และ MP4
  ใช้ 14 รอบ 94 วินาที ค่าใช้จ่าย **$0.021 (ประมาณ 70 สตางค์)**
- **โหมดคลิปการ์ตูนยังอยู่:** พิมพ์โจทย์แล้ว Haiku เขียนบทคลิป มีตัวละครนก Pip, Nova, หุ่นยนต์ Bolt และแมว Mo
  มีกราฟ โค้ด และ terminal ใช้เวลาประมาณ 10 วินาทีต่อคลิป และไม่ถึง 10 สตางค์

**เรียก Claude ได้ 2 ทาง:** ใช้ login ของ Claude Code ในเครื่อง (ไม่ต้องใส่ key) หรือใส่ Anthropic API key ในหน้าตั้งค่า

**การส่งออก:**
- **ต้องมี Node.js** (`brew install node`) สำหรับ MP4, GIF, PNG และ SVG ครั้งแรกแอปจะติดตั้งตัว render ให้เอง ใช้เวลาประมาณ 1 นาที
- **HTML ไม่ต้องมี Node**
