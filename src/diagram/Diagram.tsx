// Draws a laid-out diagram at frame `f` as one SVG. Pure: no Remotion hooks, so the same component
// plays in the player, renders to MP4, and serialises to a standalone .svg file.
import React from 'react';
import { interpolate, spring, Easing } from 'remotion';
import { KeyRound, Link2 } from 'lucide-react';
import { alpha, tint, FONT, MONO, PALETTE, PALETTE_ORDER, type Theme } from '../scene/theme';
import { tokenize, COLORS } from '../scene/code';
import { assetFor } from './assets';
import { wrap, measure } from './text';
import { F, pointAt, type Box, type DLayout, type LNode, type Pt } from './layout';
import type { Card, DModel, DNode } from './model';
import type { Timeline, TStep } from './timeline';

export type DiagramProps = {
  model: DModel;
  layout: DLayout;
  tl: Timeline;
  f: number;
  fps: number;
  theme: Theme;
  accent: string;
  box: Box; // where it goes, in frame px
  standalone?: boolean; // export: add xmlns and a background
  still?: boolean; // finished picture: everything shown, no focus, notes or packets
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number, frames: number) => interpolate(t, [0, Math.max(1, frames)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });

function parseColor(c: string): [number, number, number, number] {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const [r, g, b, a = '1'] = m[1].split(',').map((x) => x.trim());
    return [+r, +g, +b, +a];
  }
  const h = c.replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
}
/** `top` painted over `bottom`, as an opaque hex. */
function over(top: string, bottom: string): string {
  const [r, g, b, a] = parseColor(top);
  const [R, G, B] = parseColor(bottom);
  const mix = (x: number, y: number) => Math.round(x * a + y * (1 - a));
  return `#${((1 << 24) | (mix(r, R) << 16) | (mix(g, G) << 8) | mix(b, B)).toString(16).slice(1)}`;
}
const lum = (hex: string) => {
  const [r, g, b] = parseColor(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

const YES = /^(yes|y|true|ok|ใช่|ได้|ผ่าน|success|valid|found|pass|match|hit)$/i;
const NO = /^(no|n|false|fail|ไม่|ไม่ใช่|ไม่ได้|ไม่ผ่าน|error|invalid|not found|miss|reject)$/i;

/** Rounded orthogonal polyline. */
function roundPath(pts: Pt[], r = 14): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1];
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    const k = Math.min(r, la / 2, lb / 2);
    const p1 = { x: p.x - ((p.x - a.x) / (la || 1)) * k, y: p.y - ((p.y - a.y) / (la || 1)) * k };
    const p2 = { x: p.x + ((b.x - p.x) / (lb || 1)) * k, y: p.y + ((b.y - p.y) / (lb || 1)) * k };
    d += ` L ${p1.x} ${p1.y} Q ${p.x} ${p.y} ${p2.x} ${p2.y}`;
  }
  const z = pts[pts.length - 1];
  return d + ` L ${z.x} ${z.y}`;
}

/** Pull the last point back so an arrowhead can sit on the end. */
function trimEnd(pts: Pt[], by: number): Pt[] {
  if (pts.length < 2) return pts;
  const a = pts[pts.length - 2], b = pts[pts.length - 1];
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const k = Math.min(by, L - 1) / L;
  return [...pts.slice(0, -1), { x: b.x - (b.x - a.x) * k, y: b.y - (b.y - a.y) * k }];
}
const reversePts = (pts: Pt[]) => [...pts].reverse();

function head(tip: Pt, from: Pt, size: number, fill: string, open = false) {
  const ang = Math.atan2(tip.y - from.y, tip.x - from.x);
  const L = size, W = size * 0.62;
  const p1 = { x: tip.x - Math.cos(ang) * L + Math.sin(ang) * W, y: tip.y - Math.sin(ang) * L - Math.cos(ang) * W };
  const p2 = { x: tip.x - Math.cos(ang) * L - Math.sin(ang) * W, y: tip.y - Math.sin(ang) * L + Math.cos(ang) * W };
  if (open) return <polyline points={`${p1.x},${p1.y} ${tip.x},${tip.y} ${p2.x},${p2.y}`} fill="none" stroke={fill} strokeWidth={size * 0.22} strokeLinecap="round" strokeLinejoin="round" />;
  return <polygon points={`${tip.x},${tip.y} ${p1.x},${p1.y} ${p2.x},${p2.y}`} fill={fill} />;
}

/** Crow's-foot mark at `end` of a relation; `dir` points from the table into the line. */
function crow(end: Pt, toward: Pt, c: Card, stroke: string, bg: string, key: string) {
  const L = Math.hypot(toward.x - end.x, toward.y - end.y) || 1;
  const ux = (toward.x - end.x) / L, uy = (toward.y - end.y) / L;
  const px = -uy, py = ux;
  const at = (d: number, s: number) => ({ x: end.x + ux * d + px * s, y: end.y + uy * d + py * s });
  const line = (a: Pt, b: Pt, k: string) => <line key={k} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={stroke} strokeWidth={2.6} strokeLinecap="round" />;
  const parts: React.ReactNode[] = [];
  const many = c === 'many' || c === 'one-many' || c === 'zero-many';
  if (many) { parts.push(line(at(18, 0), at(0, -11), 'c1'), line(at(18, 0), at(0, 0), 'c2'), line(at(18, 0), at(0, 11), 'c3')); }
  if (c === 'one' || c === 'zero-one') parts.push(line(at(12, -10), at(12, 10), 'b1'));
  if (c === 'one') parts.push(line(at(19, -10), at(19, 10), 'b2'));
  if (c === 'one-many') parts.push(line(at(25, -10), at(25, 10), 'b3'));
  if (c === 'zero-one' || c === 'zero-many') { const o = at(many ? 30 : 26, 0); parts.push(<circle key="o" cx={o.x} cy={o.y} r={6.5} fill={bg} stroke={stroke} strokeWidth={2.4} />); }
  return <g key={key}>{parts}</g>;
}

