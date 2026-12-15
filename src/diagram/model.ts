// Reads a loose diagram description (what a model writes) into a clean model. Never throws.
//
//   { "type": "architecture" | "flow" | "sequence" | "erd" | "code",
//     "nodes": [...], "groups": [...], "edges": ["a -> b: label", ...],          architecture / flow
//     "actors": [...], "messages": ["a -> b: call", "b --> a: reply"],           sequence
//     "tables": [{ "id", "columns": ["id uuid pk", ...] }], "relations": ["users 1--* orders"],   erd
//     "code": "...", "lang": "ts",                                                code
//     "items": ["a point", { "title", "text", "asset" }], "columns": 2,            summary (a page of text)
//     "events": [{ "date", "title", "text", "asset", "status" }],                 timeline / roadmap
//     "root": "topic", "branches": [{ "label", "children": [...] }],              mindmap
//     "before": {...}, "after": {...}  (or "status": "added" on nodes/edges)      diff
//     "animate": { "enter", "focus", "packet", "edges" },                         ready-made motion presets
//     "edit": { "<id>": { "x", "y", "w", "h", "font" } },                         moved/resized in the app
//     "steps": [{ "say", "show", "focus", "flow", "note", "lines", "vars", "seconds", "mascot" }] }
import { color, PALETTE, PALETTE_ORDER } from '../scene/theme';

export type DType = 'architecture' | 'flow' | 'sequence' | 'erd' | 'code' | 'summary' | 'timeline' | 'mindmap';
export type Status = 'added' | 'removed' | 'changed' | '';
export type Card = 'one' | 'zero-one' | 'many' | 'one-many' | 'zero-many';

export type DCol = { name: string; type: string; pk: boolean; fk: string; flags: string };
export type DNode = {
  id: string;
  label: string;
  sub: string;
  asset: string;
  shape: string; // card | box | start | end | decision | io | db | sub | note | table | actor | text | event | topic
  color: string | null;
  size: number; // 1 normal, up to 2.2: how wide the box may grow
  group: string | null;
  cols: DCol[];
  font?: number; // text scale (1 = normal); the whole box grows with it
  status?: Status; // diff: what happened to it
  was?: string; // diff: the old label/text when it changed
  date?: string; // timeline
  state?: string; // timeline: done | now | next
  level?: number; // mindmap: 0 root, 1 branch, 2+
  parent?: string; // mindmap
  enter?: string; // its own entrance animation
};
export type Anim = { enter: string; focus: string; packet: string; edges: string };
export type Edit = { x?: number; y?: number; w?: number; h?: number; font?: number };
export type DGroup = { id: string; label: string; color: string; parent: string | null };
export type DEdge = {
  id: string;
  from: string;
  to: string;
  fromCol: string;
  toCol: string;
  label: string;
  dashed: boolean;
  both: boolean;
  color: string | null;
  card: [Card, Card] | null;
  status?: Status;
};
export type DMsg = { from: string; to: string; label: string; dashed: boolean; say: string; note: string; activate: boolean };
export type DBlock = { kind: string; label: string; from: number; to: number };
export type DNote = { on: string; text: string };
export type DStep = {
  say: string;
  show: string[];
  focus: string[];
  flow: string[]; // edge ids, in order
  notes: DNote[];
  zoom: boolean;
  lines: [number, number][];
  vars: Record<string, string> | null;
  title: string;
  seconds: number; // 0 = as long as it needs
  mascot: { mood: string; pose: string; say: string } | null;
};
export type DModel = {
  type: DType;
  direction: 'RIGHT' | 'DOWN';
  directionSet: boolean; // the script chose it
  nodes: DNode[];
  groups: DGroup[];
  edges: DEdge[];
  messages: DMsg[];
  blocks: DBlock[];
  code: { text: string; lang: string; file: string };
  columns: number; // summary: 0 = choose
  steps: DStep[];
  warnings: string[];
  anim: Anim;
  edit: Record<string, Edit>;
  diff: boolean;
  thai: boolean; // the text is Thai (for built-in words like "ใหม่")
};

export const ENTERS = ['pop', 'fade', 'rise', 'drop', 'zoom', 'slide', 'flip', 'bounce', 'wipe', 'none'] as const;
export const FOCUSES = ['ring', 'pulse', 'glow', 'shake', 'bounce', 'spotlight'] as const;
export const EDGE_STYLES = ['draw', 'fade', 'flow'] as const;
export const PACKETS = ['dot', 'comet', 'pulse'] as const; // or any asset name: "mail", "file", "key", "user", "database" …

const str = (v: unknown, d = '') => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : d);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const slug = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '_');

const TYPE_ALIASES: Record<string, DType> = {
  architecture: 'architecture', arch: 'architecture', system: 'architecture', infra: 'architecture', infrastructure: 'architecture',
  component: 'architecture', components: 'architecture', c4: 'architecture', deployment: 'architecture', graph: 'architecture',
  dataflow: 'architecture', 'data-flow': 'architecture', network: 'architecture', overview: 'architecture',
  flow: 'flow', flowchart: 'flow', logic: 'flow', process: 'flow', algorithm: 'flow', decision: 'flow', state: 'flow', 'state-machine': 'flow', activity: 'flow',
  sequence: 'sequence', 'sequence-diagram': 'sequence', sequencediagram: 'sequence', interaction: 'sequence',
  erd: 'erd', er: 'erd', database: 'erd', db: 'erd', schema: 'erd', 'er-diagram': 'erd', erdiagram: 'erd', tables: 'erd',
  code: 'code', 'code-walkthrough': 'code', walkthrough: 'code', snippet: 'code',
  summary: 'summary', text: 'summary', slide: 'summary', points: 'summary', bullets: 'summary', cards: 'summary', list: 'summary',
  recap: 'summary', tldr: 'summary', 'key-points': 'summary', keypoints: 'summary', highlights: 'summary', page: 'summary', 'สรุป': 'summary',
  timeline: 'timeline', roadmap: 'timeline', milestones: 'timeline', history: 'timeline', events: 'timeline', changelog: 'timeline', chronology: 'timeline', plan: 'timeline', 'ไทม์ไลน์': 'timeline',
  mindmap: 'mindmap', 'mind-map': 'mindmap', mind: 'mindmap', tree: 'mindmap', brainstorm: 'mindmap', topics: 'mindmap', outline: 'mindmap', 'แผนผังความคิด': 'mindmap',
};
const DIFF_TYPES = new Set(['diff', 'compare', 'comparison', 'before-after', 'beforeafter', 'change', 'changes', 'pr', 'pull-request', 'delta', 'เทียบ']);

