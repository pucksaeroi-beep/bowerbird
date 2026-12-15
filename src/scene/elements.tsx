// Renderers for the box-like elements. Each fills its own absolutely positioned box (e.w × e.h).
import React from 'react';
import { interpolate } from 'remotion';
import { useScene, ramp, pop, Rich, plain, type ElProps } from './parts';
import { iconFor } from './icons';
import { alpha, color as pal, tint, FONT } from './theme';

const arr = (v: unknown): any[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const s = (v: unknown) => (v == null ? '' : String(v));

function useTile() {
  const { m } = useScene();
  return (c: string) => (m.theme.dark ? alpha(c, 0.22) : tint(c, 0.84));
}

function cardStyle(m: ReturnType<typeof useScene>['m'], radius: number, accent?: string): React.CSSProperties {
  const u = m.u;
  const paper = m.theme.name === 'paper';
  const bp = m.theme.name === 'blueprint';
  return {
    background: m.theme.card,
    border: `${(paper ? 3 : 2) * u}px ${bp ? 'dashed' : 'solid'} ${accent && !paper && !bp ? alpha(accent, 0.35) : m.theme.cardBorder}`,
    borderRadius: radius,
    boxShadow: m.theme.shadow === 'none' ? undefined : paper ? `${5 * u}px ${6 * u}px 0 ${m.theme.cardBorder}` : m.theme.shadow,
  };
}

export function Title({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const u = m.u * Math.min(1.4, e.scale);
  const sub = e.p.sub ?? e.p.subtitle;
  const line = ramp(t, fps * 0.7, fps * 0.25);
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 18 * u }}>
      {e.p.kicker && (
        <div style={{ fontSize: 30 * u, fontWeight: 600, letterSpacing: 2 * u, color: m.accent, textTransform: 'uppercase' }}>{s(e.p.kicker)}</div>
      )}
      <div style={{ fontSize: (m.W < m.H ? 84 : 100) * u, fontWeight: 700, lineHeight: 1.15, color: m.theme.fg, letterSpacing: -1 * u }}>
        <Rich text={s(e.p.text ?? e.p.title ?? e.p.label)} accent={m.accent} />
      </div>
      <div style={{ width: 160 * u * line, height: 10 * u, borderRadius: 99, background: m.accent }} />
      {sub && <div style={{ fontSize: 44 * u, color: m.theme.muted, lineHeight: 1.35, maxWidth: '90%' }}><Rich text={s(sub)} accent={m.accent} /></div>}
    </div>
  );
}

export function Text({ e }: ElProps) {
  const { m } = useScene();
  const u = m.u;
  const map: Record<string, number> = { s: 38, small: 38, m: 50, medium: 50, l: 66, large: 66, xl: 92 };
  const size = (typeof e.p.size === 'number' ? e.p.size : map[s(e.p.size).toLowerCase()] ?? 50) * u;
  const align = (['left', 'right', 'center'].includes(s(e.p.align)) ? s(e.p.align) : 'center') as any;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
        textAlign: align,
        fontSize: size,
        fontWeight: e.p.bold ? 700 : 500,
        lineHeight: 1.45,
        color: e.p.color ? e.color : m.theme.fg,
        whiteSpace: 'pre-wrap',
      }}
    >
      <div>
        <Rich text={s(e.p.text ?? e.p.label)} accent={m.accent} />
      </div>
    </div>
  );
}