function AssetIcon({ name, x, y, size, theme, fallback }: { name: string; x: number; y: number; size: number; theme: Theme; fallback: string }) {
  const a = assetFor(name);
  if (!a) return null;
  if (a.kind === 'brand') {
    let fill = a.hex;
    if (theme.dark && lum(fill) < 0.22) fill = theme.fg;
    if (!theme.dark && lum(fill) > 0.85) fill = tint(fill, -0.35);
    return (
      <svg x={x} y={y} width={size} height={size} viewBox="0 0 24 24">
        <path d={a.path} fill={fill} />
      </svg>
    );
  }
  const Icon = a.Icon;
  return <Icon x={x} y={y} width={size} height={size} color={a.hex ?? fallback} strokeWidth={2} />;
}

export function nodeColor(n: DNode, i: number, accent: string): string {
  if (n.color) return n.color;
  const a = assetFor(n.asset);
  if (a && a.kind === 'brand') return a.hex;
  if (a && a.hex) return a.hex;
  if (n.shape === 'start') return PALETTE.green;
  if (n.shape === 'end') return PALETTE.red;
  if (n.shape === 'decision') return PALETTE.orange;
  if (n.shape === 'db') return PALETTE.blue;
  return PALETTE[PALETTE_ORDER[i % PALETTE_ORDER.length]] ?? accent;
}

/** The step showing at frame f, and how far into it (0..1 over the first 10 frames). */
function stepAt(tl: Timeline, f: number): { k: number; p: number } {
  let k = -1;
  for (let i = 0; i < tl.steps.length; i++) if (f >= tl.steps[i].start) k = i;
  if (k < 0) return { k: -1, p: 0 };
  return { k, p: ease(f - tl.steps[k].start, 10) };
}

type VB = { x: number; y: number; w: number; h: number };
function fit(b: VB, aspect: number): VB {
  // grow the smaller side so the box has the frame's aspect, centred
  if (b.w / b.h > aspect) { const h = b.w / aspect; return { x: b.x, y: b.y - (h - b.h) / 2, w: b.w, h }; }
  const w = b.h * aspect;
  return { x: b.x - (w - b.w) / 2, y: b.y, w, h: b.h };
}
const mixVB = (a: VB, b: VB, t: number): VB => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t });

