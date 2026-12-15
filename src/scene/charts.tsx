// Bar, line and pie charts that grow in.
import React from 'react';
import { useScene, ramp, type ElProps } from './parts';
import { alpha, color as pal, PALETTE, PALETTE_ORDER } from './theme';

const arr = (v: unknown): any[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const n = (v: unknown) => (typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '')) || 0);

function points(p: any): { label: string; value: number; color?: string }[] {
  const data = arr(p.data ?? p.items ?? p.values);
  const labels = arr(p.labels);
  return data.map((d, k) =>
    typeof d === 'object' && d
      ? { label: String(d.label ?? d.name ?? labels[k] ?? ''), value: n(d.value ?? d.y ?? d.v), color: d.color }
      : { label: String(labels[k] ?? ''), value: n(d) },
  );
}

function short(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(a >= 1e10 ? 0 : 1) + 'B';
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
  if (a >= 1e4) return (v / 1e3).toFixed(0) + 'k';
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  for (const k of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (k * e >= v) return k * e;
  return 10 * e;
}

function Frame({ children, title }: { children: React.ReactNode; title?: string }) {
  const { m } = useScene();
  const u = m.u;
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap: 14 * u }}>
      {title && <div style={{ fontSize: 34 * u, fontWeight: 700, color: m.theme.fg }}>{title}</div>}
      <div style={{ position: 'relative', flex: 1 }}>{children}</div>
    </div>
  );
}

