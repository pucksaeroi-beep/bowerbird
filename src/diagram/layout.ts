// Sizes every box from its text, then places them: ELK (layered, orthogonal edges, nested groups) for
// architecture / flow / erd, and fixed rules for sequence and code. Output is plain JSON in diagram units.
import ELK from 'elkjs/lib/elk.bundled.js';
import { measure, wrap } from './text';
import { assetFor } from './assets';
import type { DModel, DNode } from './model';

export type Pt = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };
export type LNode = Box & {
  lines: string[];
  subLines: string[];
  icon: boolean;
  fs?: number; // drawn at this scale (font): the box is fs × its plain size
  dateLines?: string[]; // timeline
  dot?: Pt; // timeline: the marker on the track
  side?: number; // timeline: -1 above/left of the track, 1 below/right
  branch?: number; // mindmap: which branch (colour)
};
export type LEdge = { points: Pt[]; label: (Box & { lines: string[] }) | null; curve?: boolean };
export type LSeq = {
  cols: Record<string, { cx: number; w: number; h: number; lines: string[] }>;
  headerH: number;
  rows: { y: number; h: number; self: boolean; labelLines: string[]; noteLines: string[] }[];
  blocks: Box[];
  bottom: number;
};
export type LCode = { code: Box; note: Box; vars: Box | null; lineH: number; size: number; visible: number; lines: string[] };
export type DLayout = {
  w: number;
  h: number;
  nodes: Record<string, LNode>;
  groups: Record<string, Box>;
  edges: Record<string, LEdge>;
  seq?: LSeq;
  code?: LCode;
  ox?: number; // top-left of the content (moved boxes can go left of / above 0)
  oy?: number;
  track?: { from: Pt; to: Pt }; // timeline line
};

export const F = { label: 26, sub: 19, edge: 19, col: 21, title: 24, code: 23, note: 22 };
const TABLE_HEAD = 56, ROW = 40;
const ICON_TILE = 76;

/**
 * Label and sub lines for a box `base` wide. Long text makes the box wider (up to 1.7x, or what `size` asks)
 * before anything is cut, so a sentence in `sub` is read in full instead of ending in "…".
 */
function fitText(n: DNode, base: number, force?: number): { lines: string[]; subLines: string[] } {
  if (force != null) {
    const w = Math.max(60, force);
    return { lines: wrap(n.label, w, F.label, 600, 5), subLines: n.sub ? wrap(n.sub, w, F.sub, 400, 12) : [] };
  }
  const big = n.size > 1.05;
  const labelMax = big ? 4 : 3, subMax = big ? 8 : 4;
  const widths = big ? [base * n.size] : n.size < 1 ? [base * n.size] : [base, base * 1.35, base * 1.7];
  let w = widths[widths.length - 1];
  for (const x of widths) {
    if (wrap(n.label, x, F.label, 600, 99).length <= (big ? 3 : 2) && (!n.sub || wrap(n.sub, x, F.sub, 400, 99).length <= (big ? subMax : 2))) { w = x; break; }
  }
  return { lines: wrap(n.label, w, F.label, 600, labelMax), subLines: n.sub ? wrap(n.sub, w, F.sub, 400, subMax) : [] };
}

/** The box for a node at its font scale; `forceW` (diagram units) when the box was resized in the app. */
export function sizeNode(n: DNode, forceW?: number): LNode {
  const k = n.font ?? 1;
  if (k === 1) return sizePlain(n, forceW);
  const b = sizePlain({ ...n, font: 1 }, forceW != null ? forceW / k : undefined);
  return { ...b, w: b.w * k, h: b.h * k, fs: k };
}

function sizePlain(n: DNode, forceW?: number): LNode {
  if (forceW != null) n = { ...n, size: 1 };
  const hasIcon = !!assetFor(n.asset);
  const base = { x: 0, y: 0, w: 0, h: 0, lines: [] as string[], subLines: [] as string[], icon: hasIcon };
  const L = (maxW: number) => wrap(n.label, maxW, F.label, 600, 3);
  const widest = (ls: string[], size: number, wt: number) => Math.max(0, ...ls.map((l) => measure(l, size, wt)));
  switch (n.shape) {
    case 'table': {
      const lines = [n.label];
      const colW = Math.max(0, ...n.cols.map((c) => measure(c.name, F.col, 500) + measure(c.type, F.col - 2, 400) + 96));
      const w = forceW ?? Math.max(250, measure(n.label, F.title, 700) + 80, colW);
      return { ...base, lines, w, h: TABLE_HEAD + Math.max(1, n.cols.length) * ROW + 10 };
    }
    case 'start':
    case 'end': {
      const lines = L(forceW != null ? forceW - 72 : 280);
      return { ...base, lines, w: forceW ?? Math.max(150, widest(lines, F.label, 600) + 72), h: 38 + lines.length * 33 };
    }
    case 'decision': {
      const lines = L(forceW != null ? (forceW - 90) / 1.55 : 230);
      const tw = widest(lines, F.label, 600);
      return { ...base, lines, w: forceW ?? Math.max(210, tw * 1.55 + 90), h: Math.max(124, lines.length * 33 * 1.7 + 66) };
    }
    case 'io': {
      const { lines, subLines } = fitText(n, 280, forceW != null ? forceW - 110 : undefined);
      return { ...base, lines, subLines, w: forceW ?? Math.max(190, Math.max(widest(lines, F.label, 600), widest(subLines, F.sub, 400)) + 110), h: 46 + lines.length * 33 + subLines.length * 25 };
    }
    case 'db': {
      const { lines, subLines } = fitText(n, 260, forceW != null ? forceW - 70 : undefined);
      return { ...base, lines, subLines, w: forceW ?? Math.max(170, Math.max(widest(lines, F.label, 600), widest(subLines, F.sub, 400)) + 70), h: 76 + lines.length * 33 + subLines.length * 25 };
    }
    case 'note': {
      const lines = wrap(n.label, forceW != null ? forceW - 46 : 300, F.note, 500, 8);
      return { ...base, lines, w: forceW ?? Math.max(160, widest(lines, F.note, 500) + 46), h: 34 + lines.length * 30 };
    }
    case 'actor': {
      const lines = L(forceW != null ? forceW - 50 : 220);
      return { ...base, lines, w: forceW ?? Math.max(150, widest(lines, F.label, 600) + 50), h: (hasIcon ? 64 : 0) + 34 + lines.length * 33 };
    }
    case 'text':
      return sizeText(n, forceW ?? 600);
    case 'event':
      return sizeEvent(n, forceW ?? EVENT_W);
    case 'topic':
      return sizeTopic(n, forceW);
    default: {
      // card (architecture) / box (flow) / sub
      const vertical = hasIcon && n.shape !== 'box' && n.shape !== 'sub';
      const extra = n.shape === 'sub' ? 36 : 0;
      const iconW = hasIcon && !vertical ? 52 : 0;
      const pad = vertical ? 48 : 60 + extra + iconW;
      const { lines, subLines } = fitText(n, hasIcon ? 250 : 290, forceW != null ? forceW - pad : undefined);
      const tw = Math.max(widest(lines, F.label, 600), widest(subLines, F.sub, 400));
      if (vertical) {
        return { ...base, lines, subLines, w: forceW ?? Math.max(180, tw + 48), h: 22 + ICON_TILE + 14 + lines.length * 33 + (subLines.length ? 6 + subLines.length * 25 : 0) + 22 };
      }
      return { ...base, lines, subLines, icon: hasIcon && (n.shape === 'box' || n.shape === 'sub'), w: forceW ?? Math.max(170, tw + pad), h: Math.max(84, 36 + lines.length * 33 + (subLines.length ? 4 + subLines.length * 25 : 0)) };
    }
  }
}

