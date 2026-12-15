// Code window that types itself out, and a terminal session.
import React from 'react';
import { graphemes } from './normalize';
import { useScene, ramp, type ElProps } from './parts';
import { alpha, MONO } from './theme';

const KW = new Set(
  ('if else for while do return function const let var class new import from export default async await try catch finally throw ' +
    'def lambda pass yield with as in is not and or None True False self elif print fn pub struct enum impl use mod match mut loop ' +
    'go func package type interface chan select defer map range public private protected static void int string bool float double ' +
    'select insert update delete where join on group by order limit create table into values set null true false echo cd export sudo')
    .split(' '),
);

export const COLORS = { kw: '#C792EA', str: '#C3E88D', num: '#F78C6C', com: '#697098', fn: '#82AAFF', plain: '#E6E8F0', punct: '#89DDFF' };

type Tok = { text: string; kind: keyof typeof COLORS };

export function tokenize(line: string): Tok[] {
  const out: Tok[] = [];
  const re = /(\/\/.*$|#.*$|--.*$)|("(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|`[^`]*`?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w$]*)(?=\s*\()|([A-Za-z_][\w$]*)|([{}()[\];,.:=<>+\-*/!&|?])|(\s+)|(.)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m[1]) out.push({ text: m[1], kind: 'com' });
    else if (m[2]) out.push({ text: m[2], kind: 'str' });
    else if (m[3]) out.push({ text: m[3], kind: 'num' });
    else if (m[4]) out.push({ text: m[4], kind: KW.has(m[4]) ? 'kw' : 'fn' });
    else if (m[5]) out.push({ text: m[5], kind: KW.has(m[5].toLowerCase()) ? 'kw' : 'plain' });
    else if (m[6]) out.push({ text: m[6], kind: 'punct' });
    else out.push({ text: m[0], kind: 'plain' });
  }
  return out;
}

function Chrome({ title, children, dark = true }: { title: string; children: React.ReactNode; dark?: boolean }) {
  const { m } = useScene();
  const u = m.u;
  return (
    <div style={{ position: 'absolute', inset: 0, background: m.theme.codeBg, borderRadius: 22 * u, overflow: 'hidden', boxShadow: '0 20px 50px rgba(0,0,0,0.28)', display: 'flex', flexDirection: 'column', border: `${1.5 * u}px solid rgba(255,255,255,0.08)` }}>
      <div style={{ height: 56 * u, display: 'flex', alignItems: 'center', gap: 12 * u, padding: `0 ${22 * u}px`, background: dark ? 'rgba(255,255,255,0.05)' : 'transparent', flex: 'none' }}>
        {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => <span key={c} style={{ width: 18 * u, height: 18 * u, borderRadius: 99, background: c }} />)}
        <span style={{ marginLeft: 14 * u, fontSize: 24 * u, color: 'rgba(255,255,255,0.55)', fontFamily: MONO }}>{title}</span>
      </div>
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>{children}</div>
    </div>
  );
}