export function Node({ e }: ElProps) {
  const { m } = useScene();
  const tile = useTile();
  const u = m.u;
  const k = Math.max(0.55, Math.min(1.6, e.scale));
  const shape = s(e.p.shape).toLowerCase();
  const Icon = iconFor(e.p.icon);
  const label = s(e.p.label ?? e.p.text ?? e.p.title ?? e.p.name);
  const sub = e.p.sub ?? e.p.subtitle ?? e.p.desc ?? e.p.description;
  const pill = shape === 'pill';
  const graphic = e.p.emoji ? (
    <div style={{ fontSize: (pill ? 48 : 66) * u * k, lineHeight: 1 }}>{s(e.p.emoji)}</div>
  ) : Icon ? (
    <div style={{ width: (pill ? 64 : 96) * u * k, height: (pill ? 64 : 96) * u * k, borderRadius: 24 * u * k, background: tile(e.color), display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
      <Icon size={(pill ? 36 : 56) * u * k} color={e.color} strokeWidth={2.1} />
    </div>
  ) : null;
  const text = (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: pill ? 'flex-start' : 'center', gap: 4 * u }}>
      <div style={{ fontSize: 38 * u * k, fontWeight: 700, lineHeight: 1.2, color: m.theme.fg, textAlign: pill ? 'left' : 'center' }}>
        <Rich text={label} accent={e.color} />
      </div>
      {sub && <div style={{ fontSize: 24 * u * k, color: m.theme.muted, lineHeight: 1.3, textAlign: pill ? 'left' : 'center' }}>{s(sub)}</div>}
    </div>
  );
  const inner = (
    <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: pill ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: (pill ? 16 : 10) * u * k, padding: 16 * u * k, width: '100%', height: '100%', boxSizing: 'border-box' }}>
      {graphic}
      {text}
    </div>
  );
  if (shape === 'diamond' || shape === 'cylinder' || shape === 'cloud') {
    const sw = 3 * u;
    const fill = m.theme.card;
    const stroke = m.theme.name === 'paper' ? m.theme.cardBorder : alpha(e.color, 0.7);
    const W = e.w, H = e.h;
    const path =
      shape === 'diamond' ? <polygon points={`${W / 2},${sw} ${W - sw},${H / 2} ${W / 2},${H - sw} ${sw},${H / 2}`} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" /> :
      shape === 'cylinder' ? (
        <g fill={fill} stroke={stroke} strokeWidth={sw}>
          <path d={`M ${sw} ${H * 0.14} L ${sw} ${H * 0.86} A ${W / 2 - sw} ${H * 0.13} 0 0 0 ${W - sw} ${H * 0.86} L ${W - sw} ${H * 0.14}`} />
          <ellipse cx={W / 2} cy={H * 0.14} rx={W / 2 - sw} ry={H * 0.13} />
        </g>
      ) : (
        <path
          d={`M ${W * 0.25} ${H * 0.85} C ${W * 0.02} ${H * 0.85} ${W * 0.02} ${H * 0.45} ${W * 0.22} ${H * 0.45} C ${W * 0.2} ${H * 0.12} ${W * 0.55} ${H * 0.05} ${W * 0.62} ${H * 0.3} C ${W * 0.75} ${H * 0.12} ${W * 0.98} ${H * 0.3} ${W * 0.85} ${H * 0.52} C ${W * 1.02} ${H * 0.6} ${W * 0.95} ${H * 0.88} ${W * 0.75} ${H * 0.85} Z`}
          fill={fill}
          stroke={stroke}
          strokeWidth={sw}
        />
      );
    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        <svg width={W} height={H} style={{ position: 'absolute', inset: 0, overflow: 'visible', filter: m.theme.shadow === 'none' ? undefined : 'drop-shadow(0 8px 16px rgba(0,0,0,0.10))' }}>{path}</svg>
        <div style={{ position: 'absolute', inset: shape === 'diamond' ? `${H * 0.18}px ${W * 0.18}px` : shape === 'cylinder' ? `${H * 0.22}px 0 0 0` : `${H * 0.22}px ${W * 0.12}px ${H * 0.1}px` }}>{inner}</div>
      </div>
    );
  }
  return (
    <div style={{ position: 'absolute', inset: 0, ...cardStyle(m, shape === 'circle' || pill ? 999 : 28 * u * k, e.color) }}>
      {e.p.badge && (
        <div style={{ position: 'absolute', top: -16 * u, right: -12 * u, zIndex: 2, background: e.color, color: '#fff', fontSize: 22 * u, fontWeight: 700, padding: `${4 * u}px ${14 * u}px`, borderRadius: 99 }}>{s(e.p.badge)}</div>
      )}
      {inner}
    </div>
  );
}