/** `aspect`: width / height of the space the diagram gets on screen. */
export async function layoutDiagram(d: DModel, aspect = 2.4): Promise<DLayout> {
  return applyEdits(d, await layoutBase(d, aspect));
}

/** The layout before anything was moved by hand (the app's editor starts from this). */
export async function layoutBase(d: DModel, aspect = 2.4): Promise<DLayout> {
  if (d.type === 'sequence') return layoutSequence(d);
  if (d.type === 'code') return layoutCode(d);
  if (d.type === 'summary') return layoutSummary(d, aspect);
  if (d.type === 'timeline') return layoutTimeline(d, aspect);
  if (d.type === 'mindmap') return layoutMindmap(d, aspect);
  // try a few shapes and keep the one that shows biggest in the frame
  const dirs: ('RIGHT' | 'DOWN')[] = d.directionSet ? [d.direction] : d.type === 'flow' ? ['DOWN', 'RIGHT'] : ['RIGHT', 'DOWN'];
  const tries: { dir: 'RIGHT' | 'DOWN'; wrap: boolean }[] = dirs.map((dir) => ({ dir, wrap: false }));
  // wrapping a long chain into rows only works well without groups and loops
  if (d.nodes.length >= 5 && !d.groups.length && !hasCycle(d)) tries.push({ dir: dirs[0], wrap: true });
  let best: DLayout | null = null;
  let bestScore = -1;
  for (const t of tries) {
    let l: DLayout;
    try {
      l = await layoutGraph({ ...d, direction: t.dir }, t.wrap ? aspect : 0);
    } catch {
      continue;
    }
    // how big it shows (capped: past 1.35x nothing grows), small penalty for the less natural options
    const scale = Math.min(1.35, (760 * aspect) / (l.w + 48), 760 / (l.h + 48)); // a 760-unit-high box
    const score = scale * (t.dir === dirs[0] ? 1 : 0.9) * (t.wrap ? 0.88 : 1);
    if (score > bestScore) { best = l; bestScore = score; }
  }
  return best ?? layoutGraph(d, 0);
}

// ── summary: a page of readable text cards ─────────────────────
export const T = { title: 42, body: 34, lhT: 52, lhB: 49, pad: 38, icon: 62, gap: 34, dot: 38 };

function sizeText(n: DNode, w: number): LNode {
  const k = n.font ?? 1;
  if (k !== 1) {
    const b = sizeText({ ...n, font: 1 }, w / k);
    return { ...b, w, h: b.h * k, fs: k };
  }
  const hasIcon = !!assetFor(n.asset);
  const inner = w - T.pad * 2;
  const lines = n.label ? wrap(n.label, inner - (hasIcon ? T.icon + 16 : 0), T.title, 700, 3) : [];
  // a point without a title gets a coloured dot in front of its text
  const subLines = n.sub ? wrap(n.sub, inner - (n.label ? 0 : T.dot), T.body, 400, 16) : [];
  const head = lines.length ? Math.max(hasIcon ? T.icon : 0, lines.length * T.lhT) : 0;
  const h = T.pad + head + (head && subLines.length ? 14 : 0) + subLines.length * T.lhB + T.pad - 6;
  return { x: 0, y: 0, w, h: Math.max(hasIcon && !lines.length ? T.icon + T.pad * 2 : 0, h), lines, subLines, icon: hasIcon };
}

