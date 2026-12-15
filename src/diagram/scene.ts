// A diagram scene inside the movie: model + layout + timeline, plus captions and step stops.
import { parseDiagram, type DModel } from './model';
import { buildTimeline, type Timeline } from './timeline';
import { layoutSequence, layoutCode, layoutSummary, layoutTimeline, layoutMindmap, applyEdits, type DLayout, type LNode } from './layout';
import { measure } from './text';

export type DiagramScene = { model: DModel; layout: DLayout; tl: Timeline; captions: { at: number; until: number; text: string }[] };

export function diagramScene(sIn: any, fps: number): DiagramScene {
  const model = parseDiagram(sIn.diagram, sIn.steps);
  const layout: DLayout = sIn._layout ?? fallbackLayout(model);
  const tl = buildTimeline(model, fps);
  const captions =
    model.type === 'code'
      ? []
      : tl.steps.filter((s) => s.say).map((s) => ({ at: s.start, until: s.end, text: s.say }));
  return { model, layout, tl, captions };
}

/** Used only when ELK did not run (prepare() skipped): a plain rank grid with straight edges. */
export function fallbackLayout(d: DModel): DLayout {
  if (d.type === 'sequence') return layoutSequence(d);
  if (d.type === 'code') return layoutCode(d);
  if (d.type === 'summary') return applyEdits(d, layoutSummary(d));
  if (d.type === 'timeline') return applyEdits(d, layoutTimeline(d));
  if (d.type === 'mindmap') return applyEdits(d, layoutMindmap(d));
  const rank: Record<string, number> = {};
  const r = (id: string, seen = new Set<string>()): number => {
    if (rank[id] != null) return rank[id];
    if (seen.has(id)) return 0;
    seen.add(id);
    const ins = d.edges.filter((e) => e.to === id).map((e) => r(e.from, seen));
    return (rank[id] = ins.length ? Math.max(...ins) + 1 : 0);
  };
  d.nodes.forEach((n) => r(n.id));
  const cols: string[][] = [];
  for (const n of d.nodes) (cols[rank[n.id]] ??= []).push(n.id);
  const nodes: Record<string, LNode> = {};
  cols.forEach((ids, ci) =>
    ids.forEach((id, ri) => {
      const n = d.nodes.find((x) => x.id === id)!;
      const w = Math.max(180, measure(n.label, 26, 600) + 60);
      const h = 110;
      nodes[id] = d.direction === 'RIGHT'
        ? { x: ci * 340, y: ri * 170, w, h, lines: [n.label], subLines: [], icon: false }
        : { x: ri * 340, y: ci * 170, w, h, lines: [n.label], subLines: [], icon: false };
    }),
  );
  const edges: DLayout['edges'] = {};
  for (const e of d.edges) {
    const a = nodes[e.from], b = nodes[e.to];
    if (!a || !b) continue;
    edges[e.id] = { points: [{ x: a.x + a.w, y: a.y + a.h / 2 }, { x: b.x, y: b.y + b.h / 2 }], label: null };
  }
  const xs = Object.values(nodes);
  return { w: Math.max(...xs.map((n) => n.x + n.w), 400), h: Math.max(...xs.map((n) => n.y + n.h), 300), nodes, groups: {}, edges };
}