const ENTER_ALIASES: Record<string, string> = {
  pop: 'pop', spring: 'pop', fade: 'fade', 'fade-in': 'fade', fadein: 'fade', rise: 'rise', up: 'rise', 'slide-up': 'rise', drop: 'drop', down: 'drop', fall: 'drop',
  zoom: 'zoom', grow: 'zoom', scale: 'zoom', slide: 'slide', left: 'slide', 'slide-in': 'slide', flip: 'flip', turn: 'flip', bounce: 'bounce', jelly: 'bounce',
  wipe: 'wipe', draw: 'wipe', reveal: 'wipe', type: 'wipe', typewriter: 'wipe', none: 'none', instant: 'none', cut: 'none',
};
const FOCUS_ALIASES: Record<string, string> = {
  ring: 'ring', outline: 'ring', highlight: 'ring', pulse: 'pulse', beat: 'pulse', glow: 'glow', shine: 'glow', shake: 'shake', wiggle: 'shake', jiggle: 'shake',
  bounce: 'bounce', jump: 'bounce', spotlight: 'spotlight', spot: 'spotlight', dim: 'spotlight',
};
export const enterOf = (v: unknown, d = '') => ENTER_ALIASES[str(v).toLowerCase().trim()] ?? d;
function animOf(raw: any): Anim {
  const a = raw && typeof raw === 'object' ? raw : typeof raw === 'string' ? { enter: raw } : {};
  const edges = str(a.edges ?? a.edge ?? a.lines).toLowerCase();
  return {
    enter: enterOf(a.enter ?? a.in ?? a.appear ?? a.nodes, 'pop'),
    focus: FOCUS_ALIASES[str(a.focus ?? a.emphasis ?? a.highlight).toLowerCase()] ?? 'ring',
    packet: str(a.packet ?? a.packets ?? a.token, 'dot').trim() || 'dot',
    edges: (EDGE_STYLES as readonly string[]).includes(edges) ? edges : edges === 'marching' || edges === 'ants' || edges === 'live' ? 'flow' : 'draw',
  };
}
const STATUS: Record<string, Status> = {
  added: 'added', add: 'added', new: 'added', '+': 'added', created: 'added', 'ใหม่': 'added', 'เพิ่ม': 'added',
  removed: 'removed', remove: 'removed', deleted: 'removed', delete: 'removed', gone: 'removed', '-': 'removed', 'ลบ': 'removed',
  changed: 'changed', change: 'changed', modified: 'changed', updated: 'changed', '~': 'changed', 'แก้': 'changed', 'เปลี่ยน': 'changed',
};
const statusOf = (v: unknown): Status => STATUS[str(v).toLowerCase().trim()] ?? '';
function editsOf(v: any): Record<string, Edit> {
  const out: Record<string, Edit> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [id, e] of Object.entries<any>(v)) {
    if (!e || typeof e !== 'object') continue;
    const o: Edit = {};
    for (const k of ['x', 'y', 'w', 'h', 'font'] as const) if (typeof e[k] === 'number' && isFinite(e[k])) o[k] = e[k];
    if (o.font != null) o.font = Math.max(0.6, Math.min(2.5, o.font));
    if (o.w != null) o.w = Math.max(60, o.w);
    if (o.h != null) o.h = Math.max(30, o.h);
    if (Object.keys(o).length) out[id] = o;
  }
  return out;
}
const fontOf = (raw: any): number | undefined => {
  const v = raw?.font ?? raw?.fontSize ?? raw?.font_size ?? raw?.textSize ?? raw?.text_size;
  if (typeof v === 'number' && isFinite(v)) return Math.max(0.6, Math.min(2.5, v > 6 ? v / 24 : v));
  const k = str(v).toLowerCase();
  return ({ s: 0.85, small: 0.85, m: 1, normal: 1, l: 1.3, large: 1.3, big: 1.3, xl: 1.6, huge: 2 } as Record<string, number>)[k];
};

/** "l", "wide", 1.5 … → how much wider than normal a box may grow. */
export function sizeOf(raw: any): number {
  if (raw?.wide === true) return 1.6;
  const v = raw?.size ?? raw?.width;
  if (typeof v === 'number' && isFinite(v)) return Math.max(0.8, Math.min(2.2, v > 10 ? v / 290 : v));
  const k = String(v ?? '').toLowerCase();
  return ({ s: 0.85, small: 0.85, m: 1, medium: 1, normal: 1, l: 1.6, large: 1.6, wide: 1.6, big: 1.6, xl: 2.2, 'x-large': 2.2, huge: 2.2, full: 2.2 } as Record<string, number>)[k] ?? 1;
}