/** Cards in a grid: tries 1–4 columns and a few widths, keeps the one whose text shows biggest. */
export function layoutSummary(d: DModel, aspect = 2.4): DLayout {
  const ns = d.nodes;
  let best: DLayout | null = null, bestScore = -1;
  const colsTry = d.columns ? [d.columns] : [1, 2, 3, 4].filter((c) => c <= Math.max(1, ns.length));
  for (const c of colsTry) {
    for (const total of [1300, 1650, 2000, 2400, 2900]) {
      const cw = (total - T.gap * (c - 1)) / c;
      if (cw < 440) continue;
      const nodes: Record<string, LNode> = {};
      let y = 0;
      for (let r = 0; r * c < ns.length; r++) {
        const row = ns.slice(r * c, r * c + c);
        const sized = row.map((n) => sizeText(n, cw));
        const rh = Math.max(...sized.map((b) => b.h));
        // a short last row is centred
        const x0 = ((c - row.length) * (cw + T.gap)) / 2;
        row.forEach((n, i) => (nodes[n.id] = { ...sized[i], x: x0 + i * (cw + T.gap), y, h: rh }));
        y += rh + T.gap;
      }
      const h = Math.max(1, y - T.gap);
      const scale = Math.min(1.35, (760 * aspect) / (total + 48), 760 / (h + 48));
      // text that reads bigger wins; fewer columns read more easily, so they get a small bonus
      const score = scale * (1 - (c - 1) * 0.04);
      if (score > bestScore) { bestScore = score; best = { w: total, h, nodes, groups: {}, edges: {} }; }
    }
  }
  return best ?? { w: 400, h: 300, nodes: {}, groups: {}, edges: {} };
}

let elk: any = null;

async function layoutGraph(d: DModel, wrapAspect: number): Promise<DLayout> {
  elk ??= new (ELK as any)();
  const sizes: Record<string, LNode> = {};
  for (const n of d.nodes) sizes[n.id] = sizeNode(n);
  const erd = d.type === 'erd';

  const portId = (node: string, col: string, side: 'E' | 'W') => `p:${node}::${col}::${side}`;
  const elkNode = (n: DNode): any => {
    const s = sizes[n.id];
    const out: any = { id: `n:${n.id}`, width: s.w, height: s.h };
    if (erd) {
      const ports: any[] = [];
      const add = (col: string, y: number) => {
        ports.push({ id: portId(n.id, col, 'W'), x: 0, y, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'WEST' } });
        ports.push({ id: portId(n.id, col, 'E'), x: s.w, y, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'EAST' } });
      };
      add('', TABLE_HEAD / 2);
      n.cols.forEach((c, i) => add(c.name.toLowerCase(), TABLE_HEAD + i * ROW + ROW / 2));
      out.ports = ports;
      out.layoutOptions = { 'elk.portConstraints': 'FIXED_POS' };
    }
    return out;
  };
  const groupNode = (gid: string): any => ({
    id: `g:${gid}`,
    layoutOptions: { 'elk.padding': '[top=62,left=28,bottom=28,right=28]' },
    children: [
      ...d.groups.filter((g) => g.parent === gid).map((g) => groupNode(g.id)),
      ...d.nodes.filter((n) => n.group === gid).map(elkNode),
    ],
  });
  const children = [
    ...d.groups.filter((g) => !g.parent || !d.groups.some((x) => x.id === g.parent)).map((g) => groupNode(g.id)),
    ...d.nodes.filter((n) => !n.group).map(elkNode),
  ];
  const isGroup = (id: string) => d.groups.some((g) => g.id === id);
  const edges = d.edges.map((e, i) => {
    const lw = e.label ? wrap(e.label, 220, F.edge, 500, 2) : [];
    const src = erd ? portId(e.from, colKey(d, e.from, e.fromCol), 'E') : `${isGroup(e.from) ? 'g' : 'n'}:${e.from}`;
    const dst = erd ? portId(e.to, colKey(d, e.to, e.toCol), 'W') : `${isGroup(e.to) ? 'g' : 'n'}:${e.to}`;
    return {
      id: `e${i}`,
      sources: [src],
      targets: [dst],
      labels: lw.length ? [{ text: e.label, width: Math.max(...lw.map((l) => measure(l, F.edge, 500))) + 26, height: lw.length * 26 + 10 }] : [],
    };
  });
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': d.direction,
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.layered.spacing.nodeNodeBetweenLayers': erd ? '120' : '96',
      'elk.spacing.nodeNode': erd ? '60' : '56',
      'elk.layered.spacing.edgeNodeBetweenLayers': '30',
      'elk.spacing.edgeNode': '26',
      'elk.spacing.edgeEdge': '16',
      'elk.spacing.edgeLabel': '6',
      'elk.spacing.componentComponent': '80',
      'elk.edgeLabels.placement': 'CENTER',
      'elk.layered.edgeLabels.sideSelection': 'SMART_UP',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.crossingMinimization.forceNodeModelOrder': 'false',
      'elk.json.shapeCoords': 'ROOT',
      'elk.json.edgeCoords': 'ROOT',
      'elk.padding': '[top=12,left=12,bottom=12,right=12]',
      ...(wrapAspect > 0 ? { 'elk.layered.wrapping.strategy': 'MULTI_EDGE', 'elk.aspectRatio': String(wrapAspect), 'elk.layered.wrapping.additionalEdgeSpacing': '30' } : {}),
    },
    children,
    edges,
  };
  const res = await elk.layout(graph);

  const nodes: Record<string, LNode> = {};
  const groups: Record<string, Box> = {};
  const walk = (k: any) => {
    for (const c of k.children ?? []) {
      const [kind, ...rest] = String(c.id).split(':');
      const id = rest.join(':');
      if (kind === 'n') nodes[id] = { ...sizes[id], x: c.x, y: c.y, w: c.width, h: c.height };
      else if (kind === 'g') groups[id] = { x: c.x, y: c.y, w: c.width, h: c.height };
      walk(c);
    }
  };
  walk(res);
  const out: Record<string, LEdge> = {};
  const collect = (k: any) => {
    for (const e of k.edges ?? []) {
      const idx = +String(e.id).slice(1);
      const de = d.edges[idx];
      const sec = e.sections?.[0];
      if (!de || !sec) continue;
      const points = [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint].map((p: any) => ({ x: p.x, y: p.y }));
      const lb = e.labels?.[0];
      out[de.id] = {
        points,
        label: lb ? { x: lb.x, y: lb.y, w: lb.width, h: lb.height, lines: wrap(de.label, 220, F.edge, 500, 2) } : null,
      };
    }
    for (const c of k.children ?? []) collect(c);
  };
  collect(res);
  // the label sits on the line's middle segment when ELK did not place it
  for (const [id, e] of Object.entries(out)) {
    if (e.label && !(isFinite(e.label.x) && isFinite(e.label.y))) {
      const m = midpoint(e.points);
      e.label.x = m.x - e.label.w / 2;
      e.label.y = m.y - e.label.h / 2;
    }
    void id;
  }
  return { w: res.width, h: res.height, nodes, groups, edges: out };
}