export function IconEl({ e }: ElProps) {
  const { m } = useScene();
  const tile = useTile();
  const u = m.u;
  const Icon = iconFor(e.p.name ?? e.p.icon) ?? iconFor('sparkles')!;
  const label = e.p.label ?? e.p.text;
  const d = Math.min(e.w, e.h - (label ? 50 * u * e.scale : 0));
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 * u }}>
      <div style={{ width: d, height: d, borderRadius: 999, background: tile(e.color), display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
        <Icon size={d * 0.52} color={e.color} strokeWidth={2} />
      </div>
      {label && <div style={{ fontSize: 30 * u * Math.max(0.7, e.scale), fontWeight: 600, color: m.theme.fg, textAlign: 'center', whiteSpace: 'nowrap' }}>{s(label)}</div>}
    </div>
  );
}

export function Emoji({ e }: ElProps) {
  const { m } = useScene();
  const u = m.u;
  const label = e.p.label ?? e.p.text;
  const d = Math.min(e.w, e.h - (label ? 50 * u * e.scale : 0));
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 * u }}>
      <div style={{ fontSize: d * 0.82, lineHeight: 1 }}>{s(e.p.char ?? e.p.emoji ?? e.p.name ?? '✨')}</div>
      {label && <div style={{ fontSize: 30 * u * Math.max(0.7, e.scale), fontWeight: 600, color: m.theme.fg, textAlign: 'center', whiteSpace: 'nowrap' }}>{s(label)}</div>}
    </div>
  );
}

function revealAt(e: { p: any }, k: number, fps: number) {
  const interval = Number(e.p.interval ?? 0.9);
  return Math.round(k * (isFinite(interval) ? interval : 0.9) * fps);
}