const SHAPES: Record<string, string> = {
  start: 'start', begin: 'start', end: 'end', stop: 'end', finish: 'end', terminal: 'end',
  decision: 'decision', if: 'decision', condition: 'decision', choice: 'decision', diamond: 'decision', branch: 'decision', question: 'decision',
  io: 'io', input: 'io', output: 'io', parallelogram: 'io',
  db: 'db', database: 'db', cylinder: 'db', data: 'db', store: 'db', storage: 'db',
  sub: 'sub', subroutine: 'sub', function: 'sub', call: 'sub', predefined: 'sub',
  note: 'note', comment: 'note',
  process: 'box', box: 'box', step: 'box', action: 'box', task: 'box', rect: 'box', rectangle: 'box', state: 'box',
  card: 'card', service: 'card', component: 'card',
};

const ARROW = /\s*(<-->|<->|<==>|-->>|->>|-\.->|\.\.>|\.->|-->|->|==>|=>|~>|→)\s*/;

/** "a -> b -> c: label" → [{from a, to b}, {from b, to c, label}] */
export function parseEdgeText(t: string): { from: string; to: string; label: string; dashed: boolean; both: boolean }[] {
  const parts = t.split(ARROW);
  if (parts.length < 3) return [];
  let last = parts[parts.length - 1];
  let label = '';
  const ci = last.indexOf(':');
  if (ci >= 0) {
    label = last.slice(ci + 1).trim();
    last = last.slice(0, ci).trim();
    parts[parts.length - 1] = last;
  }
  const out = [];
  for (let i = 0; i + 2 < parts.length; i += 2) {
    const op = parts[i + 1];
    const from = parts[i].trim();
    const to = parts[i + 2].trim();
    if (!from || !to) continue;
    out.push({
      from, to,
      label: i + 2 === parts.length - 1 ? label : '',
      dashed: op.includes('--') || op.includes('.') || op === '~>',
      both: op.startsWith('<'),
    });
  }
  return out;
}

const CARD_TOKENS: [RegExp, Card][] = [
  [/^(\|\||\||1|one|1\.\.1)$/i, 'one'],
  [/^(\|o|o\||0\.\.1|\?|zero-one|optional)$/i, 'zero-one'],
  [/^(\}\||\|\{|1\.\.\*|1\.\.n|\+|one-many)$/i, 'one-many'],
  [/^(\}o|o\{|0\.\.\*|0\.\.n|zero-many)$/i, 'zero-many'],
  [/^(\*|n|m|many|\{|\})$/i, 'many'],
];
function card(tok: string): Card {
  for (const [re, c] of CARD_TOKENS) if (re.test(tok.trim())) return c;
  return 'one';
}