function hasCycle(d: DModel): boolean {
  const out = new Map<string, string[]>();
  for (const e of d.edges) out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  const state = new Map<string, number>();
  const visit = (n: string): boolean => {
    if (state.get(n) === 1) return true;
    if (state.get(n) === 2) return false;
    state.set(n, 1);
    for (const m of out.get(n) ?? []) if (visit(m)) return true;
    state.set(n, 2);
    return false;
  };
  return d.nodes.some((n) => visit(n.id));
}

function colKey(d: DModel, table: string, col: string): string {
  if (!col) return '';
  const n = d.nodes.find((x) => x.id === table);
  return n?.cols.some((c) => c.name.toLowerCase() === col.toLowerCase()) ? col.toLowerCase() : '';
}

export function polyLength(pts: Pt[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

export function pointAt(pts: Pt[], t: number): Pt {
  const L = polyLength(pts);
  let want = Math.max(0, Math.min(1, t)) * L;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (want <= seg || i === pts.length - 1) {
      const k = seg ? Math.min(1, want / seg) : 0;
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k };
    }
    want -= seg;
  }
  return pts[pts.length - 1] ?? { x: 0, y: 0 };
}

function midpoint(pts: Pt[]): Pt {
  return pointAt(pts, 0.5);
}

export function layoutSequence(d: DModel): DLayout {
  const cols: LSeq['cols'] = {};
  const sizes = d.nodes.map((n) => ({ n, s: sizeNode(n) }));
  const headerH = Math.max(80, ...sizes.map((x) => x.s.h));
  const idx = new Map(d.nodes.map((n, i) => [n.id, i]));
  // gaps between neighbouring columns: wide enough for the headers and every label that spans them
  const gaps = d.nodes.slice(1).map((_, i) => (sizes[i].s.w + sizes[i + 1].s.w) / 2 + 60);
  const msgLabel = d.messages.map((m) => (m.label ? wrap(m.label, 420, F.edge, 500, 2) : []));
  d.messages.forEach((m, k) => {
    const a = idx.get(m.from)!, b = idx.get(m.to)!;
    if (a === b) return;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const need = Math.max(0, ...msgLabel[k].map((l) => measure(l, F.edge, 500))) + 70;
    const have = gaps.slice(lo, hi).reduce((s, g) => s + g, 0);
    if (have < need) for (let i = lo; i < hi; i++) gaps[i] += (need - have) / (hi - lo);
  });
  let x = sizes[0] ? sizes[0].s.w / 2 + 20 : 0;
  sizes.forEach(({ n, s }, i) => {
    if (i > 0) x += gaps[i - 1];
    cols[n.id] = { cx: x, w: s.w, h: s.h, lines: s.lines };
  });
  let y = headerH + 56;
  const rows: LSeq['rows'] = d.messages.map((m, k) => {
    const self = m.from === m.to;
    const noteLines = m.note ? wrap(m.note, 300, F.note, 500, 3) : [];
    const h = (self ? 104 : 78) + Math.max(0, msgLabel[k].length - 1) * 24;
    const r = { y, h, self, labelLines: msgLabel[k], noteLines };
    y += h;
    return r;
  });
  const bottom = y + 30;
  const selfRight = Math.max(0, ...d.messages.map((m, k) => (m.from === m.to ? cols[m.from].cx + 80 + Math.max(0, ...msgLabel[k].map((l) => measure(l, F.edge, 600))) + 20 : 0)));
  const right = Math.max(selfRight, ...Object.values(cols).map((c) => c.cx + c.w / 2), 0) + 20;
  const blocks: Box[] = d.blocks.map((b) => {
    const ms = d.messages.slice(b.from, b.to + 1);
    const xs = ms.flatMap((m) => [cols[m.from]?.cx ?? 0, cols[m.to]?.cx ?? 0]);
    const selfR = ms.map((m, j) => (m.from === m.to ? cols[m.from].cx + 80 + Math.max(0, ...msgLabel[b.from + j].map((l) => measure(l, F.edge, 600))) + 30 : 0));
    const x0 = Math.min(...xs) - 120, x1 = Math.max(Math.max(...xs) + 120, ...selfR);
    const r0 = rows[b.from], r1 = rows[b.to];
    return r0 && r1 ? { x: Math.max(4, x0), y: r0.y - 14, w: Math.min(right + 30, x1) - Math.max(4, x0), h: r1.y + r1.h - r0.y + 10 } : { x: 0, y: 0, w: 0, h: 0 };
  });
  // a note to the right of the last column needs room
  const noteRight = Math.max(0, ...d.messages.map((m, k) => (m.note ? Math.max(cols[m.from].cx, cols[m.to].cx) + 40 + Math.max(...rows[k].noteLines.map((l) => measure(l, F.note, 500))) + 40 : 0)));
  return {
    w: Math.max(right, noteRight, ...blocks.map((b) => b.x + b.w)) + 20,
    h: bottom + 20,
    nodes: {},
    groups: {},
    edges: {},
    seq: { cols, headerH, rows, blocks, bottom },
  };
}

