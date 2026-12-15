// Arrows between elements (drawn on, optional flowing dots) and packets that travel along them.
import React from 'react';
import { Easing, interpolate } from 'remotion';
import { find, type El } from './normalize';
import { useScene, ramp, Rich, type ElProps } from './parts';
import { iconFor } from './icons';
import { alpha } from './theme';

type Pt = { x: number; y: number };

/** Where a ray from the element's centre towards `dir` leaves its outline. */
function edge(e: El, dir: Pt, pad: number): Pt {
  const len = Math.hypot(dir.x, dir.y) || 1;
  const dx = dir.x / len, dy = dir.y / len;
  let w = e.w / 2, h = e.h / 2;
  if (e.type === 'character') { w *= 0.55; h *= 0.85; }
  const shape = String(e.p.shape ?? '').toLowerCase();
  let t: number;
  if (shape === 'circle' || e.type === 'icon' || e.type === 'emoji') {
    t = Math.min(w, h) * (e.type === 'node' ? 1 : 0.62);
  } else {
    t = Math.min(Math.abs(dx) > 1e-6 ? w / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? h / Math.abs(dy) : Infinity);
  }
  return { x: e.x + dx * (t + pad), y: e.y + dy * (t + pad) };
}

export type Geo = { s: Pt; c: Pt; e: Pt; len: number };

export function geometry(a: El, b: El, bend: number, pad: number): Geo {
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const d = { x: b.x - a.x, y: b.y - a.y };
  const L = Math.hypot(d.x, d.y) || 1;
  const c = { x: mid.x - (d.y / L) * bend * L, y: mid.y + (d.x / L) * bend * L };
  const s = edge(a, { x: c.x - a.x, y: c.y - a.y }, pad);
  const e = edge(b, { x: c.x - b.x, y: c.y - b.y }, pad);
  let len = 0;
  let prev = s;
  for (let i = 1; i <= 24; i++) {
    const q = at({ s, c, e, len: 0 }, i / 24);
    len += Math.hypot(q.x - prev.x, q.y - prev.y);
    prev = q;
  }
  return { s, c, e, len };
}

export function at(g: Geo, t: number): Pt {
  const k = 1 - t;
  return { x: k * k * g.s.x + 2 * k * t * g.c.x + t * t * g.e.x, y: k * k * g.s.y + 2 * k * t * g.c.y + t * t * g.e.y };
}

function tangent(g: Geo, t: number): number {
  const dx = 2 * (1 - t) * (g.c.x - g.s.x) + 2 * t * (g.e.x - g.c.x);
  const dy = 2 * (1 - t) * (g.c.y - g.s.y) + 2 * t * (g.e.y - g.c.y);
  return Math.atan2(dy, dx);
}

function bendFor(e: El, all: El[]): number {
  if (e.p.bend != null && isFinite(+e.p.bend)) return Math.max(-0.6, Math.min(0.6, +e.p.bend));
  // two arrows between the same pair in opposite directions: curve both so they don't overlap
  const back = all.find((o) => o !== e && (o.type === 'arrow') && o.p._from === e.p._to && o.p._to === e.p._from);
  return back ? 0.16 : 0;
}

