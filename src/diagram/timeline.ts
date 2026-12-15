// When each part of a diagram appears, what each step focuses on, where packets travel, and how long it all takes.
import { graphemes } from '../scene/graphemes';
import { flowEdges, resolveRef, type DModel } from './model';

export type TStep = {
  start: number;
  end: number; // frames from scene start
  say: string;
  title: string;
  focusNodes: string[];
  focusEdges: string[];
  flows: { edge: string; reverse: boolean; start: number; dur: number }[];
  notes: { on: string; text: string }[];
  zoom: boolean;
  lines: [number, number][];
  vars: Record<string, string> | null;
};
export type Timeline = {
  steps: TStep[];
  nodeAt: Record<string, number>;
  groupAt: Record<string, number>;
  edgeAt: Record<string, number>;
  msgAt: number[]; // sequence: when message k starts drawing
  dur: number;
};

export const readTime = (s: string) => (s ? graphemes(s).length * 0.065 + 1.0 : 0);

export function buildTimeline(d: DModel, fps: number): Timeline {
  const sec = (s: number) => Math.round(s * fps);
  if (d.type === 'sequence') return sequenceTimeline(d, fps);
  if (d.type === 'code') return codeTimeline(d, fps);

  let steps = d.steps;
  if (!steps.length) steps = autoSteps(d);

  // which step first mentions each thing
  const nodeStep: Record<string, number> = {};
  const groupStep: Record<string, number> = {};
  const edgeStep: Record<string, number> = {};
  const mark = (rec: Record<string, number>, id: string, k: number) => { if (rec[id] == null || rec[id] > k) rec[id] = k; };
  const resolved = steps.map((s, k) => {
    const focusNodes: string[] = [];
    const focusEdges: string[] = [];
    const take = (ref: string, focus: boolean) => {
      const r = resolveRef(ref, d.nodes, d.groups, d.edges);
      if (!r) return;
      if (r.kind === 'node') { mark(nodeStep, r.id, k); if (focus) focusNodes.push(r.id); }
      if (r.kind === 'group') {
        mark(groupStep, r.id, k);
        // showing a group shows what is inside it
        for (const n of d.nodes) if (inGroup(d, n.group, r.id)) { mark(nodeStep, n.id, k); if (focus) focusNodes.push(n.id); }
      }
      if (r.kind === 'edge') {
        mark(edgeStep, r.id, k);
        const e = d.edges.find((x) => x.id === r.id)!;
        mark(nodeStep, e.from, k); mark(nodeStep, e.to, k);
        if (focus) focusEdges.push(r.id);
      }
    };
    s.show.forEach((x) => take(x, false));
    s.focus.forEach((x) => take(x, true));
    s.notes.forEach((n) => n.on && take(n.on, false));
    const flows = s.flow.flatMap((f) => flowEdges(f, d.nodes, d.groups, d.edges));
    for (const f of flows) {
      const e = d.edges.find((x) => x.id === f.id)!;
      mark(edgeStep, e.id, k); mark(nodeStep, e.from, k); mark(nodeStep, e.to, k);
    }
    return { s, focusNodes, focusEdges, flows };
  });
  for (const n of d.nodes) if (nodeStep[n.id] == null) nodeStep[n.id] = 0;
  for (const n of d.nodes) {
    // a group shows no later than the first thing inside it
    for (let g = n.group; g; g = d.groups.find((x) => x.id === g)?.parent ?? null) mark(groupStep, g, nodeStep[n.id]);
  }
  for (const g of d.groups) if (groupStep[g.id] == null) groupStep[g.id] = 0;
  for (const e of d.edges) {
    const ends = Math.max(stepOf(e.from), stepOf(e.to));
    edgeStep[e.id] = Math.max(ends, edgeStep[e.id] ?? ends);
  }
  function stepOf(id: string) { return nodeStep[id] ?? groupStep[id] ?? 0; }

  const nodeAt: Record<string, number> = {};
  const groupAt: Record<string, number> = {};
  const edgeAt: Record<string, number> = {};
  const out: TStep[] = [];
  let t = sec(0.3);
  resolved.forEach(({ s, focusNodes, focusEdges, flows }, k) => {
    const start = t;
    let cur = start;
    const gs = d.groups.filter((g) => groupStep[g.id] === k);
    gs.forEach((g, i) => (groupAt[g.id] = start + i * 3));
    if (gs.length) cur += 6;
    const ns = d.nodes.filter((n) => nodeStep[n.id] === k);
    const stagger = ns.length > 8 ? 3 : 5;
    ns.forEach((n, i) => (nodeAt[n.id] = cur + i * stagger));
    if (ns.length) cur += ns.length * stagger + 10;
    const es = d.edges.filter((e) => edgeStep[e.id] === k);
    es.forEach((e, i) => (edgeAt[e.id] = cur + i * 3));
    if (es.length) cur += es.length * 3 + 16;
    const fl = flows.map((f, i) => ({ edge: f.id, reverse: f.reverse, start: cur + i * sec(0.75), dur: sec(0.9) }));
    const flowEnd = fl.length ? fl[fl.length - 1].start + fl[fl.length - 1].dur : cur;
    const read = sec(readTime(s.say) + s.notes.reduce((a, n) => a + readTime(n.text) * 0.5, 0));
    const end = start + Math.max(sec(steps.length > 1 ? 1.3 : 2), cur - start + sec(0.6), flowEnd - start + sec(0.5), read);
    out.push({
      start, end, say: s.say, title: s.title, focusNodes, focusEdges, flows: fl,
      notes: s.notes.map((n) => ({ on: resolveRef(n.on, d.nodes, d.groups, d.edges)?.id ?? '', text: n.text })),
      zoom: s.zoom, lines: [], vars: null,
    });
    t = end;
  });
  return { steps: out, nodeAt, groupAt, edgeAt, msgAt: [], dur: t + sec(1.2) };
}