export function Steps({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const tile = useTile();
  const u = m.u;
  const items = arr(e.p.items ?? e.p.steps);
  const vertical = m.W < m.H || s(e.p.direction) === 'column';
  const n = Math.max(1, items.length);
  const gap = (vertical ? 22 : 54) * u;
  const shownIdx = items.findLastIndex((_, k) => t >= revealAt(e, k, fps));
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center' }}>
    <div style={{ width: '100%', display: 'flex', flexDirection: vertical ? 'column' : 'row', gap, alignItems: 'stretch' }}>
      {items.map((it, k) => {
        const rt = t - revealAt(e, k, fps);
        const p = pop(rt, fps);
        const item = typeof it === 'string' ? { title: it } : it ?? {};
        const Icon = iconFor(item.icon);
        const c = item.color ? pal(item.color) : e.color;
        const active = e.p.highlight !== false && k === shownIdx;
        const size = vertical ? 1 : Math.max(0.62, Math.min(1, 4.2 / n));
        return (
          <React.Fragment key={k}>
            <div
              style={{
                flex: 1,
                minWidth: 0,
                opacity: rt < 0 ? 0 : 1,
                transform: `translateY(${(1 - p) * 40 * u}px) scale(${0.85 + 0.15 * p})`,
                ...cardStyle(m, 26 * u, active ? c : undefined),
                ...(active ? { border: `${3 * u}px solid ${c}` } : {}),
                padding: `${(vertical ? 20 : 30) * u}px ${26 * u}px`,
                display: 'flex',
                flexDirection: vertical ? 'row' : 'column',
                alignItems: vertical ? 'center' : 'flex-start',
                gap: 16 * u,
                position: 'relative',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 * u, flex: 'none' }}>
                <div style={{ width: 56 * u * size, height: 56 * u * size, borderRadius: 99, background: c, color: '#fff', fontWeight: 700, fontSize: 28 * u * size, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{k + 1}</div>
                {Icon && (
                  <div style={{ width: 56 * u * size, height: 56 * u * size, borderRadius: 16 * u, background: tile(c), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon size={32 * u * size} color={c} strokeWidth={2.2} />
                  </div>
                )}
                {item.emoji && <div style={{ fontSize: 44 * u * size }}>{s(item.emoji)}</div>}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 34 * u * size, fontWeight: 700, color: m.theme.fg, lineHeight: 1.25 }}><Rich text={s(item.title ?? item.label ?? item.text)} accent={c} /></div>
                {(item.text && item.title) || item.desc ? (
                  <div style={{ fontSize: 26 * u * size, color: m.theme.muted, lineHeight: 1.4, marginTop: 6 * u }}><Rich text={s(item.desc ?? item.text)} accent={c} /></div>
                ) : null}
              </div>
            </div>
          </React.Fragment>
        );
      })}
    </div>
    </div>
  );
}

export function Timeline({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const u = m.u;
  const items = arr(e.p.items ?? e.p.events);
  const n = Math.max(1, items.length);
  const vertical = m.W < m.H;
  const total = revealAt(e, n - 1, fps) + fps * 0.5;
  const grow = ramp(t, total);
  if (vertical) {
    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        <div style={{ position: 'absolute', left: 40 * u, top: 0, width: 8 * u, height: `${grow * 100}%`, background: alpha(e.color, 0.35), borderRadius: 99 }} />
        {items.map((it, k) => {
          const rt = t - revealAt(e, k, fps);
          const p = pop(rt, fps);
          const item = typeof it === 'string' ? { title: it } : it ?? {};
          return (
            <div key={k} style={{ position: 'absolute', left: 0, right: 0, top: `${(k / n) * 100}%`, height: `${100 / n}%`, display: 'flex', alignItems: 'center', gap: 30 * u, opacity: rt < 0 ? 0 : 1, transform: `translateX(${(1 - p) * 30 * u}px)` }}>
              <div style={{ width: 88 * u, display: 'flex', justifyContent: 'center', flex: 'none' }}>
                <div style={{ width: 36 * u, height: 36 * u, borderRadius: 99, background: item.color ? pal(item.color) : e.color, border: `${6 * u}px solid ${m.theme.card}`, transform: `scale(${p})` }} />
              </div>
              <div>
                <div style={{ fontSize: 26 * u, fontWeight: 700, color: item.color ? pal(item.color) : e.color }}>{s(item.label ?? item.date ?? item.time)}</div>
                <div style={{ fontSize: 34 * u, fontWeight: 700, color: m.theme.fg }}><Rich text={s(item.title ?? item.text)} accent={m.accent} /></div>
                {item.text && item.title && <div style={{ fontSize: 26 * u, color: m.theme.muted }}>{s(item.text)}</div>}
              </div>
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div style={{ position: 'absolute', left: 0, top: '50%', height: 8 * u, width: `${grow * 100}%`, background: alpha(e.color, 0.35), borderRadius: 99, transform: 'translateY(-50%)' }} />
      {items.map((it, k) => {
        const rt = t - revealAt(e, k, fps);
        const p = pop(rt, fps);
        const item = typeof it === 'string' ? { title: it } : it ?? {};
        const c = item.color ? pal(item.color) : e.color;
        const cx = ((k + 0.5) / n) * 100;
        const up = k % 2 === 0;
        return (
          <div key={k} style={{ opacity: rt < 0 ? 0 : 1 }}>
            <div style={{ position: 'absolute', left: `${cx}%`, top: '50%', width: 40 * u, height: 40 * u, borderRadius: 99, background: c, border: `${7 * u}px solid ${m.theme.card}`, transform: `translate(-50%,-50%) scale(${p})`, boxShadow: `0 0 0 ${3 * u}px ${alpha(c, 0.3)}` }} />
            <div style={{ position: 'absolute', left: `${cx}%`, width: `${100 / n}%`, transform: `translate(-50%, ${(1 - p) * (up ? 20 : -20) * u}px)`, textAlign: 'center', ...(up ? { bottom: `calc(50% + ${44 * u}px)` } : { top: `calc(50% + ${44 * u}px)` }) }}>
              <div style={{ fontSize: 28 * u, fontWeight: 700, color: c }}>{s(item.label ?? item.date ?? item.time)}</div>
              <div style={{ fontSize: 32 * u, fontWeight: 700, color: m.theme.fg, lineHeight: 1.25 }}><Rich text={s(item.title ?? item.text)} accent={m.accent} /></div>
              {item.text && item.title && <div style={{ fontSize: 24 * u, color: m.theme.muted, lineHeight: 1.3 }}>{s(item.text)}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function List({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const tile = useTile();
  const u = m.u;
  const items = arr(e.p.items);
  const numbered = e.p.numbered === true || e.p.style === 'numbered';
  const rowH = e.h / Math.max(1, items.length);
  const fs = Math.min(42 * u, rowH * 0.5);
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center' }}>
    <div style={{ height: '100%', maxWidth: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-around' }}>
      {items.map((it, k) => {
        const rt = t - revealAt(e, k, fps);
        const p = ramp(rt, fps * 0.4);
        const item = typeof it === 'string' ? { text: it } : it ?? {};
        const Icon = iconFor(item.icon ?? (numbered ? null : e.p.icon ?? 'check'));
        const c = item.color ? pal(item.color) : e.color;
        return (
          <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 22 * u, opacity: p, transform: `translateX(${(1 - p) * -40 * u}px)` }}>
            <div style={{ width: fs * 1.35, height: fs * 1.35, borderRadius: 99, background: numbered ? c : tile(c), color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: fs * 0.7, flex: 'none' }}>
              {numbered ? k + 1 : item.emoji ? <span style={{ fontSize: fs * 0.9 }}>{s(item.emoji)}</span> : Icon ? <Icon size={fs * 0.8} color={c} strokeWidth={2.6} /> : null}
            </div>
            <div style={{ fontSize: fs, color: m.theme.fg, fontWeight: 500, lineHeight: 1.3 }}><Rich text={s(item.text ?? item.title ?? item.label)} accent={c} /></div>
          </div>
        );
      })}
    </div>
    </div>
  );
}

function fmt(v: number, decimals: number, sep: boolean) {
  const x = v.toFixed(decimals);
  if (!sep) return x;
  const [a, b] = x.split('.');
  return a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? '.' + b : '');
}

export function Counter({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const u = m.u;
  const k = Math.max(0.6, Math.min(1.6, e.scale));
  const from = Number(e.p.from ?? 0);
  const to = Number(e.p.to ?? e.p.value ?? 100);
  const dec = Number(e.p.decimals ?? (Number.isInteger(to) && Number.isInteger(from) ? 0 : 1));
  const p = ramp(t, Math.max(1, e.done));
  const v = from + (to - from) * p;
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', ...cardStyle(m, 30 * u, e.color) }}>
      <div style={{ fontSize: 104 * u * k, fontWeight: 700, color: e.color, lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
        {s(e.p.prefix)}{fmt(isFinite(v) ? v : 0, isFinite(dec) ? dec : 0, e.p.separator !== false)}{s(e.p.suffix ?? e.p.unit)}
      </div>
      {(e.p.label ?? e.p.text) && <div style={{ fontSize: 30 * u * k, color: m.theme.muted, fontWeight: 600, marginTop: 6 * u, textAlign: 'center', padding: `0 ${16 * u}px` }}>{s(e.p.label ?? e.p.text)}</div>}
    </div>
  );
}

export function Progress({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const u = m.u;
  const v = Math.max(0, Math.min(100, Number(e.p.value ?? e.p.to ?? 100)));
  const p = ramp(t, fps * Number(e.p.duration ?? 1.4));
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14 * u }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 32 * u, fontWeight: 600, color: m.theme.fg }}>
        <span>{s(e.p.label ?? e.p.text)}</span>
        <span style={{ color: e.color, fontVariantNumeric: 'tabular-nums' }}>{Math.round(v * p)}%</span>
      </div>
      <div style={{ height: 30 * u, borderRadius: 99, background: alpha(e.color, 0.16), overflow: 'hidden' }}>
        <div style={{ width: `${v * p}%`, height: '100%', borderRadius: 99, background: e.color }} />
      </div>
    </div>
  );
}

export function Table({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const u = m.u;
  const cols = arr(e.p.columns ?? e.p.headers ?? e.p.header);
  const rows = arr(e.p.rows).map((r) => (Array.isArray(r) ? r : typeof r === 'object' && r ? cols.map((c) => r[c]) : [r]));
  const hl = new Set(arr(e.p.highlight).map(Number));
  const rowH = e.h / (rows.length + 1);
  const fs = Math.min(30 * u, rowH * 0.42);
  const grid = `repeat(${Math.max(cols.length, ...rows.map((r) => r.length), 1)}, 1fr)`;
  return (
    <div style={{ position: 'absolute', inset: 0, ...cardStyle(m, 22 * u), overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      {cols.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: grid, height: rowH, alignItems: 'center', background: e.color, color: '#fff', fontWeight: 700, fontSize: fs }}>
          {cols.map((c, k) => <div key={k} style={{ padding: `0 ${22 * u}px` }}>{s(c)}</div>)}
        </div>
      )}
      {rows.map((r, k) => {
        const rt = t - revealAt(e, k, fps);
        const p = ramp(rt, fps * 0.35);
        return (
          <div key={k} style={{ display: 'grid', gridTemplateColumns: grid, height: rowH, alignItems: 'center', fontSize: fs, color: m.theme.fg, opacity: p, transform: `translateY(${(1 - p) * 12 * u}px)`, background: hl.has(k + 1) ? alpha(e.color, 0.14) : k % 2 ? alpha(m.theme.fg, 0.03) : 'transparent', borderTop: `${1 * u}px solid ${m.theme.cardBorder}`, fontWeight: hl.has(k + 1) ? 700 : 400 }}>
            {r.map((c: any, j: number) => <div key={j} style={{ padding: `0 ${22 * u}px`, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><Rich text={s(c)} accent={e.color} /></div>)}
          </div>
        );
      })}
    </div>
  );
}

export function Callout({ e }: ElProps) {
  const { m, s: scene } = useScene();
  const u = m.u;
  const c = e.p.color ? e.color : pal('yellow');
  const bg = tint(c, m.theme.dark ? 0.55 : 0.72);
  return (
    <div style={{ position: 'absolute', inset: 0, background: bg, color: '#2A2118', borderRadius: 16 * u, padding: `${20 * u}px ${26 * u}px`, fontSize: 32 * u * Math.max(0.8, Math.min(1.3, e.scale)), lineHeight: 1.4, fontWeight: 500, transform: `rotate(${e.i % 2 ? 1.5 : -1.5}deg)`, boxShadow: `0 ${8 * u}px ${20 * u}px rgba(0,0,0,0.14)`, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <div style={{ position: 'absolute', top: -14 * u, left: '50%', width: 28 * u, height: 28 * u, borderRadius: 99, background: tint(c, -0.2), transform: 'translateX(-50%)', boxShadow: `0 ${3 * u}px ${4 * u}px rgba(0,0,0,0.2)` }} />
      <div><Rich text={s(e.p.text ?? e.p.label)} accent={tint(c, -0.45)} /></div>
      {void scene}
    </div>
  );
}

const BAD = /<\s*(script|foreignObject|iframe|object|embed)[\s\S]*?(<\/\s*\1\s*>|\/>)/gi;
export function sanitizeSvg(markup: string): string {
  return markup.replace(BAD, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/(href\s*=\s*["'])\s*javascript:[^"']*/gi, '$1#');
}

export function Svg({ e, t }: ElProps) {
  const { fps } = useScene();
  let markup = sanitizeSvg(s(e.p.markup ?? e.p.svg));
  if (!/^\s*<svg/i.test(markup)) markup = `<svg viewBox="0 0 ${Number(e.p.vw ?? 200)} ${Number(e.p.vh ?? 150)}" xmlns="http://www.w3.org/2000/svg">${markup}</svg>`;
  const draw = e.enter === 'draw' ? ramp(t, fps * 1.2) : 1;
  return (
    <div
      style={{ position: 'absolute', inset: 0, ['--draw' as any]: draw, clipPath: e.enter === 'draw' ? `inset(0 ${(1 - draw) * 100}% 0 0)` : undefined }}
      className="bb-svg"
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

export { interpolate, plain, FONT };