export function Code({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const u = m.u;
  const code = String(e.p.code ?? '').replace(/\t/g, '  ');
  const lines = code.split('\n');
  const typing = e.p.typing !== false;
  const total = code.length;
  const speed = Number(e.p.speed ?? 40);
  const shown = typing ? Math.floor((t / fps) * (isFinite(speed) ? speed : 40)) : total;
  const doneAt = typing ? (total / speed) * fps : 0;
  const hl = new Set((Array.isArray(e.p.highlight) ? e.p.highlight : e.p.highlight != null ? [e.p.highlight] : []).map(Number));
  const hlP = ramp(t, fps * 0.4, doneAt + fps * 0.2);
  const avail = e.h - 56 * u - 40 * u;
  const fs = Math.min(30 * u, (avail / Math.max(1, lines.length)) / 1.5);
  let budget = shown;
  return (
    <Chrome title={String(e.p.title ?? e.p.file ?? e.p.lang ?? 'code')}>
      <div style={{ padding: `${18 * u}px 0`, fontFamily: MONO, fontSize: fs, lineHeight: 1.5 }}>
        {lines.map((line, k) => {
          const take = Math.max(0, Math.min(line.length, budget));
          const cursorHere = typing && shown < total && budget >= 0 && budget <= line.length;
          budget -= line.length + 1;
          const visible = line.slice(0, take);
          const lit = hl.has(k + 1);
          return (
            <div key={k} style={{ display: 'flex', background: lit ? alpha(m.accent, 0.28 * hlP) : 'transparent', borderLeft: `${5 * u}px solid ${lit ? alpha(m.accent, hlP) : 'transparent'}`, minHeight: fs * 1.5 }}>
              <span style={{ width: 70 * u, textAlign: 'right', paddingRight: 22 * u, color: 'rgba(255,255,255,0.25)', flex: 'none' }}>{k + 1}</span>
              <span style={{ whiteSpace: 'pre', color: COLORS.plain }}>
                {tokenize(visible).map((tk, j) => <span key={j} style={{ color: COLORS[tk.kind], fontStyle: tk.kind === 'com' ? 'italic' : undefined }}>{tk.text}</span>)}
                {cursorHere && <span style={{ display: 'inline-block', width: fs * 0.55, height: fs * 1.1, background: m.accent, verticalAlign: 'text-bottom', opacity: Math.floor(t / 8) % 2 ? 0.3 : 1 }} />}
              </span>
            </div>
          );
        })}
      </div>
    </Chrome>
  );
}

export function Terminal({ e, t }: ElProps) {
  const { m, fps } = useScene();
  const u = m.u;
  const raw = Array.isArray(e.p.lines) ? e.p.lines : [];
  const lines = raw.map((l: any) => (typeof l === 'string' ? (l.startsWith('$ ') ? { cmd: l.slice(2) } : { out: l }) : { cmd: l?.cmd ?? l?.command, out: l?.out ?? l?.output }));
  const rows: React.ReactNode[] = [];
  let clock = 0;
  const avail = e.h - 56 * u - 40 * u;
  const count = lines.reduce((a: number, l: any) => a + (l.cmd != null ? 1 : 0) + (l.out != null ? String(l.out).split('\n').length : 0), 0);
  const fs = Math.min(28 * u, avail / Math.max(1, count) / 1.5);
  lines.forEach((l: any, k: number) => {
    if (l.cmd != null) {
      const g = graphemes(String(l.cmd));
      const start = clock;
      const dur = (g.length / 22) * fps;
      clock += dur + fps * 0.25;
      if (t >= start) {
        const n = Math.min(g.length, Math.floor(((t - start) / fps) * 22));
        rows.push(
          <div key={`c${k}`}>
            <span style={{ color: '#28C840' }}>❯ </span>
            <span style={{ color: '#E6E8F0' }}>{g.slice(0, n).join('')}</span>
            {n < g.length && <span style={{ display: 'inline-block', width: fs * 0.55, height: fs * 1.05, background: '#E6E8F0', verticalAlign: 'text-bottom' }} />}
          </div>,
        );
      }
    }
    if (l.out != null) {
      const at = clock;
      clock += fps * 0.35;
      if (t >= at) {
        const ok = /✓|success|done|passed|ok\b/i.test(String(l.out));
        const bad = /error|fail|✗|denied/i.test(String(l.out));
        String(l.out).split('\n').forEach((o, j) =>
          rows.push(<div key={`o${k}-${j}`} style={{ color: bad ? '#FF7B72' : ok ? '#7EE787' : 'rgba(230,232,240,0.72)', whiteSpace: 'pre-wrap' }}>{o}</div>),
        );
      }
    }
  });
  return (
    <Chrome title={String(e.p.title ?? 'terminal')}>
      <div style={{ padding: `${18 * u}px ${28 * u}px`, fontFamily: MONO, fontSize: fs, lineHeight: 1.5 }}>{rows}</div>
    </Chrome>
  );
}
