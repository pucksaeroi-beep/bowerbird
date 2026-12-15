// The movie: scenes in sequence, each with its title, elements, captions and camera.
// Used by the app preview (@remotion/player), the HTML export and the MP4 render.
import React, { useEffect, useMemo, useState } from 'react';
import { AbsoluteFill, Sequence, continueRender, delayRender, interpolate, useCurrentFrame, useVideoConfig, Easing } from 'remotion';
import '@fontsource/ibm-plex-sans-thai/thai-400.css';
import '@fontsource/ibm-plex-sans-thai/latin-400.css';
import '@fontsource/ibm-plex-sans-thai/thai-500.css';
import '@fontsource/ibm-plex-sans-thai/latin-500.css';
import '@fontsource/ibm-plex-sans-thai/thai-600.css';
import '@fontsource/ibm-plex-sans-thai/latin-600.css';
import '@fontsource/ibm-plex-sans-thai/thai-700.css';
import '@fontsource/ibm-plex-sans-thai/latin-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import { normalize, type El, type NMovie, type NScene } from './normalize';
import { SceneCtx, useScene, ramp, pop, Rich } from './parts';
import { FONT } from './theme';
import { Title, Text, Node, IconEl, Emoji, Steps, Timeline, List, Counter, Progress, Table, Callout, Svg } from './elements';
import { Bar, Line, Pie } from './charts';
import { Code, Terminal } from './code';
import { Arrow, Packet } from './connectors';
import { Character } from './character';
import { DiagramEl } from '../diagram/DiagramEl';

const RENDER: Record<string, React.FC<{ e: El; t: number }>> = {
  title: Title, text: Text, node: Node, icon: IconEl, emoji: Emoji, steps: Steps, timeline: Timeline, list: List,
  counter: Counter, progress: Progress, table: Table, callout: Callout, svg: Svg, bar: Bar, line: Line, pie: Pie,
  code: Code, terminal: Terminal, arrow: Arrow, packet: Packet, character: Character, diagram: DiagramEl,
};

const LAYER: Record<string, number> = { arrow: 0, packet: 3, callout: 4, character: 2 };

export type MovieProps = { script: unknown; stops?: number[] };

function useFonts() {
  const [handle] = useState(() => delayRender('Loading fonts'));
  useEffect(() => {
    const fonts = (document as any).fonts;
    const loads = fonts
      ? ['400', '500', '600', '700'].map((w) => fonts.load(`${w} 40px "IBM Plex Sans Thai"`, 'กขabc')).concat(fonts.load('400 30px "JetBrains Mono"', 'abc'))
      : [];
    const timer = setTimeout(() => continueRender(handle), 4000);
    Promise.allSettled(loads).then(() => {
      clearTimeout(timer);
      continueRender(handle);
    });
  }, [handle]);
}

export const Movie: React.FC<MovieProps> = ({ script }) => {
  const { fps } = useVideoConfig();
  const m = useMemo(() => normalize(script, { fps }), [script, fps]);
  useFonts();
  return <MovieView m={m} />;
};

export function MovieView({ m }: { m: NMovie }) {
  const frame = useCurrentFrame();
  const u = m.u;
  return (
    <AbsoluteFill style={{ background: m.theme.bg, fontFamily: FONT, color: m.theme.fg, overflow: 'hidden' }}>
      {m.scenes.map((s) => (
        <Sequence key={s.index} from={s.start} durationInFrames={s.dur} layout="none">
          <SceneView m={m} s={s} />
        </Sequence>
      ))}
      {m.progressBar && m.scenes.length > 1 && (
        <div style={{ position: 'absolute', left: 0, bottom: 0, height: 8 * u, width: `${(frame / Math.max(1, m.total - 1)) * 100}%`, background: m.accent, opacity: 0.85 }} />
      )}
    </AbsoluteFill>
  );
}

function SceneView({ m, s }: { m: NMovie; s: NScene }) {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const u = m.u;
  const inP = s.transition === 'none' ? 1 : ramp(f, 12);
  const outP = s.index < m.scenes.length - 1 ? interpolate(f, [s.dur - 8, s.dur], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1;
  const enterT =
    s.transition === 'slide' ? `translateX(${(1 - inP) * 8}%)` :
    s.transition === 'zoom' ? `scale(${1.08 - 0.08 * inP})` :
    s.transition === 'up' ? `translateY(${(1 - inP) * 6}%)` : '';

  // camera: ease from one key to the next
  let cam = { x: m.W / 2, y: m.H / 2, zoom: 1 };
  for (const k of s.camera) {
    if (f < k.at) break;
    const p = interpolate(f - k.at, [0, fps * 0.9], [0, 1], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic) });
    cam = { x: cam.x + (k.x - cam.x) * p, y: cam.y + (k.y - cam.y) * p, zoom: cam.zoom + (k.zoom - cam.zoom) * p };
  }
  const camT = `translate(${m.W / 2 - cam.x * cam.zoom}px, ${m.H / 2 - cam.y * cam.zoom}px) scale(${cam.zoom})`;
  const els = [...s.els].sort((a, b) => (LAYER[a.type] ?? 1) - (LAYER[b.type] ?? 1) || a.i - b.i);
  const bgSize = m.theme.name === 'blueprint' ? `${60 * u}px ${60 * u}px` : m.theme.name === 'light' || m.theme.name === 'dark' ? `${38 * u}px ${38 * u}px` : undefined;

  return (
    <SceneCtx.Provider value={{ m, s, f, fps }}>
      <AbsoluteFill style={{ opacity: Math.min(inP, outP), transform: enterT }}>
        <AbsoluteFill style={{ background: s.bg ?? m.theme.bg, backgroundImage: m.theme.bgImage, backgroundSize: bgSize }} />
        <AbsoluteFill style={{ transform: camT, transformOrigin: '0 0' }}>
          {s.title && <SceneTitle />}
          {els.map((e) => (
            <ElView key={e.i} e={e} />
          ))}
        </AbsoluteFill>
        <Captions />
      </AbsoluteFill>
    </SceneCtx.Provider>
  );
}