function inGroup(d: DModel, g: string | null, target: string): boolean {
  for (let x = g; x; x = d.groups.find((y) => y.id === x)?.parent ?? null) if (x === target) return true;
  return false;
}

/** No steps written: reveal the graph rank by rank (sources first). */
function autoSteps(d: DModel) {
  const rank: Record<string, number> = {};
  const incoming = new Map<string, string[]>();
  for (const e of d.edges) incoming.set(e.to, [...(incoming.get(e.to) ?? []), e.from]);
  const visiting = new Set<string>();
  const r = (id: string): number => {
    if (rank[id] != null) return rank[id];
    if (visiting.has(id)) return 0; // cycle
    visiting.add(id);
    const v = Math.max(-1, ...(incoming.get(id) ?? []).map(r)) + 1;
    visiting.delete(id);
    return (rank[id] = v);
  };
  d.nodes.forEach((n) => r(n.id));
  const max = Math.max(0, ...Object.values(rank));
  const steps = [];
  for (let k = 0; k <= max; k++) {
    steps.push({ say: '', show: d.nodes.filter((n) => rank[n.id] === k).map((n) => n.id), focus: [], flow: [], notes: [], zoom: false, lines: [], vars: null, title: '' });
  }
  return steps;
}

function sequenceTimeline(d: DModel, fps: number): Timeline {
  const sec = (s: number) => Math.round(s * fps);
  const nodeAt: Record<string, number> = {};
  d.nodes.forEach((n, i) => (nodeAt[n.id] = sec(0.2) + i * 5));
  let t = sec(0.4) + d.nodes.length * 5 + 12;
  const msgAt: number[] = [];
  const steps: TStep[] = [];
  d.messages.forEach((m, k) => {
    const say = m.say || d.steps[k]?.say || '';
    msgAt.push(t);
    const end = t + Math.max(sec(1.05), sec(readTime(say) + 0.2));
    steps.push({ start: t, end, say, title: '', focusNodes: [m.from, m.to], focusEdges: [], flows: [], notes: m.note ? [{ on: '', text: m.note }] : [], zoom: false, lines: [], vars: null });
    t = end;
  });
  return { steps, nodeAt, groupAt: {}, edgeAt: {}, msgAt, dur: t + sec(1.2) };
}

function codeTimeline(d: DModel, fps: number): Timeline {
  const sec = (s: number) => Math.round(s * fps);
  let t = sec(0.8);
  const steps: TStep[] = [];
  const list = d.steps.length ? d.steps : [{ say: '', lines: [], vars: null, notes: [], title: '' } as any];
  let vars: Record<string, string> | null = null;
  for (const s of list) {
    if (s.vars) vars = { ...(vars ?? {}), ...s.vars };
    const text = [s.say, ...s.notes.map((n: any) => n.text)].join(' ');
    const end = t + Math.max(sec(2), sec(readTime(text) + 0.4));
    steps.push({ start: t, end, say: s.say, title: s.title, focusNodes: [], focusEdges: [], flows: [], notes: s.notes, zoom: false, lines: s.lines, vars: vars ? { ...vars } : null });
    t = end;
  }
  return { steps, nodeAt: {}, groupAt: {}, edgeAt: {}, msgAt: [], dur: t + sec(1) };
}