function camera(model: DModel, L: DLayout, tl: Timeline, f: number, fps: number, box: Box, still = false): VB {
  const aspect = box.w / box.h;
  const pad = 24;
  let base = fit({ x: -pad, y: -pad, w: L.w + pad * 2, h: L.h + pad * 2 }, aspect);
  // don't blow small diagrams up past 1.35×
  const maxScale = 1.35;
  if (box.w / base.w > maxScale) {
    const w = box.w / maxScale, h = box.h / maxScale;
    base = { x: base.x - (w - base.w) / 2, y: base.y - (h - base.h) / 2, w, h };
  }
  if (model.type === 'sequence' && L.seq && !still) {
    // a long sequence: fit the width (up to 1.2x) and follow the current message down, if that reads much bigger
    const baseScale = box.w / base.w;
    const wScale = Math.min(1.2, box.w / (L.w + pad * 2));
    if (baseScale < 0.9 && wScale > baseScale * 1.25) {
      const vw = box.w / wScale, vh = box.h / wScale;
      const rowY = (k: number) => {
        const r = L.seq!.rows[Math.max(0, Math.min(L.seq!.rows.length - 1, k))];
        return r ? r.y + r.h / 2 : 0;
      };
      let cy = L.seq.headerH;
      for (let k = 0; k < tl.msgAt.length; k++) {
        if (f < tl.msgAt[k]) break;
        const p = ease(f - tl.msgAt[k], fps * 0.6);
        cy = cy + (rowY(k) - cy) * p;
      }
      const top = Math.max(-pad, Math.min(L.h + pad - vh, cy - vh * 0.6));
      const follow = { x: (L.w - vw) / 2, y: top, w: vw, h: vh };
      // after the last message, pull back to show the whole sequence
      const last = tl.steps[tl.steps.length - 1];
      return last && f >= last.end ? mixVB(follow, base, ease(f - last.end, fps * 0.9)) : follow;
    }
  }
  // zoom on a step's focus
  const vbFor = (s: TStep | undefined): VB => {
    if (!s || !s.zoom || !s.focusNodes.length) return base;
    const bs = s.focusNodes.map((id) => L.nodes[id]).filter(Boolean);
    if (!bs.length) return base;
    const x0 = Math.min(...bs.map((b) => b.x)) - 90, y0 = Math.min(...bs.map((b) => b.y)) - 110;
    const x1 = Math.max(...bs.map((b) => b.x + b.w)) + 90, y1 = Math.max(...bs.map((b) => b.y + b.h)) + 70;
    let v = fit({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, aspect);
    if (v.w < base.w * 0.45) v = fit({ x: (x0 + x1) / 2 - base.w * 0.225, y: (y0 + y1) / 2 - (base.w * 0.225) / aspect, w: base.w * 0.45, h: (base.w * 0.45) / aspect }, aspect);
    return v;
  };
  let vb = base;
  for (const s of tl.steps) {
    if (f < s.start) break;
    vb = mixVB(vb, vbFor(s), ease(f - s.start, fps * 0.8));
  }
  return vb;
}

export function DiagramSvg(props: DiagramProps) {
  const { model, layout: L, tl, f, fps, theme, accent, box, standalone, still } = props;
  const vb = camera(model, L, tl, f, fps, box, still);
  const card = over(theme.card, theme.bg);
  const at = stepAt(tl, f);
  const sk = at.k;
  let sp = at.p;
  let step = sk >= 0 && !(still && model.type !== 'code') ? tl.steps[sk] : undefined;
  let prev = sk > 0 && !still ? tl.steps[sk - 1] : undefined;
  // after the last step the whole diagram shows clean (end of the video, PNG)
  const last = tl.steps[tl.steps.length - 1];
  if (last && f >= last.end && model.type !== 'code' && model.type !== 'sequence' && !still) {
    prev = last;
    step = undefined;
    sp = ease(f - last.end, 12);
  }

  // dimming: elements outside the step's focus fade back
  const focusOf = (s: TStep | undefined) => {
    if (!s || (!s.focusNodes.length && !s.focusEdges.length)) return null;
    const nodes = new Set(s.focusNodes);
    const edges = new Set(s.focusEdges);
    for (const e of model.edges) if (nodes.has(e.from) && nodes.has(e.to)) edges.add(e.id);
    for (const fl of s.flows) { edges.add(fl.edge); const e = model.edges.find((x) => x.id === fl.edge); if (e) { nodes.add(e.from); nodes.add(e.to); } }
    return { nodes, edges };
  };
  const fNow = model.type === 'sequence' || model.type === 'code' ? null : focusOf(step);
  const fPrev = model.type === 'sequence' || model.type === 'code' ? null : focusOf(prev);
  const dimNode = (id: string) => {
    const a = fPrev && !fPrev.nodes.has(id) ? 1 : 0;
    const b = fNow && !fNow.nodes.has(id) ? 1 : 0;
    return 1 - 0.68 * (a + (b - a) * sp);
  };
  const dimEdge = (id: string) => {
    const a = fPrev && !fPrev.edges.has(id) ? 1 : 0;
    const b = fNow && !fNow.edges.has(id) ? 1 : 0;
    return 1 - 0.75 * (a + (b - a) * sp);
  };
  const ringOf = (id: string) => {
    const a = fPrev?.nodes.has(id) && prev?.focusNodes.includes(id) ? 1 : 0;
    const b = fNow?.nodes.has(id) && step?.focusNodes.includes(id) ? 1 : 0;
    return a + (b - a) * sp;
  };

  const appear = (at: number | undefined) => {
    if (at == null || f < at) return { op: 0, sc: 0.86 };
    const s = spring({ frame: f - at, fps, config: { damping: 14, stiffness: 170, mass: 0.6 } });
    return { op: clamp01((f - at) / 7), sc: 0.86 + 0.14 * Math.min(1, s) };
  };

  let body: React.ReactNode = null;
  if (model.type === 'sequence') body = <Sequence {...props} card={card} vb={vb} />;
  else if (model.type === 'code') body = <CodeWalk {...props} card={card} />;
  else {
    const groupsSorted = [...model.groups].sort((a, b) => depth(model, a.id) - depth(model, b.id));
    body = (
      <>
        {groupsSorted.map((g) => {
          const b = L.groups[g.id];
          if (!b) return null;
          const { op } = appear(tl.groupAt[g.id]);
          if (op <= 0) return null;
          const dim = fNow || fPrev ? Math.max(0.45, Math.max(...model.nodes.filter((n) => inGroup(model, n.group, g.id)).map((n) => dimNode(n.id)), 0.45)) : 1;
          const tagW = measure(g.label, 21, 700) + 30;
          return (
            <g key={'g' + g.id} opacity={op * dim}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={22} fill={alpha(g.color, theme.dark ? 0.1 : 0.06)} stroke={alpha(g.color, 0.75)} strokeWidth={2.2} strokeDasharray="10 7" />
              <rect x={b.x + 18} y={b.y + 16} width={tagW} height={32} rx={9} fill={g.color} />
              <text x={b.x + 18 + tagW / 2} y={b.y + 38} textAnchor="middle" fontSize={21} fontWeight={700} fill="#fff">{g.label}</text>
            </g>
          );
        })}
        {model.edges.map((e) => {
          const le = L.edges[e.id];
          const at = tl.edgeAt[e.id];
          if (!le || at == null || f < at) return null;
          const draw = ease(f - at, 16);
          const flowNow = step?.flows.filter((x) => x.edge === e.id) ?? [];
          const hot = flowNow.some((x) => f >= x.start) ? ease(f - Math.min(...flowNow.map((x) => x.start)), 8) : 0;
          const yes = YES.test(e.label.trim()), no = NO.test(e.label.trim());
          const baseCol = e.color ?? (yes ? PALETTE.green : no ? PALETTE.red : theme.dark ? alpha(theme.fg, 0.62) : alpha(theme.fg, 0.5));
          const col = hot > 0 ? accent : baseCol;
          const erd = model.type === 'erd';
          const pts = erd ? le.points : trimEnd(le.points, 12);
          const d = roundPath(pts);
          const sw = (erd ? 2.6 : 3) + hot * 1.8;
          const id = `m-${e.id.replace(/[^\w]/g, '_')}`;
          const op = dimEdge(e.id);
          const n = le.points.length;
          const lbl = le.label;
          return (
            <g key={'e' + e.id} opacity={op}>
              {e.dashed && (
                <mask id={id} maskUnits="userSpaceOnUse">
                  <path d={d} stroke="#fff" strokeWidth={sw * 4} fill="none" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} />
                </mask>
              )}
              {hot > 0 && <path d={d} stroke={alpha(accent, 0.25 * hot)} strokeWidth={sw + 10} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
              <path
                d={d}
                stroke={col}
                strokeWidth={sw}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={e.dashed ? undefined : 1}
                strokeDasharray={e.dashed ? '10 8' : '1 1'}
                strokeDashoffset={e.dashed ? 0 : 1 - draw}
                mask={e.dashed ? `url(#${id})` : undefined}
              />
              {!erd && draw > 0.9 && head(le.points[n - 1], le.points[n - 2], 16, col)}
              {!erd && e.both && draw > 0.9 && head(le.points[0], le.points[1], 16, col)}
              {erd && draw > 0.6 && e.card && (
                <g opacity={ease(f - at - 8, 8)}>
                  {crow(le.points[0], le.points[1], e.card[0], col, card, 's')}
                  {crow(le.points[n - 1], le.points[n - 2], e.card[1], col, card, 't')}
                </g>
              )}
              {lbl && draw > 0.5 && (
                <g opacity={ease(f - at - 8, 8)}>
                  <rect x={lbl.x} y={lbl.y} width={lbl.w} height={lbl.h} rx={Math.min(16, lbl.h / 2)} fill={card} stroke={yes || no ? baseCol : theme.cardBorder} strokeWidth={1.6} />
                  {lbl.lines.map((t, i) => (
                    <text key={i} x={lbl.x + lbl.w / 2} y={lbl.y + 24 + i * 26} textAnchor="middle" fontSize={F.edge} fontWeight={yes || no ? 700 : 500} fill={yes || no ? baseCol : theme.fg}>{t}</text>
                  ))}
                </g>
              )}
            </g>
          );
        })}
        {model.nodes.map((n, i) => {
          const b = L.nodes[n.id];
          if (!b) return null;
          const { op, sc } = appear(tl.nodeAt[n.id]);
          if (op <= 0) return null;
          const ring = ringOf(n.id);
          const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
          return (
            <g key={'n' + n.id} opacity={op * dimNode(n.id)} transform={`translate(${cx} ${cy}) scale(${sc * (1 + 0.035 * ring)}) translate(${-cx} ${-cy})`}>
              <NodeShape n={n} b={b} i={i} theme={theme} accent={accent} card={card} ring={ring} />
            </g>
          );
        })}
        {step?.flows.map((fl, i) => {
          const le = L.edges[fl.edge];
          if (!le || f < fl.start) return null;
          const tt = (f - fl.start) / fl.dur;
          if (tt > 1.25) return null;
          const pts = fl.reverse ? reversePts(le.points) : le.points;
          const p = pointAt(pts, Easing.inOut(Easing.quad)(clamp01(tt)));
          const o = tt > 1 ? 1 - (tt - 1) / 0.25 : 1;
          return (
            <g key={'p' + i} opacity={o}>
              <circle cx={p.x} cy={p.y} r={17} fill={alpha(accent, 0.25)} />
              <circle cx={p.x} cy={p.y} r={9.5} fill={accent} stroke={card} strokeWidth={3} />
            </g>
          );
        })}
      </>
    );
  }

  // sticky notes for the current step
  const notes = step && model.type !== 'code' ? step.notes : [];
  const noteEls = notes.map((nt, i) => {
    const appearT = step!.start + 10 + i * 8;
    if (f < appearT) return null;
    const out = 1 - ease(f - (step!.end - 6), 6);
    const { sc } = appear(appearT);
    const lines = wrap(nt.text, 320, F.note, 500, 5);
    const w = Math.max(140, ...lines.map((l) => measure(l, F.note, 500))) + 40;
    const h = lines.length * 30 + 28;
    const target = L.nodes[nt.on];
    let x: number, y: number;
    if (target) {
      // first spot around the node that covers no other box or group tag
      const solid: Box[] = [
        ...Object.entries(L.nodes).filter(([id]) => id !== nt.on).map(([, b]) => b),
        ...Object.values(L.groups).map((g) => ({ x: g.x + 10, y: g.y + 10, w: 320, h: 44 })),
      ];
      const hit = (r: Box) => solid.some((b) => r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y);
      const spots = [
        { x: target.x + target.w - 24, y: target.y - h - 16 },
        { x: target.x + target.w / 2 - w / 2, y: target.y + target.h + 18 },
        { x: target.x + target.w + 18, y: target.y + target.h / 2 - h / 2 },
        { x: target.x - w - 18, y: target.y + target.h / 2 - h / 2 },
        { x: target.x + target.w / 2 - w / 2, y: target.y - h - 18 },
      ].filter((p) => p.y > vb.y + 4 && p.y + h < vb.y + vb.h - 4);
      const ok = spots.find((p) => !hit({ x: p.x, y: p.y, w, h }));
      ({ x, y } = ok ?? spots[0] ?? { x: target.x + target.w - 24, y: target.y + target.h + 16 });
    }
    else if (model.type === 'sequence' && L.seq && sk >= 0) {
      const m = model.messages[sk];
      const r = L.seq.rows[sk];
      x = Math.max(L.seq.cols[m.from].cx, L.seq.cols[m.to].cx) + 40; y = r.y + r.h / 2 - h / 2;
    } else { x = vb.x + vb.w - w - 30; y = vb.y + 30; }
    x = Math.min(x, vb.x + vb.w - w - 10);
    x = Math.max(x, vb.x + 10);
    const cx = x + w / 2, cy = y + h / 2;
    return (
      <g key={'note' + i} opacity={clamp01(Math.min((f - appearT) / 6, out))} transform={`translate(${cx} ${cy}) scale(${sc}) rotate(-1.2) translate(${-cx} ${-cy})`}>
        <rect x={x + 4} y={y + 6} width={w} height={h} rx={10} fill="rgba(0,0,0,0.14)" />
        <rect x={x} y={y} width={w} height={h} rx={10} fill="#FFE58A" />
        {lines.map((t, j) => (
          <text key={j} x={x + 20} y={y + 36 + j * 30} fontSize={F.note} fontWeight={500} fill="#3B2F00">{t}</text>
        ))}
      </g>
    );
  });

  return (
    <svg
      xmlns={standalone ? 'http://www.w3.org/2000/svg' : undefined}
      width={box.w}
      height={box.h}
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      style={standalone ? undefined : { position: 'absolute', left: box.x, top: box.y, overflow: 'hidden' }}
      fontFamily={FONT}
    >
      {standalone && <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={theme.bg} />}
      {body}
      {noteEls}
    </svg>
  );
}

function depth(d: DModel, gid: string): number {
  let k = 0;
  for (let g = d.groups.find((x) => x.id === gid)?.parent; g; g = d.groups.find((x) => x.id === g)?.parent) k++;
  return k;
}
function inGroup(d: DModel, g: string | null, target: string): boolean {
  for (let x = g; x; x = d.groups.find((y) => y.id === x)?.parent ?? null) if (x === target) return true;
  return false;
}

function Lines({ lines, x, y, size, weight, fill, lh, anchor = 'middle' }: { lines: string[]; x: number; y: number; size: number; weight: number; fill: string; lh: number; anchor?: 'middle' | 'start' }) {
  return (
    <>
      {lines.map((t, i) => (
        <text key={i} x={x} y={y + i * lh} textAnchor={anchor} fontSize={size} fontWeight={weight} fill={fill}>{t}</text>
      ))}
    </>
  );
}

function NodeShape({ n, b, i, theme, accent, card, ring }: { n: DNode; b: LNode; i: number; theme: Theme; accent: string; card: string; ring: number }) {
  const c = nodeColor(n, i, accent);
  const stroke = theme.cardBorder;
  const ringEl = ring > 0 && (
    <rect x={b.x - 7} y={b.y - 7} width={b.w + 14} height={b.h + 14} rx={n.shape === 'start' || n.shape === 'end' ? (b.h + 14) / 2 : 24} fill="none" stroke={accent} strokeWidth={4} opacity={ring} style={{ filter: `drop-shadow(0 0 10px ${alpha(accent, 0.7)})` }} />
  );
  const shadow = theme.shadow !== 'none' && !theme.dark ? <rect x={b.x} y={b.y + 5} width={b.w} height={b.h} rx={18} fill="rgba(15,23,42,0.07)" /> : null;
  const cx = b.x + b.w / 2;
  const textBlock = (top: number, color = theme.fg) => (
    <>
      <Lines lines={b.lines} x={cx} y={top} size={F.label} weight={650} fill={color} lh={33} />
      {b.subLines.length > 0 && <Lines lines={b.subLines} x={cx} y={top + b.lines.length * 33 + 2} size={F.sub} weight={400} fill={theme.muted} lh={25} />}
    </>
  );
  const textH = b.lines.length * 33 + (b.subLines.length ? 2 + b.subLines.length * 25 : 0);
  const midTop = (h: number, y: number) => y + (h - textH) / 2 + 25;

  switch (n.shape) {
    case 'table': {
      return (
        <g>
          {shadow}
          {ringEl}
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={16} fill={card} stroke={stroke} strokeWidth={2} />
          <path d={`M ${b.x} ${b.y + 56} V ${b.y + 16} Q ${b.x} ${b.y} ${b.x + 16} ${b.y} H ${b.x + b.w - 16} Q ${b.x + b.w} ${b.y} ${b.x + b.w} ${b.y + 16} V ${b.y + 56} Z`} fill={c} />
          <text x={b.x + 22} y={b.y + 37} fontSize={F.title} fontWeight={700} fill="#fff">{n.label}</text>
          {n.cols.map((col, k) => {
            const y = b.y + 56 + k * 40;
            return (
              <g key={k}>
                {k % 2 === 1 && <rect x={b.x + 2} y={y} width={b.w - 4} height={40} fill={alpha(theme.fg, theme.dark ? 0.04 : 0.03)} />}
                {col.pk ? <KeyRound x={b.x + 14} y={y + 10} width={20} height={20} color="#E0A800" strokeWidth={2.4} /> : col.fk ? <Link2 x={b.x + 14} y={y + 10} width={20} height={20} color={PALETTE.blue} strokeWidth={2.4} /> : null}
                <text x={b.x + 44} y={y + 27} fontSize={F.col} fontWeight={col.pk ? 700 : 500} fill={theme.fg}>{col.name}</text>
                <text x={b.x + b.w - 16} y={y + 27} textAnchor="end" fontSize={F.col - 3} fontFamily={MONO} fill={theme.muted}>{col.type}</text>
              </g>
            );
          })}
        </g>
      );
    }
    case 'start':
    case 'end':
      return (
        <g>
          {ringEl}
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={b.h / 2} fill={c} />
          <Lines lines={b.lines} x={cx} y={midTop(b.h, b.y)} size={F.label} weight={700} fill="#fff" lh={33} />
        </g>
      );
    case 'decision': {
      const cy = b.y + b.h / 2;
      return (
        <g>
          {ring > 0 && <polygon points={`${cx},${b.y - 10} ${b.x + b.w + 14},${cy} ${cx},${b.y + b.h + 10} ${b.x - 14},${cy}`} fill="none" stroke={accent} strokeWidth={4} opacity={ring} />}
          <polygon points={`${cx},${b.y} ${b.x + b.w},${cy} ${cx},${b.y + b.h} ${b.x},${cy}`} fill={over(alpha(c, theme.dark ? 0.28 : 0.14), card)} stroke={c} strokeWidth={2.6} strokeLinejoin="round" />
          <Lines lines={b.lines} x={cx} y={cy - (b.lines.length * 33) / 2 + 24} size={F.label} weight={650} fill={theme.fg} lh={33} />
        </g>
      );
    }
    case 'io': {
      const k = 22;
      return (
        <g>
          {ringEl}
          <polygon points={`${b.x + k},${b.y} ${b.x + b.w},${b.y} ${b.x + b.w - k},${b.y + b.h} ${b.x},${b.y + b.h}`} fill={card} stroke={c} strokeWidth={2.4} strokeLinejoin="round" />
          {textBlock(midTop(b.h, b.y))}
        </g>
      );
    }
    case 'db': {
      const ry = 16;
      return (
        <g>
          {ringEl}
          <path d={`M ${b.x} ${b.y + ry} V ${b.y + b.h - ry} A ${b.w / 2} ${ry} 0 0 0 ${b.x + b.w} ${b.y + b.h - ry} V ${b.y + ry}`} fill={over(alpha(c, 0.12), card)} stroke={c} strokeWidth={2.4} />
          <ellipse cx={cx} cy={b.y + ry} rx={b.w / 2} ry={ry} fill={over(alpha(c, 0.25), card)} stroke={c} strokeWidth={2.4} />
          {textBlock(midTop(b.h - ry, b.y + ry))}
        </g>
      );
    }
    case 'note':
      return (
        <g>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={8} fill="#FFE58A" />
          <Lines lines={b.lines} x={b.x + 22} y={b.y + 38} size={F.note} weight={500} fill="#3B2F00" lh={30} anchor="start" />
        </g>
      );
    default: {
      const vertical = b.icon && n.shape !== 'box' && n.shape !== 'sub';
      if (vertical) {
        const tile = 76;
        return (
          <g>
            {shadow}
            {ringEl}
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={18} fill={card} stroke={stroke} strokeWidth={2} />
            <rect x={b.x} y={b.y} width={b.w} height={6} rx={3} fill={c} opacity={0.9} />
            <rect x={cx - tile / 2} y={b.y + 22} width={tile} height={tile} rx={18} fill={alpha(c, theme.dark ? 0.2 : 0.12)} />
            <AssetIcon name={n.asset} x={cx - 24} y={b.y + 22 + tile / 2 - 24} size={48} theme={theme} fallback={c} />
            {textBlock(b.y + 22 + tile + 14 + 24)}
          </g>
        );
      }
      const iconW = b.icon ? 52 : 0;
      return (
        <g>
          {shadow}
          {ringEl}
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={16} fill={card} stroke={n.shape === 'box' ? c : stroke} strokeWidth={n.shape === 'box' ? 2.4 : 2} />
          {n.shape === 'sub' && (
            <>
              <line x1={b.x + 16} y1={b.y} x2={b.x + 16} y2={b.y + b.h} stroke={c} strokeWidth={2.4} />
              <line x1={b.x + b.w - 16} y1={b.y} x2={b.x + b.w - 16} y2={b.y + b.h} stroke={c} strokeWidth={2.4} />
            </>
          )}
          {b.icon && <AssetIcon name={n.asset} x={b.x + 22} y={b.y + b.h / 2 - 18} size={36} theme={theme} fallback={c} />}
          <g transform={`translate(${iconW / 2} 0)`}>{textBlock(midTop(b.h, b.y))}</g>
        </g>
      );
    }
  }
}

function Sequence({ model, layout: L, tl, f, theme, accent, card, vb, still: props_still }: DiagramProps & { card: string; vb: VB }) {
  const S = L.seq!;
  const appearOp = (at: number) => clamp01((f - at) / 8);
  const cur = props_still ? -1 : (() => { let k = -1; tl.msgAt.forEach((t, i) => { if (f >= t) k = i; }); return k; })();
  return (
    <g>
      {model.blocks.map((b, i) => {
        const box = S.blocks[i];
        const at = tl.msgAt[b.from];
        if (!box || at == null || f < at - 6) return null;
        const tag = b.kind.toUpperCase();
        const tw = measure(tag, 18, 700) + 24;
        return (
          <g key={'b' + i} opacity={appearOp(at - 6)}>
            <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={12} fill={alpha(theme.fg, 0.03)} stroke={alpha(theme.fg, 0.35)} strokeWidth={1.8} />
            <path d={`M ${box.x} ${box.y + 12} Q ${box.x} ${box.y} ${box.x + 12} ${box.y} H ${box.x + tw} V ${box.y + 22} L ${box.x + tw - 10} ${box.y + 32} H ${box.x} Z`} fill={alpha(theme.fg, 0.75)} />
            <text x={box.x + 12} y={box.y + 23} fontSize={18} fontWeight={700} fill={theme.bg}>{tag}</text>
            {b.label && <text x={box.x + tw + 12} y={box.y + 24} fontSize={19} fontWeight={600} fill={theme.muted}>[{b.label}]</text>}
          </g>
        );
      })}
      {model.nodes.map((n) => {
        const c = S.cols[n.id];
        const at = tl.nodeAt[n.id] ?? 0;
        if (f < at) return null;
        return <line key={'l' + n.id} x1={c.cx} y1={S.headerH} x2={c.cx} y2={S.bottom} stroke={alpha(theme.fg, 0.3)} strokeWidth={2.2} strokeDasharray="8 8" opacity={appearOp(at)} />;
      })}
      {model.messages.map((m, k) => {
        const at = tl.msgAt[k];
        if (f < at) return null;
        const r = S.rows[k];
        const a = S.cols[m.from].cx, b = S.cols[m.to].cx;
        const y = r.y + r.h - 22;
        const draw = ease(f - at, 12);
        const isCur = k === cur;
        const col = isCur ? accent : theme.dark ? alpha(theme.fg, 0.7) : alpha(theme.fg, 0.62);
        const sw = isCur ? 3.6 : 2.6;
        const num = String(k + 1);
        if (r.self) {
          const w = 64, h = 34;
          const d = `M ${a} ${y - h} H ${a + w} V ${y} H ${a + 8}`;
          return (
            <g key={'m' + k}>
              <path d={d} stroke={col} strokeWidth={sw} fill="none" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} strokeLinejoin="round" />
              {draw > 0.9 && head({ x: a + 4, y }, { x: a + 20, y }, 15, col, m.dashed)}
              <g opacity={ease(f - at - 6, 8)}>
                {r.labelLines.map((t, i) => <text key={i} x={a + w + 14} y={y - h + 6 + i * 25} fontSize={F.edge} fontWeight={isCur ? 650 : 500} fill={isCur ? theme.fg : theme.muted}>{t}</text>)}
              </g>
            </g>
          );
        }
        const dir = b > a ? 1 : -1;
        const x2 = a + (b - a) * draw;
        const lw = Math.max(0, ...r.labelLines.map((t) => measure(t, F.edge, 650)));
        const bx = Math.max(Math.min(a, b) + 16, (a + b) / 2 - lw / 2 - 22);
        return (
          <g key={'m' + k}>
            {isCur && <line x1={a} y1={y} x2={x2} y2={y} stroke={alpha(accent, 0.22)} strokeWidth={14} strokeLinecap="round" />}
            <line x1={a} y1={y} x2={x2 - dir * 8} y2={y} stroke={col} strokeWidth={sw} strokeDasharray={m.dashed ? '10 8' : undefined} strokeLinecap="round" />
            {draw > 0.85 && head({ x: b - dir * 3, y }, { x: a, y }, 16, col, m.dashed)}
            <g opacity={ease(f - at - 5, 8)}>
              <circle cx={bx} cy={y - 21 - (r.labelLines.length - 1) * 25} r={13} fill={isCur ? accent : alpha(theme.fg, 0.15)} />
              <text x={bx} y={y - 15 - (r.labelLines.length - 1) * 25} textAnchor="middle" fontSize={15} fontWeight={700} fill={isCur ? '#fff' : theme.fg}>{num}</text>
              {r.labelLines.map((t, i) => (
                <text key={i} x={(a + b) / 2} y={y - 14 - (r.labelLines.length - 1 - i) * 25} textAnchor="middle" fontSize={F.edge} fontWeight={isCur ? 650 : 500} fill={isCur ? theme.fg : theme.muted}>{t}</text>
              ))}
            </g>
          </g>
        );
      })}
      {(() => {
        // once the headers stick, a band behind them hides what scrolled up
        const hMax = Math.max(...Object.values(S.cols).map((c) => c.h));
        const dy = Math.max(0, vb.y + 10 - (S.headerH - hMax));
        if (dy <= 0) return null;
        return <rect x={vb.x} y={vb.y} width={vb.w} height={S.headerH + dy - vb.y + 14} fill={theme.bg} opacity={Math.min(1, dy / 20)} />;
      })()}
      {model.nodes.map((n, i) => {
        const c = S.cols[n.id];
        const at = tl.nodeAt[n.id] ?? 0;
        if (f < at) return null;
        const col = nodeColor(n, i, accent);
        const asset = !!assetFor(n.asset);
        const x = c.cx - c.w / 2;
        // headers stay in view while the camera follows the messages down
        const dy = Math.max(0, vb.y + 10 - (S.headerH - c.h));
        const active = cur >= 0 && (model.messages[cur].from === n.id || model.messages[cur].to === n.id);
        return (
          <g key={n.id} opacity={appearOp(at)} transform={`translate(0 ${dy})`}>
            <rect x={x} y={S.headerH - c.h} width={c.w} height={c.h} rx={16} fill={card} stroke={active ? accent : theme.cardBorder} strokeWidth={active ? 3 : 2} />
            <rect x={x} y={S.headerH - c.h} width={c.w} height={6} rx={3} fill={col} />
            {asset && <AssetIcon name={n.asset} x={c.cx - 22} y={S.headerH - c.h + 18} size={44} theme={theme} fallback={col} />}
            <Lines lines={c.lines} x={c.cx} y={S.headerH - c.h + (asset ? 64 : 0) + 42} size={F.label} weight={650} fill={theme.fg} lh={33} />
          </g>
        );
      })}
    </g>
  );
}