function SceneTitle() {
  const { m, s, f, fps } = useScene();
  const u = m.u;
  const p = ramp(f, fps * 0.5);
  const portrait = m.W < m.H;
  return (
    <div
      style={{
        position: 'absolute',
        left: portrait ? '6%' : '5%',
        right: '5%',
        top: portrait ? '5%' : '6%',
        opacity: p,
        transform: `translateY(${(1 - p) * -20 * u}px)`,
        display: 'flex',
        flexDirection: 'column',
        gap: 8 * u,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 22 * u }}>
        <div style={{ width: 12 * u, height: 58 * u, borderRadius: 99, background: m.accent, flex: 'none' }} />
        <div style={{ fontSize: (portrait ? 56 : 60) * u, fontWeight: 700, lineHeight: 1.2, color: m.theme.fg }}>
          <Rich text={s.title} accent={m.accent} />
        </div>
      </div>
      {s.sub && <div style={{ fontSize: 32 * u, color: m.theme.muted, marginLeft: 34 * u }}><Rich text={s.sub} accent={m.accent} /></div>}
    </div>
  );
}

function Captions() {
  const { m, s, f } = useScene();
  const u = m.u;
  const c = s.captions.find((c) => f >= c.at && f < c.until);
  if (!c) return null;
  const op = Math.min(ramp(f - c.at, 8), interpolate(f, [c.until - 6, c.until], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const portrait = m.W < m.H;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: portrait ? '6%' : '4.5%', display: 'flex', justifyContent: 'center', opacity: s.index === m.scenes.length - 1 ? op : op }}>
      <div
        style={{
          maxWidth: portrait ? '88%' : '78%',
          background: m.theme.captionBg,
          color: m.theme.captionFg,
          padding: `${14 * u}px ${30 * u}px`,
          borderRadius: 18 * u,
          fontSize: (portrait ? 42 : 38) * u,
          fontWeight: 500,
          lineHeight: 1.4,
          textAlign: 'center',
          transform: `translateY(${(1 - op) * 10 * u}px)`,
        }}
      >
        <Rich text={c.text} accent={m.theme.dark ? m.accent : '#FFD166'} />
      </div>
    </div>
  );
}

function ElView({ e }: { e: El }) {
  const { m, f, fps } = useScene();
  const u = m.u;
  const t = f - e.at;
  if (t < 0) return null;
  if (e.until != null && f > e.until + 12) return null;
  const R = RENDER[e.type];
  if (!R) return null;

  let op = 1, sc = 1, dx = 0, dy = 0, rot = 0;
  const d = 60 * u;
  switch (e.enter) {
    case 'fade': op = ramp(t, 12); break;
    case 'pop': sc = pop(t, fps); op = Math.min(1, t / 4); break;
    case 'up': { const p = ramp(t, 16); op = p; dy = (1 - p) * d; break; }
    case 'down': { const p = ramp(t, 16); op = p; dy = -(1 - p) * d; break; }
    case 'left': { const p = ramp(t, 16); op = p; dx = (1 - p) * d * 1.5; break; }
    case 'right': { const p = ramp(t, 16); op = p; dx = -(1 - p) * d * 1.5; break; }
    case 'zoom': { const p = ramp(t, 16); op = p; sc = 0.6 + 0.4 * p; break; }
    case 'spin': { const p = pop(t, fps); sc = p; rot = (1 - p) * -90; op = Math.min(1, t / 4); break; }
    default: break;
  }
  if (e.until != null && f > e.until) {
    const q = 1 - ramp(f - e.until, 10);
    op *= q;
    if (e.exit === 'pop' || e.exit === 'zoom') sc *= 0.6 + 0.4 * q;
    if (e.exit === 'up') dy -= (1 - q) * d;
    if (e.exit === 'down') dy += (1 - q) * d;
  }
  let glow = 0;
  for (const em of e.emph) {
    const k = f - em.at;
    if (k < 0 || k > 30) continue;
    const w = Math.sin((k / 30) * Math.PI);
    if (em.effect === 'shake') dx += Math.sin(k * 1.4) * 14 * u * (1 - k / 30);
    else if (em.effect === 'bounce') dy -= Math.abs(Math.sin((k / 30) * Math.PI * 2)) * 34 * u * (1 - k / 30);
    else if (em.effect === 'glow') glow = Math.max(glow, w);
    else if (em.effect === 'spin') rot += (k / 30) * 360;
    else sc *= 1 + 0.12 * w;
  }
  const full = e.type === 'arrow' || e.type === 'packet';
  return (
    <div
      style={{
        position: 'absolute',
        left: full ? 0 : e.x - e.w / 2,
        top: full ? 0 : e.y - e.h / 2,
        width: full ? m.W : e.w,
        height: full ? m.H : e.h,
        opacity: op,
        transform: `translate(${dx}px, ${dy}px) scale(${sc}) rotate(${rot}deg)`,
        transformOrigin: 'center center',
        filter: glow > 0 ? `drop-shadow(0 0 ${28 * u * glow}px ${e.color})` : undefined,
        pointerEvents: 'none',
      }}
    >
      <R e={e} t={t} />
    </div>
  );
}

export { normalize };