export function layoutCode(d: DModel): DLayout {
  const lines = d.code.text.split('\n');
  const size = F.code;
  const lineH = 38;
  const visible = Math.min(lines.length, 18);
  const longest = Math.max(20, ...lines.map((l) => l.length));
  const codeW = Math.min(1180, Math.max(620, longest * size * 0.6 + 120));
  const codeH = 70 + visible * lineH + 30;
  const keys = new Set<string>();
  for (const s of d.steps) for (const k of Object.keys(s.vars ?? {})) keys.add(k);
  const hasVars = keys.size > 0;
  const noteW = 620;
  const varsH = hasVars ? 76 + Math.min(keys.size, 8) * 44 : 0;
  const noteH = hasVars ? Math.max(230, codeH - varsH - 30) : codeH;
  const vars: Box | null = hasVars ? { x: codeW + 50, y: noteH + 30, w: noteW, h: Math.max(varsH, codeH - noteH - 30) } : null;
  return {
    w: codeW + 50 + noteW,
    h: codeH,
    nodes: {},
    groups: {},
    edges: {},
    code: { code: { x: 0, y: 0, w: codeW, h: codeH }, note: { x: codeW + 50, y: 0, w: noteW, h: noteH }, vars, lineH, size, visible, lines },
  };
}


// ── timeline / roadmap ────────────────────────────────────────
const EVENT_W = 400;
export const TL = { title: 30, body: 24, date: 24, lhT: 38, lhB: 33, pad: 26, icon: 46, gap: 70, dot: 15 };

function sizeEvent(n: DNode, w: number): LNode {
  const k = n.font ?? 1;
  if (k !== 1) {
    const b = sizeEvent({ ...n, font: 1 }, w / k);
    return { ...b, w, h: b.h * k, fs: k };
  }
  const hasIcon = !!assetFor(n.asset);
  const inner = w - TL.pad * 2;
  const lines = n.label ? wrap(n.label, inner - (hasIcon ? TL.icon + 14 : 0), TL.title, 700, 3) : [];
  const subLines = n.sub ? wrap(n.sub, inner, TL.body, 400, 8) : [];
  const head = lines.length ? Math.max(hasIcon ? TL.icon : 0, lines.length * TL.lhT) : hasIcon ? TL.icon : 0;
  const h = TL.pad + 6 + head + (head && subLines.length ? 10 : 0) + subLines.length * TL.lhB + TL.pad - 4;
  return { x: 0, y: 0, w, h: Math.max(80, h), lines, subLines, icon: hasIcon, dateLines: n.date ? wrap(n.date, 260, TL.date, 700, 2) : [] };
}

/** Events along a line: across (cards above and below, alternating) or down (dates left, cards right). */
export function layoutTimeline(d: DModel, aspect = 2.4): DLayout {
  const ns = d.nodes;
  const across = d.directionSet ? d.direction === 'RIGHT' : aspect >= 1.3 && ns.length <= 8;
  const nodes: Record<string, LNode> = {};
  if (!ns.length) return { w: 400, h: 300, nodes, groups: {}, edges: {} };
  if (across) {
    const cw = EVENT_W * Math.max(...ns.map((n) => n.size));
    const step = ns.length > 1 ? Math.max(cw * 0.6, 260) : cw;
    const sized = ns.map((n) => sizeEvent(n, cw * (n.size > 1.05 ? 1 : 1)));
    const up = sized.filter((_, i) => i % 2 === 0);
    const down = sized.filter((_, i) => i % 2 === 1);
    const upH = Math.max(0, ...up.map((b) => b.h));
    const dateH = 2 * 34;
    const lineY = upH + TL.gap;
    ns.forEach((n, i) => {
      const b = sized[i];
      const x = i * step;
      const side = i % 2 === 0 ? -1 : 1;
      const y = side < 0 ? lineY - TL.gap - b.h : lineY + TL.gap;
      nodes[n.id] = { ...b, x, y, side, dot: { x: x + cw / 2, y: lineY } };
    });
    const downH = Math.max(0, ...down.map((b) => b.h));
    const w = (ns.length - 1) * step + cw;
    const h = lineY + Math.max(TL.gap + downH, dateH);
    return { w, h, nodes, groups: {}, edges: {}, track: { from: { x: -30, y: lineY }, to: { x: w + 30, y: lineY } } };
  }
  // down: a vertical line, dates on its left, cards on its right
  const dateW = Math.max(120, ...ns.map((n) => Math.max(0, ...(n.date ? wrap(n.date, 260, TL.date, 700, 2) : ['']).map((l) => measure(l, TL.date, 700))))) + 30;
  const lineX = dateW + 30;
  const cw = Math.min(1100, Math.max(620, 760 * Math.max(...ns.map((n) => n.size))));
  let y = 0;
  ns.forEach((n) => {
    const b = sizeEvent(n, cw);
    nodes[n.id] = { ...b, x: lineX + 50, y, side: 1, dot: { x: lineX, y: y + Math.min(b.h / 2, 46) } };
    y += b.h + 34;
  });
  const h = y - 34;
  return { w: lineX + 50 + cw, h, nodes, groups: {}, edges: {}, track: { from: { x: lineX, y: -24 }, to: { x: lineX, y: h + 24 } } };
}

// ── mindmap ───────────────────────────────────────────────────
export const MM = { root: 40, l1: 30, l2: 24, lh: 1.32, padX: 30, padY: 18, gapX: 90, gapY: 22 };