function CodeWalk({ model, layout: L, tl, f, fps, theme, accent, card }: DiagramProps & { card: string }) {
  const C = L.code!;
  const op = clamp01(f / 10);
  const { k } = stepAt(tl, f);
  const step = k >= 0 ? tl.steps[k] : undefined;
  const prev = k > 0 ? tl.steps[k - 1] : undefined;
  const sp = step ? ease(f - step.start, fps * 0.45) : 0;
  const firstLine = (s?: TStep) => (s && s.lines.length ? Math.min(...s.lines.map((r) => r[0])) : 1);
  const lastLine = (s?: TStep) => (s && s.lines.length ? Math.max(...s.lines.map((r) => r[1])) : 1);
  // scroll so the highlighted lines are in view
  const total = C.lines.length;
  const scrollFor = (s?: TStep) => {
    if (total <= C.visible) return 0;
    const a = firstLine(s), b = lastLine(s);
    const mid = (a + b) / 2;
    return Math.max(0, Math.min(total - C.visible, Math.round(mid - C.visible / 2)));
  };
  const scroll = scrollFor(prev) + (scrollFor(step) - scrollFor(prev)) * sp;
  const top = C.code.y + 70;
  const lineY = (n: number) => top + (n - 1 - scroll) * C.lineH;
  const hl = (s?: TStep) => (s?.lines.length ? s.lines : null);
  const band = (() => {
    const cur = hl(step);
    if (!cur) return null;
    const p = hl(prev) ?? cur;
    return cur.map((r, i) => {
      const pr = p[Math.min(i, p.length - 1)];
      const y0 = lineY(pr[0]) + (lineY(r[0]) - lineY(pr[0])) * sp;
      const y1 = lineY(pr[1] + 1) + (lineY(r[1] + 1) - lineY(pr[1] + 1)) * sp;
      return { y: y0, h: y1 - y0 };
    });
  })();
  const inHl = (n: number) => !!hl(step)?.some((r) => n >= r[0] && n <= r[1]);
  const clipId = 'code-clip';
  const numW = String(total).length * C.size * 0.6 + 34;
  const noteText = step ? [step.say, ...step.notes.map((n) => n.text)].filter(Boolean).join('\n') : '';
  const noteLines = wrap(noteText, C.note.w - 70, 27, 500, 12);
  const textOp = step ? ease(f - step.start, 10) : 0;
  const changed = (key: string) => step?.vars && prev?.vars ? prev.vars[key] !== step.vars[key] : !!step?.vars && k === 0;
  return (
    <g opacity={op}>
      <rect x={C.code.x} y={C.code.y} width={C.code.w} height={C.code.h} rx={20} fill={theme.codeBg} />
      {['#FF5F57', '#FEBC2E', '#28C840'].map((c, i) => <circle key={c} cx={C.code.x + 30 + i * 26} cy={C.code.y + 30} r={8} fill={c} />)}
      {model.code.file && <text x={C.code.x + C.code.w / 2} y={C.code.y + 37} textAnchor="middle" fontSize={19} fontFamily={MONO} fill="#8B93A7">{model.code.file}</text>}
      <clipPath id={clipId}><rect x={C.code.x} y={top - 8} width={C.code.w} height={C.visible * C.lineH + 12} /></clipPath>
      <g clipPath={`url(#${clipId})`}>
        {band?.map((b, i) => (
          <g key={i}>
            <rect x={C.code.x} y={b.y} width={C.code.w} height={b.h} fill={alpha(accent, 0.2)} />
            <rect x={C.code.x} y={b.y} width={5} height={b.h} fill={accent} />
          </g>
        ))}
        {C.lines.map((line, i) => {
          const n = i + 1;
          const y = lineY(n);
          if (y < top - C.lineH * 2 || y > top + (C.visible + 1) * C.lineH) return null;
          const dim = band && !inHl(n) ? 0.42 : 1;
          return (
            <g key={i} opacity={dim}>
              <text x={C.code.x + numW - 14} y={y + C.lineH * 0.7} textAnchor="end" fontSize={C.size - 3} fontFamily={MONO} fill="#5C6479">{n}</text>
              <text x={C.code.x + numW + 6} y={y + C.lineH * 0.7} fontSize={C.size} fontFamily={MONO} xmlSpace="preserve" style={{ whiteSpace: 'pre' }}>
                {tokenize(line).map((t, j) => <tspan key={j} fill={COLORS[t.kind]}>{t.text}</tspan>)}
              </text>
            </g>
          );
        })}
      </g>
      <rect x={C.note.x} y={C.note.y} width={C.note.w} height={C.note.h} rx={20} fill={card} stroke={theme.cardBorder} strokeWidth={2} />
      {step && (
        <g opacity={textOp}>
          <rect x={C.note.x + 30} y={C.note.y + 28} width={measure(`ขั้นที่ ${k + 1}/${tl.steps.length}`, 19, 700) + 28} height={34} rx={17} fill={accent} />
          <text x={C.note.x + 44} y={C.note.y + 51} fontSize={19} fontWeight={700} fill="#fff">ขั้นที่ {k + 1}/{tl.steps.length}</text>
          {step.title && <text x={C.note.x + 32} y={C.note.y + 104} fontSize={30} fontWeight={700} fill={theme.fg}>{step.title}</text>}
          <Lines lines={noteLines} x={C.note.x + 32} y={C.note.y + (step.title ? 150 : 110)} size={27} weight={500} fill={theme.fg} lh={40} anchor="start" />
        </g>
      )}
      {C.vars && (
        <g>
          <rect x={C.vars.x} y={C.vars.y} width={C.vars.w} height={C.vars.h} rx={20} fill={card} stroke={theme.cardBorder} strokeWidth={2} />
          <text x={C.vars.x + 30} y={C.vars.y + 44} fontSize={20} fontWeight={700} fill={theme.muted}>ค่าตัวแปร</text>
          {Object.entries(step?.vars ?? {}).slice(0, Math.floor((C.vars.h - 70) / 44)).map(([key, v], i) => {
            const y = C.vars!.y + 66 + i * 44;
            const flash = changed(key) ? 1 - ease(f - (step?.start ?? 0) - 8, fps * 0.9) : 0;
            return (
              <g key={key}>
                <rect x={C.vars!.x + 20} y={y} width={C.vars!.w - 40} height={38} rx={10} fill={alpha(accent, 0.08 + flash * 0.3)} />
                <text x={C.vars!.x + 36} y={y + 27} fontSize={21} fontFamily={MONO} fill={theme.fg}>{key}</text>
                <text x={C.vars!.x + C.vars!.w - 36} y={y + 27} textAnchor="end" fontSize={21} fontFamily={MONO} fontWeight={700} fill={changed(key) ? accent : theme.fg}>{v.length > 28 ? v.slice(0, 27) + '…' : v}</text>
              </g>
            );
          })}
        </g>
      )}
    </g>
  );
}
