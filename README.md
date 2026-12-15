<div align="center">

<img src="build/icon.png" width="128" alt="Bowerbird icon">

# Bowerbird

**A cheap model draws animated explainers. Haiku writes a short scene script, and Bowerbird animates it with Remotion.
Export MP4, GIF, or one HTML file you can drop into any web page.**

![macOS](https://img.shields.io/badge/macOS-11%2B-black?logo=apple) ![Rust](https://img.shields.io/badge/Rust-Tauri%202-orange?logo=rust) ![Remotion](https://img.shields.io/badge/Remotion-4-0B84F3) ![License MIT](https://img.shields.io/badge/license-MIT-green)

[![Download for macOS](https://img.shields.io/badge/Download-macOS%20(Apple%20Silicon)-555CE6?style=for-the-badge&logo=apple)](https://github.com/pucksaeroi-beep/bowerbird/releases/latest/download/Bowerbird-mac-arm64.dmg)

[Download](#%EF%B8%8F-download) · [How it works](#-how-it-works) · [Features](#-features) · [MCP](#-use-it-from-claude-code-mcp) · [Script format](#-the-script-format) · [ภาษาไทย](#-ภาษาไทย)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/app-dark.png">
  <img src="docs/screenshots/app-light.png" alt="Bowerbird: an HTTPS explainer written by Haiku, with the edit history on the right">
</picture>

## ⬇️ Download

1. Download [Bowerbird-mac-arm64.dmg](https://github.com/pucksaeroi-beep/bowerbird/releases/latest/download/Bowerbird-mac-arm64.dmg), open it, and drag Bowerbird into Applications.
2. The app is not notarized. On the first launch macOS refuses to open it. Go to **System Settings → Privacy & Security → Open Anyway**, or run
   `xattr -dr com.apple.quarantine /Applications/Bowerbird.app`.
3. Bowerbird needs a way to reach Claude, either of these:
   - **Claude Code**: if `claude` is installed and logged in, Bowerbird uses it. You don't need a key.
   - **An Anthropic API key**: paste it in Settings.
4. Video export (MP4, GIF, WebM, PNG) needs **Node.js** (`brew install node`). On the first export Bowerbird installs the Remotion
   renderer into Application Support and Remotion downloads its own headless Chrome. This takes about a minute. HTML export works without Node.

## Why Bowerbird?

Making a model draw pictures or write animation code is slow, costly, and often breaks. Bowerbird splits the job in two:

- **The model writes a script.** A small JSON file says what to show: boxes, arrows, a packet flying between them, steps, a chart, code that types
  itself, a cartoon cat asking a question. It also sets when each thing appears and what the caption says.
- **Bowerbird draws it.** A library of ready-made, animated components handles layout, timing, easing, fonts (including Thai), and themes.
  A cheap model can't make it ugly.

The result: **Claude Haiku 5.5 writes a 30-second explainer in about 10 seconds for about $0.001–0.003 (less than ฿0.1)**.

## 🧠 How it works

```
 "Explain how DNS works"  ──▶  Haiku 5.5  ──▶  script.json  ──▶  checked ──▶  Remotion components  ──▶  MP4 / GIF / HTML
                                    ▲                              │
                                    └──── "arrow 3 points at nothing, fix it" (at most 2 rounds)
```

- The script format is documented once, in [`prompt/spec.md`](prompt/spec.md), and sent as a cached system prompt.
- Every reply is validated (`src-tauri/src/validate.rs`): unknown element types, arrows to missing elements, and non-numeric chart data.
  When something is wrong, the model gets the list of problems and fixes the script.
- The layout engine (`src/scene/normalize.ts`) fills in what the model leaves out:
  - auto layout;
  - default timing, so that an arrow never appears before both of its ends;
  - space for a talking character's speech bubble;
  - scene length from the captions' reading time.

## ✨ Features

| | |
|---|---|
| ![New](docs/screenshots/new.png) | **Describe it.** Type what to explain in any language. Choose 16:9, 9:16 (Reels, TikTok, Shorts), or 1:1, a theme (light, dark, paper, blueprint, candy), and a length, or let the model choose. |
| ![Gallery](docs/screenshots/gallery.png) | **21 animated building blocks.** Diagrams (nodes, arrows with flowing dots, packets), steps, timelines, lists, bar, line, and pie charts, counters, progress bars, code that types itself, a terminal session, tables, sticky notes, about 200 icons, any emoji, and free SVG. **Four characters** (Pip the bird, Nova, Bolt the robot, Mo the cat) with 7 moods, poses, blinking, talking mouths, and speech bubbles. Every frame above was scripted by Haiku. |
| ![Settings](docs/screenshots/settings.png) | **Edit by chatting.** For example, "use the dark theme", "add a summary scene", or "make the cat say…". Every version is kept and you can go back to any of them. Each version shows its model, time, and cost. You can also edit the JSON directly; the editor checks it as you type. Haiku 5.5 is the default writer; Sonnet 5.5 and Opus 5.5 are one click away. |

**Exports**

- **MP4** (H.264, 1080p), **WebM**, **GIF** (half size), and **PNG** frames, saved to `~/Movies/Bowerbird`.
- **HTML**: one self-contained file of about 1 MB with the player, fonts, and script inlined. It works offline. Embed it with
  `<iframe src="explainer.html" style="width:100%;aspect-ratio:16/9;border:0"></iframe>`.

## 🤖 Use it from Claude Code (MCP)

While Bowerbird is open, it runs an MCP server on `127.0.0.1:7436`:

```bash
claude mcp add --transport http bowerbird http://127.0.0.1:7436/mcp
```

| Tool | What it does |
|---|---|
| `create_animation` | Turns a description into a new animation. Haiku writes the script. Pass `preview: true` to get a contact sheet image back. |
| `edit_animation` | Changes an animation with an instruction. The old version stays in the history. |
| `preview` | Returns a contact sheet: 2–8 frames spread over the movie. |
| `export` | Renders `mp4`, `gif`, `webm`, `html`, or `png` and returns the file path. |
| `list_animations`, `get_script` | Lists saved animations, or returns one animation's script. |
| `guide`, `set_script` | Return the script format, or save a script that you write yourself. Scripts saved this way are validated too. |

A big model (Opus, Sonnet) can delegate the drawing to Haiku with `create_animation`, look at the preview, and ask for fixes. Only short
instructions travel through the expensive model.

## 📜 The script format

```json
{
  "title": "How caching works", "aspect": "16:9", "theme": "light", "accent": "orange",
  "scenes": [
    { "title": "With a cache", "caption": "The answer is already close by",
      "elements": [
        { "id": "app", "type": "node", "label": "App", "icon": "smartphone", "x": 15, "y": 50 },
        { "id": "cache", "type": "node", "label": "Cache", "icon": "zap", "x": 50, "y": 50, "color": "orange" },
        { "id": "db", "type": "node", "label": "Database", "icon": "database", "shape": "cylinder", "x": 85, "y": 50 },
        { "type": "arrow", "from": "app", "to": "cache", "label": "hit!", "flow": true },
        { "type": "packet", "from": "cache", "to": "app", "emoji": "📦", "at": 2.4 },
        { "type": "character", "who": "pip", "mood": "excited", "x": 88, "y": 76, "say": "5 ms!", "at": 3 }
      ] }
  ]
}
```

The full reference is [`prompt/spec.md`](prompt/spec.md), the same text the model reads. The [`examples/`](examples) folder has five scripts, four of
them written by Haiku.

## 📦 Install from source

Needs Rust, Node 20+, and the Xcode Command Line Tools.

```bash
npm install
npm run build        # app UI + embeddable player + Remotion bundle
npm test             # layout/timing tests (node) + script checks, storage, HTML export (cargo)
npm run dist         # src-tauri/target/release/bundle/macos/Bowerbird.app
npm run install-app  # copy to /Applications
npm run dev          # live app
npm run studio       # Remotion Studio with an example script
```

To try the prompt without the app, run `scripts/try-haiku.sh "explain X" name /tmp/out`. It asks Haiku through Claude Code and renders a
contact sheet.

## 💾 Where data lives

- Projects and settings, including the API key if you set one: `~/Library/Application Support/Bowerbird/`.
- Exports: `~/Movies/Bowerbird/`, or the folder you choose in Settings.
- Nothing is sent anywhere except the prompt and script that go to Claude (the Anthropic API, or Claude Code).

## 🧱 Project structure

```
prompt/spec.md            the script format the model reads (single source of truth)
src/scene/                the animation engine (React + Remotion)
  normalize.ts            loose script → laid-out, timed movie (auto layout, timing, collision rules)
  Movie.tsx               scenes, transitions, camera, captions, enter/exit/emphasis animations
  elements.tsx charts.tsx code.tsx connectors.tsx character.tsx icons.ts theme.ts
src/app/                  the desktop UI (React), with a browser mock in api.ts for screenshots
src/player/embed.tsx      the one-file player used by HTML export
src/remotion/             the Remotion entry used for video rendering
renderer/render.mjs       Node renderer: mp4 / gif / webm / png / contact sheets
src-tauri/src/            Rust: ai.rs (Claude via API or Claude Code), validate.rs, store.rs, render.rs, mcp.rs
test/                     node tests for the layout engine
```

## 📄 License

MIT for Bowerbird's own code. Video rendering uses [Remotion](https://www.remotion.dev), which has
[its own license](https://www.remotion.dev/license): it is free for individuals and small teams, and some companies need a company license.

---

## 🇹🇭 ภาษาไทย

**Bowerbird** เป็นแอป Mac (Rust + Tauri) ที่ให้โมเดลราคาถูกอย่าง **Claude Haiku 5.5** วาดภาพเคลื่อนไหวอธิบายการทำงานต่าง ๆ
ส่งออกเป็นวิดีโอ MP4 / GIF หรือหน้า HTML ไฟล์เดียวที่เอาไปฝังในเว็บได้

- **วิธีที่ทำให้ราคาถูกและไม่พัง:** โมเดลไม่ต้องวาดหรือเขียนโค้ดเอง แค่เขียน "บท" สั้น ๆ เป็น JSON ว่าฉากไหนมีอะไร เช่น กล่อง ลูกศร ข้อมูลที่วิ่งไปมา ขั้นตอน
  กราฟ โค้ด หรือตัวละคร แล้ว Bowerbird วาดและทำแอนิเมชันให้ ต่อคลิป 30 วินาทีใช้เวลาประมาณ 10 วินาที **ค่าใช้จ่ายไม่ถึง 10 สตางค์**
- **ตรวจบทอัตโนมัติ:** ถ้าบทผิด เช่น ลูกศรชี้ไปที่ของที่ไม่มีอยู่ แอปจะส่งรายการจุดผิดกลับไปให้โมเดลแก้เอง (ไม่เกิน 2 รอบ)
- **มีส่วนประกอบสำเร็จรูป 21 แบบ:** เช่น diagram, ขั้นตอน, timeline, กราฟแท่ง/เส้น/วงกลม, ตัวเลขนับขึ้น, โค้ดพิมพ์เอง และ terminal
  ไอคอนประมาณ 200 แบบ และ emoji ทุกตัว
- **ตัวละคร 4 ตัว:** นก Pip, Nova, หุ่นยนต์ Bolt และแมว Mo มี 7 อารมณ์ กะพริบตา ขยับปากพูด และมีกรอบคำพูด
- **รองรับภาษาไทยเต็มที่:** ใช้ฟอนต์ IBM Plex Sans Thai ฝังมาในตัว
- **สั่งแก้ด้วยการแชท:** เช่น "เปลี่ยนเป็นธีมมืด" แอปเก็บทุกเวอร์ชันไว้ ย้อนกลับได้ และแต่ละเวอร์ชันบอกค่าใช้จ่ายเป็นบาท
- **ส่งออกได้หลายแบบ:** MP4 1080p, GIF, WebM, PNG และ HTML (ฝังในเว็บด้วย iframe ได้ทันที)
- **ใช้กับ Claude Code ได้ผ่าน MCP:** สั่ง `claude mcp add --transport http bowerbird http://127.0.0.1:7436/mcp`
  แล้วให้ Claude สั่งสร้าง แก้ ดูภาพตัวอย่าง และส่งออกได้เอง

**เรียก Claude ได้ 2 ทาง:** ใช้ login ของ Claude Code ที่มีอยู่ในเครื่อง (ไม่ต้องใส่ key) หรือใส่ Anthropic API key ในหน้าตั้งค่า

**ส่งออกวิดีโอต้องมี Node.js** (`brew install node`) ครั้งแรกแอปจะติดตั้งตัว render ให้เอง ใช้เวลาประมาณ 1 นาที ส่วนการส่งออก HTML ไม่ต้องมี Node