/** "users.id 1--* orders.user_id: places" or mermaid "USERS ||--o{ ORDERS : places" */
export function parseRelation(t: string): { from: string; fromCol: string; to: string; toCol: string; card: [Card, Card]; label: string; dashed: boolean } | null {
  let s = t.trim();
  let label = '';
  const ci = s.search(/\s:\s|:\s|\s:$/);
  if (ci >= 0) {
    label = s.slice(ci).replace(/^\s*:\s*/, '').trim().replace(/^["']+|["']+$/g, '').trim();
    s = s.slice(0, ci).trim();
  }
  const m = s.match(/^(\S+)\s*([|}{o0-9.*nNm+?]*)(--|\.\.|==|-)([|}{o0-9.*nNm+?]*)\s*(\S+)$/);
  if (!m) {
    const e = parseEdgeText(t);
    if (!e.length) return null;
    const [a, ac] = e[0].from.split('.');
    const [b, bc] = e[0].to.split('.');
    return { from: a, fromCol: ac ?? '', to: b, toCol: bc ?? '', card: ['one', 'many'], label: e[0].label, dashed: false };
  }
  const [, l, lc, op, rc, r] = m;
  const [a, ac] = l.split('.');
  const [b, bc] = r.split('.');
  return { from: a, fromCol: ac ?? '', to: b, toCol: bc ?? '', card: [card(lc || '1'), card(rc || '*')], label, dashed: op === '..' };
}

function parseCol(c: any): DCol {
  if (c && typeof c === 'object') {
    return {
      name: str(c.name ?? c.column ?? c.id),
      type: str(c.type),
      pk: !!(c.pk || c.primary || c.key === 'pk' || /pk|primary/i.test(str(c.key))),
      fk: str(c.fk ?? c.ref ?? c.references ?? (c.key === 'fk' ? 'fk' : '')),
      flags: arr(c.flags).join(' ') || str(c.note),
    };
  }
  // "user_id uuid fk -> users.id unique" | "PK id int" | "id: uuid (pk)"
  const s = str(c).replace(/[(),]/g, ' ').replace(/:/g, ' ').trim();
  const words = s.split(/\s+/);
  let pk = false;
  let fk = '';
  const rest: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const lw = w.toLowerCase();
    if (lw === 'pk' || lw === 'primary' || lw === '🔑') { pk = true; if (words[i + 1]?.toLowerCase() === 'key') i++; continue; }
    if (lw === 'fk' || lw === 'references' || lw === 'ref') {
      fk = 'fk';
      const nxt = words[i + 1] === '->' || words[i + 1] === '→' ? words[i + 2] : words[i + 1];
      if (nxt && /\w+\.\w+/.test(nxt)) { fk = nxt; i += words[i + 1] === '->' || words[i + 1] === '→' ? 2 : 1; }
      continue;
    }
    if (w === '->' || w === '→') { const nxt = words[i + 1]; if (nxt) { fk = nxt; i++; } continue; }
    rest.push(w);
  }
  // mermaid order is "type name"; ours is "name type" — guess by common type words
  let [a = '', b = '', ...more] = rest;
  if (/^(int|integer|bigint|uuid|text|varchar|string|bool|boolean|date|datetime|timestamp|timestamptz|float|double|decimal|numeric|json|jsonb|serial|char|blob|bytea|money|time)\b/i.test(a) && b && !/^(int|uuid|text)/i.test(b)) [a, b] = [b, a];
  const flags = more.join(' ');
  return { name: a, type: b, pk, fk, flags };
}

function step(s: any): DStep {
  if (typeof s === 'string') s = { say: s };
  s = s ?? {};
  const notes: DNote[] = [];
  for (const n of arr(s.note ?? s.notes ?? s.callout)) {
    if (typeof n === 'string') notes.push({ on: '', text: n });
    else if (n && typeof n === 'object') notes.push({ on: str(n.on ?? n.target ?? n.node ?? n.at), text: str(n.text ?? n.say ?? n.label) });
  }
  const lines: [number, number][] = [];
  for (const l of arr(s.lines ?? s.line ?? s.highlight_lines)) {
    if (typeof l === 'number') lines.push([l, l]);
    else if (Array.isArray(l) && l.length === 2 && l.every((x) => typeof x === 'number')) lines.push([l[0], l[1]]);
    else for (const part of str(l).split(',')) {
      const m = part.trim().match(/^(\d+)\s*(?:-|–|\.\.)\s*(\d+)$/) ?? part.trim().match(/^(\d+)$/);
      if (m) lines.push([+m[1], +(m[2] ?? m[1])]);
    }
  }
  // [3,5] as one range is ambiguous with lines 3 and 5: treat a 2-number array as a range
  const rawLines = s.lines ?? s.line;
  if (Array.isArray(rawLines) && rawLines.length === 2 && rawLines.every((x: any) => typeof x === 'number')) {
    lines.length = 0;
    lines.push([Math.min(rawLines[0], rawLines[1]), Math.max(rawLines[0], rawLines[1])]);
  }
  let vars: Record<string, string> | null = null;
  const v = s.vars ?? s.variables ?? s.state;
  if (v && typeof v === 'object' && !Array.isArray(v)) vars = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' ? x : JSON.stringify(x)]));
  const ids = (x: unknown) => arr(x).flatMap((y: any) => (typeof y === 'string' ? [y] : y && typeof y === 'object' && y.id ? [str(y.id)] : []));
  return {
    say: str(s.say ?? s.text ?? s.caption ?? s.narration ?? s.explain ?? s.description),
    show: ids(s.show ?? s.reveal ?? s.add ?? s.nodes),
    focus: ids(s.focus ?? s.highlight ?? s.emphasis),
    flow: ids(s.flow ?? s.path ?? s.packets ?? s.packet ?? s.send),
    notes,
    zoom: s.zoom === true || s.zoom === 'true' || s.camera === 'zoom',
    lines,
    vars,
    title: str(s.title),
    seconds: Math.max(0, Math.min(120, Number(s.seconds ?? s.duration ?? s.hold ?? s.secs) || 0)),
    mascot: mascotStep(s),
  };
}

function mascotStep(s: any): DStep['mascot'] {
  const m = s.mascot ?? s.presenter ?? s.character;
  if (typeof m === 'string') return { mood: m, pose: '', say: '' };
  if (m && typeof m === 'object') return { mood: str(m.mood ?? m.face ?? m.feel), pose: str(m.pose ?? m.gesture), say: str(m.say ?? m.text ?? m.bubble) };
  if (s.mood || s.pose) return { mood: str(s.mood), pose: str(s.pose), say: '' };
  return null;
}

export function parseDiagram(d: any, sceneSteps?: unknown): DModel {
  const warnings: string[] = [];
  d = d ?? {};
  let rawType = str(d.type ?? d.kind ?? d.diagram, '').toLowerCase().replace(/\s+/g, '-');
  // before/after: one picture where what changed is marked
  let diff = false;
  if (DIFF_TYPES.has(rawType) || (d.before && d.after)) {
    d = mergeDiff(d);
    rawType = str(d.type, '').toLowerCase();
    diff = true;
  }
  let type: DType =
    TYPE_ALIASES[rawType] ??
    (d.messages || d.actors || d.participants ? 'sequence' : d.tables || d.entities ? 'erd' : d.code ? 'code'
      : d.events || d.milestones ? 'timeline' : d.root || d.branches || d.center || d.topic ? 'mindmap'
      : (d.items || d.points || d.bullets) && !d.edges ? 'summary' : 'architecture');
  const direction: 'RIGHT' | 'DOWN' = /^(down|td|tb|vertical|top)/i.test(str(d.direction ?? d.dir ?? d.layout))
    ? 'DOWN'
    : /^(right|lr|horizontal|left)/i.test(str(d.direction ?? d.dir ?? d.layout))
      ? 'RIGHT'
      : type === 'flow' ? 'DOWN' : 'RIGHT';

  const nodes: DNode[] = [];
  const groups: DGroup[] = [];
  const edges: DEdge[] = [];
  const byKey = new Map<string, DNode>();
  let ci = 0;
  const auto = () => PALETTE[PALETTE_ORDER[ci++ % PALETTE_ORDER.length]];

  const addNode = (raw: any, group: string | null, forceShape?: string): DNode | null => {
    if (typeof raw === 'string') raw = { id: raw, label: raw };
    if (!raw || typeof raw !== 'object') return null;
    const id = str(raw.id ?? raw.name ?? raw.key ?? raw.label ?? raw.title).trim();
    if (!id) return null;
    if (byKey.has(id.toLowerCase())) return byKey.get(id.toLowerCase())!;
    const shapeIn = str(raw.shape ?? raw.kind ?? raw.type).toLowerCase();
    const n: DNode = {
      id,
      label: str(raw.label ?? raw.title ?? raw.name ?? raw.text, id),
      sub: str(raw.sub ?? raw.subtitle ?? raw.body ?? raw.description ?? raw.desc ?? raw.tech ?? raw.detail),
      asset: str(raw.asset ?? raw.icon ?? raw.logo ?? raw.tech_icon),
      shape: forceShape ?? SHAPES[shapeIn] ?? (type === 'flow' ? 'box' : 'card'),
      color: raw.color ? color(raw.color, '') || null : null,
      group: str(raw.group ?? raw.parent ?? raw.in, '') || group,
      size: sizeOf(raw),
      cols: [],
    };
    extras(n, raw);
    nodes.push(n);
    byKey.set(id.toLowerCase(), n);
    if (n.label.toLowerCase() !== id.toLowerCase() && !byKey.has(n.label.toLowerCase())) byKey.set(n.label.toLowerCase(), n);
    return n;
  };
  const extras = (n: DNode, raw: any) => {
    const f = fontOf(raw);
    if (f) n.font = f;
    const st = statusOf(raw.status ?? raw.diff ?? raw.change);
    if (st) n.status = st;
    if (raw.was != null || raw.before != null) n.was = str(raw.was ?? raw.before);
    const en = enterOf(raw.enter ?? raw.animation ?? raw.animate);
    if (en) n.enter = en;
  };

  const addGroup = (raw: any, parent: string | null) => {
    if (!raw || typeof raw !== 'object') return;
    const id = str(raw.id ?? raw.name ?? raw.label).trim();
    if (!id) return;
    groups.push({ id, label: str(raw.label ?? raw.title ?? raw.name, id), color: color(raw.color, ''), parent: str(raw.parent ?? raw.group, '') || parent });
    for (const c of arr(raw.nodes ?? raw.children ?? raw.items)) {
      if (c && typeof c === 'object' && (c.nodes || c.children)) addGroup(c, id);
      else addNode(c, id);
    }
    for (const g of arr(raw.groups)) addGroup(g, id);
  };

  // nodes and groups
  if (type === 'erd') {
    for (const t of arr(d.tables ?? d.entities ?? d.nodes)) {
      const n = addNode(t, null, 'table');
      if (!n) continue;
      n.cols = arr(t?.columns ?? t?.fields ?? t?.attributes ?? t?.cols).map(parseCol).filter((c) => c.name);
    }
  } else if (type === 'sequence') {
    for (const a of arr(d.actors ?? d.participants ?? d.nodes)) addNode(a, null, 'actor');
  } else if (type === 'summary') {
    // a page of text: each item is a card (title + text) or a plain point
    arr(d.items ?? d.points ?? d.bullets ?? d.cards ?? d.nodes ?? d.sections).forEach((it: any, i: number) => {
      if (typeof it === 'number') it = String(it);
      if (typeof it === 'string') it = { text: it };
      if (!it || typeof it !== 'object') return;
      const id = str(it.id ?? it.key, `p${i + 1}`).trim() || `p${i + 1}`;
      if (byKey.has(id.toLowerCase())) return;
      const n: DNode = {
        id,
        label: str(it.title ?? it.label ?? it.heading ?? it.name),
        sub: str(it.text ?? it.body ?? it.description ?? it.desc ?? it.detail ?? it.sub ?? it.content),
        asset: str(it.asset ?? it.icon ?? it.logo),
        shape: 'text',
        color: it.color ? color(it.color, '') || null : null,
        group: null,
        size: sizeOf(it),
        cols: [],
      };
      if (Array.isArray(it.points ?? it.bullets)) n.sub = [n.sub, ...arr(it.points ?? it.bullets).map((x: any) => '• ' + str(x))].filter(Boolean).join('\n');
      if (!n.label && !n.sub) return;
      extras(n, it);
      nodes.push(n);
      byKey.set(id.toLowerCase(), n);
      if (n.label && !byKey.has(n.label.toLowerCase())) byKey.set(n.label.toLowerCase(), n);
    });
  } else if (type === 'timeline') {
    arr(d.events ?? d.milestones ?? d.items ?? d.nodes ?? d.steps_list).forEach((it: any, i: number) => {
      if (typeof it === 'number') it = String(it);
      if (typeof it === 'string') {
        // "2024: launch" or "Q1 — beta"
        const m = it.match(/^\s*([^:—–]{1,24}?)\s*[:—–]\s*(.+)$/);
        it = m ? { date: m[1], title: m[2] } : { title: it };
      }
      if (!it || typeof it !== 'object') return;
      const id = str(it.id ?? it.key, `e${i + 1}`).trim() || `e${i + 1}`;
      if (byKey.has(id.toLowerCase())) return;
      const n: DNode = {
        id,
        label: str(it.title ?? it.label ?? it.name ?? it.event ?? it.heading),
        sub: str(it.text ?? it.body ?? it.description ?? it.desc ?? it.detail ?? it.sub),
        asset: str(it.asset ?? it.icon ?? it.logo),
        shape: 'event',
        color: it.color ? color(it.color, '') || null : null,
        group: null,
        size: sizeOf(it),
        cols: [],
        date: str(it.date ?? it.when ?? it.time ?? it.at ?? it.period ?? it.year ?? it.version),
        state: /^(done|complete|completed|shipped|past|เสร็จ)/i.test(str(it.status ?? it.state)) ? 'done'
          : /^(now|current|doing|in.?progress|active|wip|กำลัง)/i.test(str(it.status ?? it.state)) ? 'now'
          : /^(next|todo|planned|future|later|soon|ต่อไป|แผน)/i.test(str(it.status ?? it.state)) ? 'next' : '',
      };
      if (!n.label && !n.sub && !n.date) return;
      extras(n, it);
      nodes.push(n);
      byKey.set(id.toLowerCase(), n);
      if (n.label && !byKey.has(n.label.toLowerCase())) byKey.set(n.label.toLowerCase(), n);
    });
  } else if (type === 'mindmap') {
    // a tree: root + branches with children (any depth), or flat nodes with "parent"
    const addTopic = (raw: any, parent: DNode | null, level: number, path: string): DNode | null => {
      if (typeof raw === 'number') raw = String(raw);
      if (typeof raw === 'string') raw = { label: raw };
      if (!raw || typeof raw !== 'object') return null;
      const label = str(raw.label ?? raw.title ?? raw.name ?? raw.text ?? raw.topic);
      let id = str(raw.id ?? raw.key).trim() || (level === 0 ? 'root' : slug(label) || path);
      if (byKey.has(id.toLowerCase())) id = `${id}_${path}`;
      const n: DNode = {
        id, label: label || id, sub: str(raw.sub ?? raw.note ?? raw.description ?? raw.desc), asset: str(raw.asset ?? raw.icon ?? raw.logo),
        shape: 'topic', color: raw.color ? color(raw.color, '') || null : null, group: null, size: sizeOf(raw), cols: [], level, parent: parent?.id,
      };
      extras(n, raw);
      nodes.push(n);
      byKey.set(id.toLowerCase(), n);
      if (n.label && !byKey.has(n.label.toLowerCase())) byKey.set(n.label.toLowerCase(), n);
      arr(raw.children ?? raw.branches ?? raw.items ?? raw.nodes ?? raw.topics ?? raw.sub_topics).forEach((c: any, i: number) => addTopic(c, n, level + 1, `${path}_${i + 1}`));
      return n;
    };
    if (Array.isArray(d.nodes) && d.nodes.some((x: any) => x && typeof x === 'object' && x.parent)) {
      const raws = d.nodes.filter((x: any) => x && typeof x === 'object');
      const kids = (pid: string | null) => raws.filter((x: any) => (str(x.parent).trim() || null) === pid || (pid && str(x.parent).toLowerCase() === pid.toLowerCase()));
      const build = (x: any): any => ({ ...x, parent: undefined, children: kids(str(x.id ?? x.label)).map(build) });
      const roots = kids(null);
      if (roots.length === 1) addTopic(build(roots[0]), null, 0, 'r');
      else addTopic({ label: str(d.root ?? d.title ?? d.center, 'Topic'), children: roots.map(build) }, null, 0, 'r');
    } else {
      const r = d.root ?? d.center ?? d.topic ?? d.title ?? 'Topic';
      const root = typeof r === 'object' ? r : { label: str(r) };
      addTopic({ ...root, children: [...arr(root.children), ...arr(d.branches ?? d.children ?? d.items ?? d.nodes)] }, null, 0, 'r');
    }
    for (const n of nodes) if (n.parent) edges.push({ id: `${n.parent}->${n.id}`, from: n.parent, to: n.id, fromCol: '', toCol: '', label: '', dashed: false, both: false, color: null, card: null });
  } else if (type !== 'code') {
    for (const g of arr(d.groups ?? d.zones ?? d.boundaries ?? d.clusters)) addGroup(g, null);
    for (const n of arr(d.nodes ?? d.components ?? d.services ?? d.items)) addNode(n, null);
  }
  for (const g of groups) if (!g.color) g.color = auto();
  for (const n of nodes) {
    if (n.group && !groups.some((g) => g.id.toLowerCase() === n.group!.toLowerCase())) {
      groups.push({ id: n.group, label: n.group, color: auto(), parent: null });
    }
    if (n.group) n.group = groups.find((g) => g.id.toLowerCase() === n.group!.toLowerCase())!.id;
  }

  const ref = (name: string, create: boolean): DNode | DGroup | null => {
    const k = name.trim().toLowerCase();
    const n = byKey.get(k) ?? byKey.get(slug(k));
    if (n) return n;
    const g = groups.find((g) => g.id.toLowerCase() === k || g.label.toLowerCase() === k);
    if (g) return g;
    if (!create || !name.trim()) return null;
    warnings.push(`"${name}" was not declared; added it`);
    return addNode({ id: name.trim(), label: name.trim() }, null, type === 'erd' ? 'table' : type === 'sequence' ? 'actor' : undefined);
  };

  // edges / relations
  const pushEdge = (from: string, to: string, extra: Partial<DEdge>) => {
    const a = ref(from, true);
    const b = ref(to, true);
    if (!a || !b) return;
    const base = `${a.id}->${b.id}`;
    let id = base;
    for (let k = 2; edges.some((e) => e.id === id); k++) id = `${base}#${k}`;
    edges.push({ id, from: a.id, to: b.id, fromCol: '', toCol: '', label: '', dashed: false, both: false, color: null, card: null, ...extra });
  };
  if (type === 'erd') {
    for (const r of arr(d.relations ?? d.relationships ?? d.edges ?? d.links)) {
      if (typeof r === 'string') {
        const pm = r.match(/^\s*([+~-])\s+(.*)$/);
        const st = pm ? statusOf(pm[1]) : '';
        const p = parseRelation(pm ? pm[2] : r);
        if (!p) { warnings.push(`can't read relation "${r}"`); continue; }
        pushEdge(p.from, p.to, { fromCol: p.fromCol, toCol: p.toCol, label: p.label, card: p.card, dashed: p.dashed, ...(st ? { status: st } : {}) });
      } else if (r && typeof r === 'object') {
        const [a, ac] = str(r.from).split('.');
        const [b, bc] = str(r.to).split('.');
        const cs = str(r.card ?? r.cardinality ?? r.type, '1-*').split(/--|-|:|to/i).map((x) => x.trim());
        const st = statusOf(r.status);
        pushEdge(a, b, { fromCol: str(r.fromCol ?? ac), toCol: str(r.toCol ?? bc), label: str(r.label), card: [card(cs[0] ?? '1'), card(cs[1] ?? '*')], ...(st ? { status: st } : {}) });
      }
    }
    // fk columns that point at a table with no relation drawn yet
    for (const n of nodes) for (const c of n.cols) {
      if (!c.fk || c.fk === 'fk') continue;
      const [t, col] = c.fk.split('.');
      const target = ref(t, false);
      if (!target || edges.some((e) => (e.from === target.id && e.to === n.id) || (e.from === n.id && e.to === target.id))) continue;
      pushEdge(target.id, n.id, { fromCol: col ?? '', toCol: c.name, card: ['one', 'many'] });
    }
  } else if (type !== 'sequence' && type !== 'code' && type !== 'mindmap' && type !== 'timeline' && type !== 'summary') {
    for (const e of arr(d.edges ?? d.links ?? d.connections ?? d.arrows ?? d.flows)) {
      if (typeof e === 'string') {
        // "+ a -> b" added, "- a -> b" removed, "~ a -> b" changed (diff)
        const pm = e.match(/^\s*([+~-])\s+(.*)$/);
        const st = pm ? statusOf(pm[1]) : '';
        const ps = parseEdgeText(pm ? pm[2] : e);
        if (!ps.length) warnings.push(`can't read edge "${e}" (write "a -> b: label")`);
        for (const p of ps) pushEdge(p.from, p.to, { label: p.label, dashed: p.dashed, both: p.both, ...(st ? { status: st } : {}) });
      } else if (e && typeof e === 'object') {
        const style = str(e.style ?? e.line).toLowerCase();
        const st = statusOf(e.status ?? e.diff);
        pushEdge(str(e.from ?? e.source), str(e.to ?? e.target), {
          label: str(e.label ?? e.text),
          dashed: style === 'dashed' || style === 'dotted' || e.async === true || e.dashed === true,
          both: e.both === true || e.bidirectional === true,
          color: e.color ? color(e.color, '') || null : null,
          ...(st ? { status: st } : {}),
        });
      }
    }
  }

  // sequence messages
  const messages: DMsg[] = [];
  const blocks: DBlock[] = [];
  if (type === 'sequence') {
    for (const m of arr(d.messages ?? d.calls ?? d.steps_messages ?? d.edges)) {
      let from = '', to = '', label = '', dashed = false, say = '', note = '';
      if (typeof m === 'string') {
        const p = parseEdgeText(m)[0];
        if (!p) { warnings.push(`can't read message "${m}"`); continue; }
        ({ from, to, label, dashed } = p);
      } else if (m && typeof m === 'object') {
        from = str(m.from); to = str(m.to); label = str(m.label ?? m.text ?? m.call);
        const st = str(m.style ?? m.type).toLowerCase();
        dashed = st === 'reply' || st === 'return' || st === 'response' || st === 'async' || st === 'dashed' || m.reply === true;
        say = str(m.say ?? m.explain ?? m.narration);
        note = str(m.note);
      }
      const a = ref(from, true), b = ref(to, true);
      if (!a || !b) continue;
      messages.push({ from: a.id, to: b.id, label, dashed, say, note, activate: false });
    }
    for (const b of arr(d.blocks ?? d.fragments ?? d.groups)) {
      if (!b || typeof b !== 'object') continue;
      const from = Math.max(1, Math.round(+b.from || +b.start || 1));
      const to = Math.max(from, Math.round(+b.to || +b.end || from));
      blocks.push({ kind: str(b.kind ?? b.type, 'group').toLowerCase(), label: str(b.label ?? b.title ?? b.condition), from: from - 1, to: Math.min(messages.length - 1, to - 1) });
    }
  }

  const code = { text: str(d.code ?? d.source).replace(/\t/g, '  ').replace(/\s+$/, ''), lang: str(d.lang ?? d.language, ''), file: str(d.file ?? d.filename ?? d.path) };

  const steps = arr(sceneSteps ?? d.steps).map(step);

  // checks
  for (const s of steps) {
    for (const id of [...s.show, ...s.focus, ...s.notes.map((n) => n.on).filter(Boolean)]) {
      if (!resolveRef(id, nodes, groups, edges)) warnings.push(`step refers to "${id}" which is not in the diagram`);
    }
    for (const f of s.flow) if (!flowEdges(f, nodes, groups, edges).length) warnings.push(`flow "${f}" does not follow an edge`);
  }
  if (type !== 'code' && type !== 'sequence' && nodes.length === 0) warnings.push(type === 'summary' ? 'summary has no items' : type === 'timeline' ? 'timeline has no events' : 'diagram has no nodes');
  if (type === 'code' && !code.text) warnings.push('code diagram has no code');
  if (nodes.length > (type === 'mindmap' ? 32 : 18)) warnings.push(`${nodes.length} nodes is a lot for one frame; split into two scenes`);

  const directionSet = /^(down|td|tb|vertical|top|right|lr|horizontal|left)/i.test(str(d.direction ?? d.dir ?? d.layout));
  const columns = Math.max(0, Math.min(4, Math.round(Number(d.columns ?? d.cols) || 0)));
  if (!diff && (nodes.some((n) => n.status) || edges.some((e) => e.status))) diff = true;
  const thai = /[\u0E00-\u0E7F]/.test(JSON.stringify([nodes.map((n) => n.label + n.sub), steps.map((s) => s.say)]));
  return { type, direction, directionSet, nodes, groups, edges, messages, blocks, code, columns, steps, warnings, anim: animOf(d.animate ?? d.animation ?? d.motion), edit: editsOf(d.edit ?? d.edits ?? d.manual), diff, thai };
}

/** { before, after } → one diagram: everything from both, marked added / removed / changed. */
export function mergeDiff(d: any): any {
  const b = d.before && typeof d.before === 'object' ? d.before : {};
  const a = d.after && typeof d.after === 'object' ? d.after : d;
  const type = str(a.type ?? b.type ?? d.base ?? d.of, 'architecture');
  const key = (x: any) => (typeof x === 'string' ? x : str(x?.id ?? x?.name ?? x?.label ?? x?.title)).trim().toLowerCase();
  const obj = (x: any) => (typeof x === 'string' ? { id: x, label: x } : { ...x });
  const listOf = (x: any) => arr(x?.nodes ?? x?.components ?? x?.services ?? x?.tables ?? x?.entities);
  const bn = new Map(listOf(b).map((x: any) => [key(x), x]));
  const an = new Map(listOf(a).map((x: any) => [key(x), x]));
  const nodes: any[] = [];
  for (const [k, x] of an) {
    const o = obj(x);
    const old = bn.get(k);
    if (!old) o.status = o.status ?? 'added';
    else {
      const ol = obj(old);
      const txt = (y: any) => [y.label ?? y.title ?? y.name ?? y.id, y.sub ?? y.description ?? '', y.asset ?? y.icon ?? '', JSON.stringify(y.columns ?? y.fields ?? '')].join('|');
      if (txt(ol) !== txt(o)) { o.status = o.status ?? 'changed'; o.was = o.was ?? str(ol.label ?? ol.title ?? ol.name ?? ol.id); }
    }
    nodes.push(o);
  }
  for (const [k, x] of bn) if (!an.has(k)) nodes.push({ ...obj(x), status: 'removed' });
  const ek = (e: any) => {
    if (typeof e === 'string') { const p = parseEdgeText(e.replace(/^\s*[+~-]\s+/, ''))[0]; return p ? `${p.from}->${p.to}`.toLowerCase() : e; }
    return `${str(e?.from ?? e?.source)}->${str(e?.to ?? e?.target)}`.toLowerCase();
  };
  const edgesOf = (x: any) => arr(x?.edges ?? x?.links ?? x?.connections ?? x?.relations ?? x?.relationships);
  const be = new Map(edgesOf(b).map((e: any) => [ek(e), e]));
  const ae = new Map(edgesOf(a).map((e: any) => [ek(e), e]));
  const mark = (e: any, st: string) => (typeof e === 'string' ? `${st === 'added' ? '+' : '-'} ${e.replace(/^\s*[+~-]\s+/, '')}` : { ...e, status: e.status ?? st });
  const edges: any[] = [];
  for (const [k, e] of ae) edges.push(be.has(k) ? e : mark(e, 'added'));
  for (const [k, e] of be) if (!ae.has(k)) edges.push(mark(e, 'removed'));
  const groups = [...arr(a.groups)];
  for (const g of arr(b.groups)) if (!groups.some((x: any) => key(x) === key(g))) groups.push(g);
  const out: any = { ...a, type, nodes, groups };
  if (type === 'erd' || a.tables || b.tables) { out.tables = nodes; delete out.nodes; out.relations = edges; delete out.edges; } else out.edges = edges;
  for (const k of ['direction', 'animate', 'edit', 'columns']) if (d[k] != null) out[k] = d[k];
  return out;
}

/** A node, group or edge id ("a->b" works for edges too). */
export function resolveRef(ref: string, nodes: DNode[], groups: DGroup[], edges: DEdge[]): { kind: 'node' | 'group' | 'edge'; id: string } | null {
  const k = ref.trim().toLowerCase();
  if (!k) return null;
  const n = nodes.find((x) => x.id.toLowerCase() === k) ?? nodes.find((x) => x.label.toLowerCase() === k);
  if (n) return { kind: 'node', id: n.id };
  const g = groups.find((x) => x.id.toLowerCase() === k) ?? groups.find((x) => x.label.toLowerCase() === k);
  if (g) return { kind: 'group', id: g.id };
  const e = edges.find((x) => x.id.toLowerCase() === k) ?? (flowEdges(ref, nodes, groups, edges)[0] ? { id: flowEdges(ref, nodes, groups, edges)[0].id } : null);
  if (e) return { kind: 'edge', id: e.id };
  return null;
}

/** "a -> b -> c" or "a>b>c" or an edge id → the edges along it, each with the direction to travel. */
export function flowEdges(path: string, nodes: DNode[], groups: DGroup[], edges: DEdge[]): { id: string; reverse: boolean }[] {
  const direct = edges.find((e) => e.id.toLowerCase() === path.trim().toLowerCase());
  if (direct) return [{ id: direct.id, reverse: false }];
  const hops = path.split(/\s*(?:<->|-->|->|=>|>|→|,)\s*/).map((s) => s.trim()).filter(Boolean);
  const idOf = (s: string) => {
    const r = resolveRef(s, nodes, groups, []);
    return r ? r.id : null;
  };
  const out: { id: string; reverse: boolean }[] = [];
  for (let i = 0; i + 1 < hops.length; i++) {
    const a = idOf(hops[i]), b = idOf(hops[i + 1]);
    if (!a || !b) continue;
    const f = edges.find((e) => e.from === a && e.to === b);
    if (f) { out.push({ id: f.id, reverse: false }); continue; }
    const r = edges.find((e) => e.from === b && e.to === a);
    if (r) out.push({ id: r.id, reverse: true });
  }
  return out;
}