function sizeTopic(n: DNode, forceW?: number): LNode {
  const k = n.font ?? 1;
  if (k !== 1) {
    const b = sizeTopic({ ...n, font: 1 }, forceW != null ? forceW / k : undefined);
    return { ...b, w: b.w * k, h: b.h * k, fs: k };
  }
  const lv = n.level ?? 2;
  const size = lv === 0 ? MM.root : lv === 1 ? MM.l1 : MM.l2;
  const hasIcon = !!assetFor(n.asset);
  const iconW = hasIcon ? size * 1.25 + 10 : 0;
  const maxW = forceW != null ? forceW - MM.padX * 2 - iconW : (lv === 0 ? 420 : lv === 1 ? 340 : 320) * n.size;
  const lines = wrap(n.label, maxW, size, lv <= 1 ? 700 : 500, lv === 0 ? 3 : 3);
  const subLines = n.sub ? wrap(n.sub, Math.max(maxW, 220), size * 0.72, 400, 4) : [];
  const tw = Math.max(...lines.map((l) => measure(l, size, lv <= 1 ? 700 : 500)), ...subLines.map((l) => measure(l, size * 0.72, 400)), 40);
  const w = forceW ?? tw + MM.padX * 2 + iconW;
  const h = Math.max(hasIcon ? size * 1.25 + MM.padY * 2 : 0, lines.length * size * MM.lh + subLines.length * size * 0.72 * MM.lh + MM.padY * 2 + (lv === 0 ? 14 : 0));
  return { x: 0, y: 0, w, h, lines, subLines, icon: hasIcon };
}

/** Root in the middle, branches split to the right and left, each a tidy tree; curved links. */
export function layoutMindmap(d: DModel, aspect = 2.4): DLayout {
  const nodes: Record<string, LNode> = {};
  const edges: Record<string, LEdge> = {};
  const root = d.nodes.find((n) => (n.level ?? 0) === 0);
  if (!root) return { w: 400, h: 300, nodes, groups: {}, edges };
  const kids = new Map<string, DNode[]>();
  for (const n of d.nodes) if (n.parent) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
  const size = new Map(d.nodes.map((n) => [n.id, sizeTopic(n)]));
  // height a subtree needs
  const need = new Map<string, number>();
  const H = (n: DNode): number => {
    const ch = kids.get(n.id) ?? [];
    const own = size.get(n.id)!.h;
    const v = ch.length ? Math.max(own, ch.reduce((a, c) => a + H(c), 0) + MM.gapY * (ch.length - 1)) : own;
    need.set(n.id, v);
    return v;
  };
  H(root);
  const branches = kids.get(root.id) ?? [];
  // balance the two sides by height; a wide frame with few branches keeps them all on the right only when very few
  const right: DNode[] = [], left: DNode[] = [];
  let hr = 0, hl = 0;
  const twoSided = branches.length >= 3 || aspect >= 1.6;
  for (const b of branches) {
    const v = need.get(b.id)!;
    if (!twoSided || hr <= hl) { right.push(b); hr += v + MM.gapY * 2; } else { left.push(b); hl += v + MM.gapY * 2; }
  }
  const rb = size.get(root.id)!;
  const place = (n: DNode, x: number, top: number, dir: number, branch: number) => {
    const b = size.get(n.id)!;
    const v = need.get(n.id)!;
    const y = top + v / 2 - b.h / 2;
    nodes[n.id] = { ...b, x: dir > 0 ? x : x - b.w, y, branch };
    const ch = kids.get(n.id) ?? [];
    const total = ch.reduce((a, c) => a + need.get(c.id)!, 0) + MM.gapY * Math.max(0, ch.length - 1);
    let t = top + v / 2 - total / 2;
    const nx = dir > 0 ? x + b.w + MM.gapX : x - b.w - MM.gapX;
    for (const c of ch) { place(c, nx, t, dir, branch); t += need.get(c.id)! + MM.gapY; }
  };
  const side = (list: DNode[], dir: number, startIndex: number) => {
    const total = list.reduce((a, c) => a + need.get(c.id)!, 0) + MM.gapY * 2 * Math.max(0, list.length - 1);
    let t = -total / 2;
    const x = dir > 0 ? rb.w / 2 + MM.gapX * 1.2 : -rb.w / 2 - MM.gapX * 1.2;
    list.forEach((b, i) => { place(b, x, t, dir, startIndex + i); t += need.get(b.id)! + MM.gapY * 2; });
  };
  side(right, 1, 0);
  side(left, -1, right.length);
  nodes[root.id] = { ...rb, x: -rb.w / 2, y: -rb.h / 2, branch: -1 };
  for (const n of d.nodes) {
    if (!n.parent || !nodes[n.id] || !nodes[n.parent]) continue;
    edges[`${n.parent}->${n.id}`] = { points: curve(nodes[n.parent], nodes[n.id]), label: null, curve: true };
  }
  return normalizeBox({ w: 0, h: 0, nodes, groups: {}, edges });
}

/** A smooth S-curve from the side of `a` that faces `b` to the near side of `b`, as points. */
export function curve(a: Box, b: Box): Pt[] {
  const right = b.x + b.w / 2 >= a.x + a.w / 2;
  const p0 = { x: right ? a.x + a.w : a.x, y: a.y + a.h / 2 };
  const p3 = { x: right ? b.x : b.x + b.w, y: b.y + b.h / 2 };
  const mx = (p0.x + p3.x) / 2;
  const out: Pt[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, u = 1 - t;
    out.push({
      x: u * u * u * p0.x + 3 * u * u * t * mx + 3 * u * t * t * mx + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p0.y + 3 * u * t * t * p3.y + t * t * t * p3.y,
    });
  }
  return out;
}

