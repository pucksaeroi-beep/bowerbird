// When each part of a diagram appears, what each step focuses on, where packets travel, and how long it all takes.
import { graphemes } from '../scene/graphemes';
import { flowEdges, resolveRef, type DModel, type DStep } from './model';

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
  markAt: Record<string, number>; // diff: when a node's / edge's added-removed-changed mark shows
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
  const markAt: Record<string, number> = {};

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
    // a summary card is text to read, so it stays up long enough to read it
    const cardText = d.type === 'summary' ? ns.reduce((a, n) => a + readTime(`${n.label} ${n.sub}`) * 0.8, 0) : 0;
    const read = sec(readTime(s.say) + cardText + s.notes.reduce((a, n) => a + readTime(n.text) * 0.5, 0));
    // seconds set in the app's timeline (or by the script) win
    const end = s.seconds > 0 ? start + Math.max(sec(0.5), sec(s.seconds)) : start + Math.max(sec(steps.length > 1 ? 1.3 : 2), cur - start + sec(0.6), flowEnd - start + sec(0.5), read);
    // diff marks: an added thing is marked as it appears; a removed / changed one when a step first focuses it
    if (d.diff) {
      for (const n of d.nodes) {
        if (!n.status || markAt[n.id] != null) continue;
        if (n.status === 'added' && nodeStep[n.id] === k) markAt[n.id] = nodeAt[n.id];
        else if (n.status !== 'added' && (focusNodes.includes(n.id) || (k > 0 && s.show.some((x) => resolveRef(x, d.nodes, d.groups, d.edges)?.id === n.id)))) markAt[n.id] = start + 6;
      }
      for (const e of d.edges) {
        if (!e.status || markAt[e.id] != null) continue;
        if (e.status === 'added' && edgeStep[e.id] === k) markAt[e.id] = edgeAt[e.id];
        else if (e.status !== 'added' && (focusEdges.includes(e.id) || (markAt[e.from] != null && markAt[e.from] <= start + 6) || (markAt[e.to] != null && markAt[e.to] <= start + 6))) markAt[e.id] = start + 6;
      }
    }
    out.push({
      start, end, say: s.say, title: s.title, focusNodes, focusEdges, flows: fl,
      notes: s.notes.map((n) => ({ on: resolveRef(n.on, d.nodes, d.groups, d.edges)?.id ?? '', text: n.text })),
      zoom: s.zoom, lines: [], vars: null,
    });
    t = end;
  });
  // anything never focused gets its mark at the end, so the finished picture always shows the change
  for (const n of d.nodes) if (n.status && markAt[n.id] == null) markAt[n.id] = Math.max(nodeAt[n.id] ?? 0, t - sec(0.4));
  for (const e of d.edges) if (e.status && markAt[e.id] == null) markAt[e.id] = Math.max(edgeAt[e.id] ?? 0, t - sec(0.4));
  return { steps: out, nodeAt, groupAt, edgeAt, markAt, msgAt: [], dur: t + sec(1.2) };
}

function inGroup(d: DModel, g: string | null, target: string): boolean {
  for (let x = g; x; x = d.groups.find((y) => y.id === x)?.parent ?? null) if (x === target) return true;
  return false;
}

const blank = (show: string[], focus: string[] = []): DStep => ({ say: '', show, focus, flow: [], notes: [], zoom: false, lines: [], vars: null, title: '', seconds: 0, mascot: null });

/** No steps written: reveal the picture in a sensible order (the app writes these into the JSON before editing them). */
export function autoSteps(d: DModel): DStep[] {
  if (d.type === 'summary' || d.type === 'timeline') {
    // one card / event at a time
    return d.nodes.map((n) => blank([n.id]));
  }
  if (d.type === 'mindmap') {
    // the root, then each branch with everything under it
    const root = d.nodes.find((n) => !n.parent);
    if (!root) return [];
    const under = (id: string): string[] => d.nodes.filter((n) => n.parent === id).flatMap((n) => [n.id, ...under(n.id)]);
    return [blank([root.id]), ...d.nodes.filter((n) => n.parent === root.id).map((b) => blank([b.id, ...under(b.id)], [b.id]))];
  }
  if (d.diff) {
    // how it was → what goes → what comes → what changed
    const was = d.nodes.filter((n) => n.status !== 'added').map((n) => n.id);
    const gone = d.nodes.filter((n) => n.status === 'removed').map((n) => n.id);
    const came = d.nodes.filter((n) => n.status === 'added').map((n) => n.id);
    const changed = d.nodes.filter((n) => n.status === 'changed').map((n) => n.id);
    const edgesNew = d.edges.filter((e) => e.status === 'added').map((e) => e.id);
    const edgesGone = d.edges.filter((e) => e.status === 'removed').map((e) => e.id);
    const out = [blank(was)];
    if (gone.length || edgesGone.length) out.push(blank([], [...gone, ...edgesGone]));
    if (came.length || edgesNew.length) out.push(blank([...came, ...edgesNew], [...came, ...edgesNew]));
    if (changed.length) out.push(blank([], changed));
    return out;
  }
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
    steps.push(blank(d.nodes.filter((n) => rank[n.id] === k).map((n) => n.id)));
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
    const own = d.steps[k]?.seconds ?? 0;
    const end = own > 0 ? t + Math.max(sec(0.5), sec(own)) : t + Math.max(sec(1.05), sec(readTime(say) + 0.2));
    steps.push({ start: t, end, say, title: '', focusNodes: [m.from, m.to], focusEdges: [], flows: [], notes: m.note ? [{ on: '', text: m.note }] : [], zoom: false, lines: [], vars: null });
    t = end;
  });
  return { steps, nodeAt, groupAt: {}, edgeAt: {}, markAt: {}, msgAt, dur: t + sec(1.2) };
}

function codeTimeline(d: DModel, fps: number): Timeline {
  const sec = (s: number) => Math.round(s * fps);
  let t = sec(0.8);
  const steps: TStep[] = [];
  const list = d.steps.length ? d.steps : [blank([])];
  let vars: Record<string, string> | null = null;
  for (const s of list) {
    if (s.vars) vars = { ...(vars ?? {}), ...s.vars };
    const text = [s.say, ...s.notes.map((n: any) => n.text)].join(' ');
    const end = s.seconds > 0 ? t + Math.max(sec(0.5), sec(s.seconds)) : t + Math.max(sec(2), sec(readTime(text) + 0.4));
    steps.push({ start: t, end, say: s.say, title: s.title, focusNodes: [], focusEdges: [], flows: [], notes: s.notes, zoom: false, lines: s.lines, vars: vars ? { ...vars } : null });
    t = end;
  }
  return { steps, nodeAt: {}, groupAt: {}, edgeAt: {}, markAt: {}, msgAt: [], dur: t + sec(1) };
}