export function Arrow({ e, t }: ElProps) {
  const { m, s, fps } = useScene();
  const u = m.u;
  const a = find(s.els, e.p._from)!;
  const b = find(s.els, e.p._to)!;
  const g = geometry(a, b, bendFor(e, s.els), 14 * u);
  const draw = e.enter === 'draw' ? ramp(t, fps * 0.6) : 1;
  const col = e.p.color ? e.color : m.theme.line;
  const sw = 5 * u * Math.max(0.6, Math.min(1.6, Number(e.p.thickness ?? 1)));
  const dashed = String(e.p.style ?? '').toLowerCase() === 'dashed';
  const d = `M ${g.s.x} ${g.s.y} Q ${g.c.x} ${g.c.y} ${g.e.x} ${g.e.y}`;
  const head = (p: Pt, ang: number) => {
    const L = 20 * u, W = 12 * u;
    const p1 = { x: p.x - Math.cos(ang) * L + Math.sin(ang) * W, y: p.y - Math.sin(ang) * L - Math.cos(ang) * W };
    const p2 = { x: p.x - Math.cos(ang) * L - Math.sin(ang) * W, y: p.y - Math.sin(ang) * L + Math.cos(ang) * W };
    return <polygon points={`${p.x},${p.y} ${p1.x},${p1.y} ${p2.x},${p2.y}`} fill={col} />;
  };
  const headOp = interpolate(draw, [0.85, 1], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const maskId = `m-${s.index}-${e.i}`;
  const flow = e.p.flow === true || e.p.flow === 'true' || e.p.animated === true;
  const dots = flow && draw >= 1 ? [0, 1, 2].map((k) => at(g, ((t / fps) * 0.55 + k / 3) % 1)) : [];
  // short arrows: lift the label above the line so it doesn't cover it
  const mid0 = at(g, 0.5);
  const ang = tangent(g, 0.5);
  const lift = g.len < 420 * u ? 34 * u : 0;
  const mid = { x: mid0.x + Math.sin(ang) * lift * (Math.cos(ang) >= 0 ? 1 : -1), y: mid0.y - Math.abs(Math.cos(ang)) * lift };
  const label = e.p.label ?? e.p.text;
  return (
    <>
      <svg width={m.W} height={m.H} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
        {dashed && (
          <mask id={maskId} maskUnits="userSpaceOnUse">
            <path d={d} stroke="#fff" strokeWidth={sw * 3} fill="none" strokeDasharray={g.len} strokeDashoffset={g.len * (1 - draw)} />
          </mask>
        )}
        <path
          d={d}
          stroke={col}
          strokeWidth={sw}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={dashed ? `${16 * u} ${12 * u}` : g.len}
          strokeDashoffset={dashed ? 0 : g.len * (1 - draw)}
          mask={dashed ? `url(#${maskId})` : undefined}
        />
        <g opacity={headOp}>
          {head(g.e, tangent(g, 1))}
          {(e.p.both === true || e.p.bidirectional === true) && head(g.s, tangent(g, 0) + Math.PI)}
        </g>
        {dots.map((p, k) => (
          <circle key={k} cx={p.x} cy={p.y} r={8 * u} fill={e.p.color ? e.color : m.accent} stroke={m.theme.card} strokeWidth={3 * u} />
        ))}
      </svg>
      {label && draw > 0.5 && (
        <div
          style={{
            position: 'absolute',
            left: mid.x,
            top: mid.y,
            transform: `translate(-50%, -50%) scale(${interpolate(draw, [0.5, 1], [0.6, 1], { extrapolateRight: 'clamp' })})`,
            background: m.theme.card,
            color: m.theme.fg,
            border: `${2 * u}px solid ${m.theme.cardBorder}`,
            borderRadius: 999,
            padding: `${6 * u}px ${18 * u}px`,
            fontSize: 26 * u,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            opacity: interpolate(draw, [0.5, 0.9], [0, 1], { extrapolateRight: 'clamp' }),
            boxShadow: m.theme.shadow === 'none' ? undefined : `0 ${3 * u}px ${10 * u}px rgba(0,0,0,0.08)`,
          }}
        >
          <Rich text={String(label)} accent={m.accent} />
        </div>
      )}
    </>
  );
}

export function Packet({ e, t }: ElProps) {
  const { m, s, fps } = useScene();
  const u = m.u;
  const a = find(s.els, e.p._from)!;
  const b = find(s.els, e.p._to)!;
  const route = s.els.find((o) => o.type === 'arrow' && o.p._from === a.id && o.p._to === b.id);
  const g = geometry(a, b, route ? bendFor(route, s.els) : 0, 0);
  const dur = Math.max(6, e.done);
  const k = interpolate(t, [0, dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
  const stay = e.p.stay === true;
  if (t > dur + 6 && !stay) return null;
  const fade = stay ? 1 : interpolate(t, [dur, dur + 6], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const p = at(g, k);
  const Icon = iconFor(e.p.icon);
  const label = e.p.label ?? e.p.text;
  const col = e.color;
  return (
    <div
      style={{
        position: 'absolute',
        left: p.x,
        top: p.y,
        transform: `translate(-50%, -50%) scale(${interpolate(t, [0, 6], [0.4, 1], { extrapolateRight: 'clamp' })})`,
        opacity: fade,
        display: 'flex',
        alignItems: 'center',
        gap: 8 * u,
        background: col,
        color: '#fff',
        borderRadius: 999,
        padding: label ? `${8 * u}px ${18 * u}px` : 10 * u,
        fontSize: 26 * u,
        fontWeight: 700,
        whiteSpace: 'nowrap',
        boxShadow: `0 ${6 * u}px ${18 * u}px ${alpha(col, 0.45)}`,
        zIndex: 4,
      }}
    >
      {e.p.emoji ? <span style={{ fontSize: 32 * u, lineHeight: 1 }}>{e.p.emoji}</span> : Icon ? <Icon size={30 * u} color="#fff" strokeWidth={2.4} /> : !label ? <span style={{ width: 14 * u, height: 14 * u, borderRadius: 99, background: '#fff', display: 'block' }} /> : null}
      {label && <span>{String(label)}</span>}
    </div>
  );
}