/** Shift everything so the content starts at 0,0 and set w/h. */
function normalizeBox(L: DLayout): DLayout {
  const bs = [...Object.values(L.nodes), ...Object.values(L.groups)];
  if (!bs.length) return L;
  const x0 = Math.min(...bs.map((b) => b.x)), y0 = Math.min(...bs.map((b) => b.y));
  const x1 = Math.max(...bs.map((b) => b.x + b.w)), y1 = Math.max(...bs.map((b) => b.y + b.h));
  const mv = (p: Pt) => ({ x: p.x - x0, y: p.y - y0 });
  for (const b of bs) { b.x -= x0; b.y -= y0; }
  for (const n of Object.values(L.nodes)) if (n.dot) n.dot = mv(n.dot);
  for (const e of Object.values(L.edges)) {
    e.points = e.points.map(mv);
    if (e.label) { e.label.x -= x0; e.label.y -= y0; }
  }
  return { ...L, w: x1 - x0, h: y1 - y0 };
}

// ── boxes moved / resized in the app ──────────────────────────
/**
 * Applies `d.edit` (from the app's editor) to a finished layout: moves and resizes boxes, rewraps their
 * text, re-routes the lines that touch them, grows their groups, and sets the content bounds.
 */
export function applyEdits(d: DModel, base: DLayout): DLayout {
  const ids = Object.keys(d.edit).filter((id) => base.nodes[id]);
  if (!ids.length) return base;
  const L: DLayout = { ...base, nodes: { ...base.nodes }, groups: { ...base.groups }, edges: { ...base.edges } };
  const moved = new Set<string>();
  const before: Record<string, Box> = {};
  for (const id of ids) {
    const e = d.edit[id];
    const n = d.nodes.find((x) => x.id === id);
    const old = L.nodes[id];
    if (!n || !old) continue;
    let b: LNode = old;
    if (e.w != null || e.font != null) {
      const nn = { ...n, font: e.font ?? n.font };
      const w = e.w ?? (old.w / (old.fs ?? 1)) * (nn.font ?? 1);
      b = { ...sizeNode(nn, w), side: old.side, branch: old.branch, dateLines: old.dateLines };
      if (n.shape === 'table') b.h = old.h * ((nn.font ?? 1) / (old.fs ?? 1));
    }
    b = { ...b, x: e.x ?? old.x, y: e.y ?? old.y, w: b.w, h: Math.max(b.h, e.h ?? 0) };
    if (old.dot) b.dot = { x: old.dot.x + (b.x - old.x) + (b.w - old.w) / 2, y: old.dot.y };
    before[id] = old;
    L.nodes[id] = b;
    moved.add(id);
  }
  // lines touching a changed box: the old route stretched to the new box when it only grew or moved a little
  // (keeps ELK's clean path), otherwise a fresh elbow (or curve, for a mindmap)
  for (const de of d.edges) {
    if (!moved.has(de.from) && !moved.has(de.to)) continue;
    const a = L.nodes[de.from] ?? L.groups[de.from], b = L.nodes[de.to] ?? L.groups[de.to];
    const old = L.edges[de.id];
    if (!a || !b || !old) continue;
    if (old.curve) { L.edges[de.id] = { ...old, points: curve(a, b) }; continue; }
    const small = (id: string) => !moved.has(id) || nearlySame(before[id], L.nodes[id]);
    let pts: Pt[] | null = null;
    if (d.type !== 'erd' && old.points.length >= 2 && small(de.from) && small(de.to)) {
      pts = old.points.map((p) => ({ ...p }));
      if (moved.has(de.from)) pts = stretchEnd(pts, before[de.from], a, true);
      if (pts && moved.has(de.to)) pts = stretchEnd(pts, before[de.to], b, false);
    }
    if (!pts) pts = elbow(a, b, rowY(d, de.from, de.fromCol, a), rowY(d, de.to, de.toCol, b), d.type === 'erd');
    let label = old.label;
    if (label) {
      const m = closestOn(pts, { x: label.x + label.w / 2, y: label.y + label.h / 2 });
      label = { ...label, x: m.x - label.w / 2, y: m.y - label.h / 2 };
    }
    L.edges[de.id] = { points: pts, label };
  }
  // groups grow to hold what is inside them
  for (const g of [...d.groups].sort((x, y) => gdepth(d, y.id) - gdepth(d, x.id))) {
    const inside = [
      ...d.nodes.filter((n) => n.group === g.id).map((n) => L.nodes[n.id]),
      ...d.groups.filter((x) => x.parent === g.id).map((x) => L.groups[x.id]),
    ].filter(Boolean);
    if (!inside.length || !L.groups[g.id]) continue;
    const touched = d.nodes.some((n) => moved.has(n.id) && inGroupL(d, n.group, g.id));
    if (!touched) continue;
    const x0 = Math.min(...inside.map((b) => b.x)) - 28, y0 = Math.min(...inside.map((b) => b.y)) - 62;
    const x1 = Math.max(...inside.map((b) => b.x + b.w)) + 28, y1 = Math.max(...inside.map((b) => b.y + b.h)) + 28;
    L.groups[g.id] = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  // content bounds (boxes can now sit left of / above 0)
  const bs: Box[] = [...Object.values(L.nodes), ...Object.values(L.groups), ...Object.values(L.edges).flatMap((e) => (e.label ? [e.label] : []))];
  const x0 = Math.min(0, ...bs.map((b) => b.x)), y0 = Math.min(0, ...bs.map((b) => b.y));
  const x1 = Math.max(base.w, ...bs.map((b) => b.x + b.w)), y1 = Math.max(base.h, ...bs.map((b) => b.y + b.h));
  if (L.track) {
    const dots = Object.values(L.nodes).map((n) => n.dot).filter(Boolean) as Pt[];
    const horiz = L.track.from.y === L.track.to.y;
    if (horiz && dots.length) L.track = { from: { x: Math.min(L.track.from.x, ...dots.map((p) => p.x - 30)), y: L.track.from.y }, to: { x: Math.max(L.track.to.x, ...dots.map((p) => p.x + 30)), y: L.track.to.y } };
  }
  return { ...L, ox: x0, oy: y0, w: x1 - x0, h: y1 - y0 };
}

/** A box that grew or moved by less than a box-width keeps its lines' routes. */
function nearlySame(a: Box, b: Box): boolean {
  const cx = Math.abs(a.x + a.w / 2 - (b.x + b.w / 2)), cy = Math.abs(a.y + a.h / 2 - (b.y + b.h / 2));
  return cx < Math.max(60, a.w * 0.6) && cy < Math.max(50, a.h * 0.6);
}

/** Moves one end of an orthogonal route from box `was` onto the same side of box `now`, bending the next segment to stay square. */
function stretchEnd(pts: Pt[], was: Box, now: Box, start: boolean): Pt[] | null {
  const list = start ? pts : [...pts].reverse();
  const p = list[0];
  const near = (v: number, w: number) => Math.abs(v - w) < 3;
  const side = near(p.x, was.x) ? 'l' : near(p.x, was.x + was.w) ? 'r' : near(p.y, was.y) ? 't' : near(p.y, was.y + was.h) ? 'b' : null;
  if (!side) return null;
  const tx = was.w ? (p.x - was.x) / was.w : 0.5, ty = was.h ? (p.y - was.y) / was.h : 0.5;
  // keep the same height (or x) when it still meets the side, so straight lines stay straight
  const ny = p.y > now.y + 8 && p.y < now.y + now.h - 8 ? p.y : now.y + ty * now.h;
  const nx = p.x > now.x + 8 && p.x < now.x + now.w - 8 ? p.x : now.x + tx * now.w;
  const np: Pt =
    side === 'l' ? { x: now.x, y: ny } : side === 'r' ? { x: now.x + now.w, y: ny }
    : side === 't' ? { x: nx, y: now.y } : { x: nx, y: now.y + now.h };
  const q = list[1];
  const horiz = near(p.y, q.y) && !near(p.x, q.x);
  list[0] = np;
  if (list.length === 2) {
    // a straight line that is no longer straight: add a bend in the middle
    if (horiz && !near(np.y, q.y)) { const mx = (np.x + q.x) / 2; list.splice(1, 0, { x: mx, y: np.y }, { x: mx, y: q.y }); }
    else if (!horiz && !near(np.x, q.x)) { const my = (np.y + q.y) / 2; list.splice(1, 0, { x: np.x, y: my }, { x: q.x, y: my }); }
  } else if (horiz) list[1] = { x: q.x, y: np.y };
  else list[1] = { x: np.x, y: q.y };
  // a bend that ends up inside the box means the route no longer fits
  const b1 = list[1];
  if (b1.x > now.x + 2 && b1.x < now.x + now.w - 2 && b1.y > now.y + 2 && b1.y < now.y + now.h - 2) return null;
  return start ? list : list.reverse();
}

function closestOn(pts: Pt[], c: Pt): Pt {
  let best = pts[0], bd = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / l));
    const p = { x: a.x + dx * t, y: a.y + dy * t };
    const dd = (p.x - c.x) ** 2 + (p.y - c.y) ** 2;
    if (dd < bd) { bd = dd; best = p; }
  }
  return best;
}

