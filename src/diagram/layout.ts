// Sizes every box from its text, then places them: ELK (layered, orthogonal edges, nested groups) for
// architecture / flow / erd, and fixed rules for sequence and code. Output is plain JSON in diagram units.
import ELK from 'elkjs/lib/elk.bundled.js';
import { measure, wrap } from './text';
import { assetFor } from './assets';
import type { DModel, DNode } from './model';

export type Pt = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };
export type LNode = Box & { lines: string[]; subLines: string[]; icon: boolean };
export type LEdge = { points: Pt[]; label: (Box & { lines: string[] }) | null };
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
};

export const F = { label: 26, sub: 19, edge: 19, col: 21, title: 24, code: 23, note: 22 };
const TABLE_HEAD = 56, ROW = 40;
const ICON_TILE = 76;

function sizeNode(n: DNode): LNode {
  const hasIcon = !!assetFor(n.asset);
  const base = { x: 0, y: 0, w: 0, h: 0, lines: [] as string[], subLines: [] as string[], icon: hasIcon };
  const L = (maxW: number) => wrap(n.label, maxW, F.label, 600, 3);
  const S = (maxW: number) => (n.sub ? wrap(n.sub, maxW, F.sub, 400, 2) : []);
  const widest = (ls: string[], size: number, wt: number) => Math.max(0, ...ls.map((l) => measure(l, size, wt)));
  switch (n.shape) {
    case 'table': {
      const lines = [n.label];
      const colW = Math.max(0, ...n.cols.map((c) => measure(c.name, F.col, 500) + measure(c.type, F.col - 2, 400) + 96));
      const w = Math.max(250, measure(n.label, F.title, 700) + 80, colW);
      return { ...base, lines, w, h: TABLE_HEAD + Math.max(1, n.cols.length) * ROW + 10 };
    }
    case 'start':
    case 'end': {
      const lines = L(280);
      return { ...base, lines, w: Math.max(150, widest(lines, F.label, 600) + 72), h: 38 + lines.length * 33 };
    }
    case 'decision': {
      const lines = L(230);
      const tw = widest(lines, F.label, 600);
      return { ...base, lines, w: Math.max(210, tw * 1.55 + 90), h: Math.max(124, lines.length * 33 * 1.7 + 66) };
    }
    case 'io': {
      const lines = L(280), subLines = S(280);
      return { ...base, lines, subLines, w: Math.max(190, Math.max(widest(lines, F.label, 600), widest(subLines, F.sub, 400)) + 110), h: 46 + lines.length * 33 + subLines.length * 25 };
    }
    case 'db': {
      const lines = L(260), subLines = S(260);
      return { ...base, lines, subLines, w: Math.max(170, Math.max(widest(lines, F.label, 600), widest(subLines, F.sub, 400)) + 70), h: 76 + lines.length * 33 + subLines.length * 25 };
    }
    case 'note': {
      const lines = wrap(n.label, 300, F.note, 500, 5);
      return { ...base, lines, w: Math.max(160, widest(lines, F.note, 500) + 46), h: 34 + lines.length * 30 };
    }
    case 'actor': {
      const lines = L(220);
      return { ...base, lines, w: Math.max(150, widest(lines, F.label, 600) + 50), h: (hasIcon ? 64 : 0) + 34 + lines.length * 33 };
    }
    default: {
      // card (architecture) / box (flow) / sub
      const lines = L(hasIcon ? 250 : 290), subLines = S(hasIcon ? 250 : 290);
      const tw = Math.max(widest(lines, F.label, 600), widest(subLines, F.sub, 400));
      if (hasIcon && n.shape !== 'box' && n.shape !== 'sub') {
        return { ...base, lines, subLines, w: Math.max(180, tw + 48), h: 22 + ICON_TILE + 14 + lines.length * 33 + (subLines.length ? 6 + subLines.length * 25 : 0) + 22 };
      }
      const extra = n.shape === 'sub' ? 36 : 0;
      const iconW = hasIcon ? 52 : 0;
      return { ...base, lines, subLines, icon: hasIcon && (n.shape === 'box' || n.shape === 'sub'), w: Math.max(170, tw + 60 + extra + iconW), h: Math.max(84, 36 + lines.length * 33 + (subLines.length ? 4 + subLines.length * 25 : 0)) };
    }
  }
}

/** `aspect`: width / height of the space the diagram gets on screen. */
export async function layoutDiagram(d: DModel, aspect = 2.4): Promise<DLayout> {
  if (d.type === 'sequence') return layoutSequence(d);
  if (d.type === 'code') return layoutCode(d);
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