export function Bar({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const u = m.u;
  const pts = points(e.p);
  const max = niceMax(Math.max(n(e.p.max), ...pts.map((d) => d.value), 0));
  const unit = String(e.p.unit ?? '');
  const prefix = String(e.p.prefix ?? '');
  const horizontal = e.p.horizontal === true || (pts.length > 0 && pts.some((d) => d.label.length > 12)) || m.W < m.H;
  const each = Math.round(fps * Number(e.p.interval ?? 0.18));
  const hl = new Set(arr(e.p.highlight).map((x) => String(x)));
  const colFor = (d: any, k: number) => (d.color ? pal(d.color) : e.p.colors === 'many' || e.p.multicolor ? PALETTE[PALETTE_ORDER[k % PALETTE_ORDER.length]] : e.color);
  return (
    <Frame title={e.p.title}>
      {horizontal ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-around' }}>
          {pts.map((d, k) => {
            const p = ramp(t, fps * 0.9, k * each);
            const c = colFor(d, k);
            const strong = hl.has(d.label) || hl.has(String(k + 1));
            return (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 18 * u }}>
                <div style={{ width: '28%', textAlign: 'right', fontSize: 28 * u, color: m.theme.fg, fontWeight: strong ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.label}</div>
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 14 * u }}>
                  <div style={{ width: `${(d.value / max) * 82 * p}%`, height: 44 * u, borderRadius: 12 * u, background: strong || hl.size === 0 ? c : alpha(c, 0.4) }} />
                  <div style={{ fontSize: 28 * u, fontWeight: 700, color: m.theme.fg, opacity: p, fontVariantNumeric: 'tabular-nums' }}>{prefix}{short(d.value * p)}{unit}</div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end', gap: `${Math.max(2, 10 - pts.length)}%`, borderBottom: `${3 * u}px solid ${alpha(m.theme.fg, 0.25)}`, padding: `0 ${3}%` }}>
            {pts.map((d, k) => {
              const p = ramp(t, fps * 0.9, k * each);
              const c = colFor(d, k);
              const strong = hl.has(d.label) || hl.has(String(k + 1));
              return (
                <div key={k} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 10 * u }}>
                  <div style={{ fontSize: 28 * u, fontWeight: 700, color: m.theme.fg, opacity: p, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{prefix}{short(d.value * p)}{unit}</div>
                  <div style={{ width: '100%', height: `${(d.value / max) * 84 * p}%`, borderRadius: `${14 * u}px ${14 * u}px 0 0`, background: strong || hl.size === 0 ? c : alpha(c, 0.4) }} />
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: `${Math.max(2, 10 - pts.length)}%`, padding: `${12 * u}px 3% 0` }}>
            {pts.map((d, k) => (
              <div key={k} style={{ flex: 1, textAlign: 'center', fontSize: 26 * u, color: m.theme.muted, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.label}</div>
            ))}
          </div>
        </div>
      )}
    </Frame>
  );
}

export function Line({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const u = m.u;
  let series = arr(e.p.series).map((sr: any, k: number) => ({
    name: String(sr?.name ?? sr?.label ?? ''),
    values: arr(sr?.values ?? sr?.data).map(n),
    color: sr?.color ? pal(sr.color) : k === 0 ? e.color : PALETTE[PALETTE_ORDER[(k + 1) % PALETTE_ORDER.length]],
  }));
  let labels = arr(e.p.labels).map(String);
  if (!series.length) {
    const pts = points(e.p);
    series = [{ name: '', values: pts.map((d) => d.value), color: e.color }];
    if (!labels.length) labels = pts.map((d) => d.label);
  }
  const count = Math.max(2, ...series.map((sr) => sr.values.length));
  const all = series.flatMap((sr) => sr.values);
  const lo = Math.min(0, ...all);
  const hi = niceMax(Math.max(...all, 1));
  const W = e.w, H = e.h - (e.p.title ? 50 * u : 0);
  const padL = 90 * u, padB = 60 * u, padT = 20 * u, padR = 30 * u;
  const x = (k: number) => padL + (k / (count - 1)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const p = ramp(t, fps * 1.6);
  return (
    <Frame title={e.p.title}>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        {[0, 0.25, 0.5, 0.75, 1].map((g) => {
          const v = lo + (hi - lo) * g;
          return (
            <g key={g}>
              <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke={alpha(m.theme.fg, g === 0 ? 0.3 : 0.08)} strokeWidth={2 * u} />
              <text x={padL - 16 * u} y={y(v) + 9 * u} textAnchor="end" fontSize={24 * u} fill={m.theme.muted}>{short(v)}</text>
            </g>
          );
        })}
        {labels.slice(0, count).map((l, k) => (
          <text key={k} x={x(k)} y={H - padB + 40 * u} textAnchor="middle" fontSize={24 * u} fill={m.theme.muted} fontWeight={600}>{l}</text>
        ))}
        {series.map((sr, si) => {
          const pts = sr.values.map((v, k) => [x(k), y(v)]);
          const d = pts.map((q, k) => `${k ? 'L' : 'M'} ${q[0]} ${q[1]}`).join(' ');
          let len = 0;
          for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
          const area = `${d} L ${pts[pts.length - 1]?.[0] ?? 0} ${y(lo)} L ${pts[0]?.[0] ?? 0} ${y(lo)} Z`;
          return (
            <g key={si}>
              {series.length === 1 && <path d={area} fill={alpha(sr.color, 0.12 * p)} />}
              <path d={d} fill="none" stroke={sr.color} strokeWidth={6 * u} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - p)} />
              {pts.map((q, k) => (k / Math.max(1, pts.length - 1) <= p + 0.001 ? <circle key={k} cx={q[0]} cy={q[1]} r={9 * u} fill={m.theme.card} stroke={sr.color} strokeWidth={5 * u} /> : null))}
              {p >= 1 && e.p.show_last !== false && pts.length > 0 && (
                <text x={pts[pts.length - 1][0]} y={pts[pts.length - 1][1] - 22 * u} textAnchor="middle" fontSize={28 * u} fontWeight={700} fill={sr.color}>{String(e.p.prefix ?? '')}{short(sr.values[sr.values.length - 1])}{String(e.p.unit ?? '')}</text>
              )}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && (
        <div style={{ position: 'absolute', right: 0, top: -6 * u, display: 'flex', gap: 22 * u, fontSize: 24 * u, color: m.theme.fg }}>
          {series.map((sr, k) => (
            <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8 * u }}>
              <span style={{ width: 18 * u, height: 18 * u, borderRadius: 99, background: sr.color }} />
              {sr.name}
            </div>
          ))}
        </div>
      )}
    </Frame>
  );
}

export function Pie({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const u = m.u;
  const pts = points(e.p);
  const total = pts.reduce((a, d) => a + Math.max(0, d.value), 0) || 1;
  const p = ramp(t, fps * 1.4);
  const vertical = m.W < m.H;
  const R = Math.min(vertical ? e.w * 0.36 : e.h * 0.44, vertical ? e.h * 0.3 : e.w * 0.26);
  const r = e.p.donut === false ? 0 : R * 0.58;
  let a0 = -Math.PI / 2;
  const arc = (a: number, b: number, rad: number) => [Math.cos(a) * rad, Math.sin(a) * rad, Math.cos(b) * rad, Math.sin(b) * rad];
  return (
    <Frame title={e.p.title}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: vertical ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: 50 * u }}>
        <svg width={R * 2 + 10} height={R * 2 + 10} viewBox={`${-R - 5} ${-R - 5} ${R * 2 + 10} ${R * 2 + 10}`} style={{ flex: 'none' }}>
          {pts.map((d, k) => {
            const frac = (Math.max(0, d.value) / total) * p;
            const a1 = a0 + frac * Math.PI * 2;
            const [x0, y0, x1, y1] = arc(a0, a1, R);
            const [ix0, iy0, ix1, iy1] = arc(a0, a1, r);
            const large = a1 - a0 > Math.PI ? 1 : 0;
            const c = d.color ? pal(d.color) : PALETTE[PALETTE_ORDER[k % PALETTE_ORDER.length]];
            const path = r > 0
              ? `M ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1} L ${ix1} ${iy1} A ${r} ${r} 0 ${large} 0 ${ix0} ${iy0} Z`
              : `M 0 0 L ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1} Z`;
            a0 = a1;
            return frac > 0 ? <path key={k} d={path} fill={c} stroke={m.theme.card} strokeWidth={4 * u} /> : null;
          })}
          {r > 0 && (e.p.center ?? e.p.label) && (
            <text x={0} y={12 * u} textAnchor="middle" fontSize={40 * u} fontWeight={700} fill={m.theme.fg}>{String(e.p.center ?? e.p.label)}</text>
          )}
        </svg>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 * u }}>
          {pts.map((d, k) => {
            const c = d.color ? pal(d.color) : PALETTE[PALETTE_ORDER[k % PALETTE_ORDER.length]];
            return (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 14 * u, fontSize: 30 * u, color: m.theme.fg, opacity: ramp(t, fps * 0.4, k * 5) }}>
                <span style={{ width: 24 * u, height: 24 * u, borderRadius: 7 * u, background: c, flex: 'none' }} />
                <span style={{ fontWeight: 600 }}>{d.label}</span>
                <span style={{ color: m.theme.muted, fontVariantNumeric: 'tabular-nums' }}>{Math.round((Math.max(0, d.value) / total) * 100)}%</span>
              </div>
            );
          })}
        </div>
      </div>
    </Frame>
  );
}