function rowY(d: DModel, id: string, col: string, b: Box): number | null {
  if (d.type !== 'erd') return null;
  const n = d.nodes.find((x) => x.id === id);
  const i = col ? n?.cols.findIndex((c) => c.name.toLowerCase() === col.toLowerCase()) ?? -1 : -1;
  const k = (b as LNode).fs ?? 1;
  return i >= 0 ? b.y + (TABLE_HEAD + i * ROW + ROW / 2) * k : b.y + (TABLE_HEAD / 2) * k;
}

/** Orthogonal route from box a to box b: side to side when they are apart sideways, else top/bottom. */
export function elbow(a: Box, b: Box, ay: number | null = null, by: number | null = null, sidesOnly = false): Pt[] {
  const acx = a.x + a.w / 2, bcx = b.x + b.w / 2, acy = a.y + a.h / 2, bcy = b.y + b.h / 2;
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  if (sidesOnly || gapX >= gapY || gapX > 40) {
    const right = bcx >= acx;
    const sy = ay ?? acy, ty = by ?? bcy;
    const p0 = { x: right ? a.x + a.w : a.x, y: sy };
    const p3 = { x: right ? b.x : b.x + b.w, y: ty };
    if (Math.abs(sy - ty) < 2) return [p0, { x: p3.x, y: sy }];
    const mx = (p0.x + p3.x) / 2;
    return [p0, { x: mx, y: sy }, { x: mx, y: ty }, p3];
  }
  const down = bcy >= acy;
  const p0 = { x: acx, y: down ? a.y + a.h : a.y };
  const p3 = { x: bcx, y: down ? b.y : b.y + b.h };
  if (Math.abs(acx - bcx) < 2) return [p0, { x: acx, y: p3.y }];
  const my = (p0.y + p3.y) / 2;
  return [p0, { x: acx, y: my }, { x: bcx, y: my }, p3];
}

function gdepth(d: DModel, gid: string): number {
  let k = 0;
  for (let g = d.groups.find((x) => x.id === gid)?.parent; g; g = d.groups.find((x) => x.id === g)?.parent) k++;
  return k;
}
function inGroupL(d: DModel, g: string | null, target: string): boolean {
  for (let x = g; x; x = d.groups.find((y) => y.id === x)?.parent ?? null) if (x === target) return true;
  return false;
}
