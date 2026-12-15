// Four ready-made characters drawn in SVG. Moods, blinking, talking and a few poses,
// so a cheap model only has to say who, how they feel and what they say.
import React from 'react';
import { graphemes } from './normalize';
import { useScene, pop, ramp, type ElProps } from './parts';
import { alpha, tint } from './theme';

export const CHARACTERS = ['pip', 'nova', 'bolt', 'mo', 'bowie', 'hoot'] as const;
export const MOODS = ['neutral', 'happy', 'excited', 'thinking', 'surprised', 'sad', 'angry'] as const;
export const POSES = ['idle', 'wave', 'point', 'cheer', 'shrug'] as const;

type State = { mood: string; say: string; pose: string; sayAt: number };

const INK = '#1E1B24';

function stateAt(p: any, sceneFrame: number, fps: number, elAt: number): State {
  const st: State = { mood: String(p.mood ?? 'happy'), say: String(p.say ?? ''), pose: String(p.pose ?? 'idle'), sayAt: elAt };
  const script = Array.isArray(p.script) ? [...p.script] : [];
  script.sort((a, b) => Number(a?.at ?? 0) - Number(b?.at ?? 0));
  for (const s of script) {
    const at = Math.round(Number(s?.at ?? 0) * fps);
    if (!isFinite(at) || at > sceneFrame) break;
    if (s.mood) st.mood = String(s.mood);
    if (s.pose) st.pose = String(s.pose);
    if (s.say != null) {
      st.say = String(s.say);
      st.sayAt = at;
    }
  }
  return st;
}

export function Character({ e, t }: ElProps) {
  const { m, f, fps } = useScene();
  const u = m.u;
  const p = e.p;
  const who = (CHARACTERS as readonly string[]).includes(String(p.who ?? p.name ?? '').toLowerCase())
    ? String(p.who ?? p.name).toLowerCase()
    : 'pip';
  const st = stateAt(p, f, fps, e.at);
  const sayT = f - st.sayAt;
  const shown = st.say ? graphemes(st.say).slice(0, Math.max(0, Math.floor((sayT / fps) * 18))).join('') : '';
  // `talk`: [from, to] seconds where the mouth moves without a bubble (a presenter reading the caption)
  const talkWin = Array.isArray(p.talk) && p.talk.some((w: any) => Array.isArray(w) && f >= Number(w[0]) * fps && f < Number(w[1]) * fps);
  const talking = (!!st.say && shown.length < st.say.length && sayT >= 0) || talkWin;
  const blink = (() => {
    const period = Math.round(fps * 3.1) + (e.i % 3) * 7;
    const k = (t + e.i * 13) % period;
    return k < 4 ? Math.abs(k - 2) / 2 : 1;
  })();
  const bob = Math.sin((t / fps) * Math.PI * 1.3 + e.i) * 3;
  const facing = String(p.facing ?? 'right').toLowerCase() === 'left' ? -1 : 1;
  const col = p.color ? e.color : undefined;
  const face: FaceProps = { mood: st.mood.toLowerCase(), blink, talk: talking ? Math.abs(Math.sin(t * 0.85)) : 0, t, pose: st.pose.toLowerCase(), color: col };

  const body = bodyOf(who, face);

  // speech bubble: above the head, or beside when there is no room above
  const bubbleW = Math.min(m.W * 0.4, 600 * u) * Math.max(0.8, Math.min(1.2, e.scale));
  const fs = 40 * u * Math.max(0.85, Math.min(1.15, e.scale));
  const b = pop(sayT, fps);
  // beside the head, towards the middle of the frame; above the head when the character is central
  const central = e.x > m.W * 0.3 && e.x < m.W * 0.7;
  const lines = Math.ceil((graphemes(st.say).length * fs * 0.5) / (bubbleW - 56 * u)) || 1;
  const bubbleH = lines * fs * 1.4 + 40 * u;
  const above = (central || m.W < m.H) && e.y - e.h / 2 > bubbleH + 40 * u;
  const toRight = e.x < m.W / 2;
  const pos: React.CSSProperties = above
    ? central
      ? { left: '50%', bottom: e.h * 1.02, transform: `translateX(-50%) scale(${b})`, transformOrigin: 'bottom center' }
      : toRight
        ? { left: e.w * 0.1, bottom: e.h * 1.02, transform: `scale(${b})`, transformOrigin: 'bottom left' }
        : { right: e.w * 0.1, bottom: e.h * 1.02, transform: `scale(${b})`, transformOrigin: 'bottom right' }
    : toRight
      ? { left: e.w * 0.86, top: e.h * 0.02, transform: `scale(${b})`, transformOrigin: 'left center' }
      : { right: e.w * 0.86, top: e.h * 0.02, transform: `scale(${b})`, transformOrigin: 'right center' };
  const tail: React.CSSProperties = above
    ? { left: central ? '50%' : toRight ? 50 * u : undefined, right: !central && !toRight ? 50 * u : undefined, bottom: -11 * u, transform: `${central ? 'translateX(-50%) ' : ''}rotate(45deg)`, borderWidth: `0 ${3 * u}px ${3 * u}px 0` }
    : toRight
      ? { left: -11 * u, top: 30 * u, transform: 'rotate(45deg)', borderWidth: `0 0 ${3 * u}px ${3 * u}px` }
      : { right: -11 * u, top: 30 * u, transform: 'rotate(45deg)', borderWidth: `${3 * u}px ${3 * u}px 0 0` };
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <svg viewBox="0 0 200 250" width="100%" height="100%" style={{ overflow: 'visible', transform: `translateY(${bob * u}px) scaleX(${facing})` }}>
        <ellipse cx={100} cy={247} rx={58} ry={6} fill="rgba(0,0,0,0.12)" />
        {body}
      </svg>
      {st.say && sayT >= 0 && (
        <div
          style={{
            position: 'absolute',
            width: 'max-content',
            maxWidth: bubbleW,
            ...pos,
            background: '#FFFFFF',
            color: INK,
            border: `${3 * u}px solid ${INK}`,
            borderRadius: 28 * u,
            padding: `${16 * u}px ${26 * u}px`,
            fontSize: fs,
            lineHeight: 1.4,
            fontWeight: 500,
            boxShadow: `0 ${6 * u}px 0 ${alpha(INK, 0.9)}`,
            zIndex: 5,
          }}
        >
          <div style={{ position: 'absolute', width: 20 * u, height: 20 * u, background: '#fff', borderStyle: 'solid', borderColor: INK, ...tail }} />
          <span style={{ position: 'relative' }}>{shown}</span>
          <span style={{ visibility: 'hidden' }}>{st.say.slice(shown.length)}</span>
        </div>
      )}
    </div>
  );
}

type FaceProps = { mood: string; blink: number; talk: number; t: number; pose: string; color?: string };

function Eye({ x, y, mood, blink, look = [0, 0], r = 7, fill = INK }: { x: number; y: number; mood: string; blink: number; look?: number[]; r?: number; fill?: string }) {
  if (mood === 'happy' || mood === 'excited') {
    return <path d={`M ${x - 9} ${y + 3} Q ${x} ${y - 9} ${x + 9} ${y + 3}`} stroke={fill} strokeWidth={4.5} fill="none" strokeLinecap="round" />;
  }
  const big = mood === 'surprised' ? 1.35 : 1;
  const lx = mood === 'thinking' ? 3 : look[0];
  const ly = mood === 'thinking' ? -3 : look[1];
  return (
    <g>
      <ellipse cx={x + lx} cy={y + ly} rx={r * big * 0.86} ry={r * big * Math.max(0.08, blink)} fill={fill} />
      {blink > 0.6 && <circle cx={x + lx + 2.2} cy={y + ly - 2.6} r={2.1} fill="#fff" />}
    </g>
  );
}

function Brows({ lx, rx, y, mood, color = INK }: { lx: number; rx: number; y: number; mood: string; color?: string }) {
  const d =
    mood === 'sad' ? [[-8, -3, 8, 3], [-8, 3, 8, -3]] :
    mood === 'angry' ? [[-8, -4, 8, 4], [-8, 4, 8, -4]].map(([a, b, c, d2]) => [a, -b, c, -d2]) :
    mood === 'surprised' ? [[-8, -4, 8, -4], [-8, -4, 8, -4]] :
    mood === 'thinking' ? [[-8, 0, 8, 0], [-8, -5, 8, -2]] : null;
  if (!d) return null;
  return (
    <g stroke={color} strokeWidth={4} strokeLinecap="round">
      <line x1={lx + d[0][0]} y1={y + d[0][1]} x2={lx + d[0][2]} y2={y + d[0][3]} />
      <line x1={rx + d[1][0]} y1={y + d[1][1]} x2={rx + d[1][2]} y2={y + d[1][3]} />
    </g>
  );
}

function Mouth({ x, y, mood, talk, color = INK, w = 1 }: { x: number; y: number; mood: string; talk: number; color?: string; w?: number }) {
  if (talk > 0) {
    return (
      <g>
        <ellipse cx={x} cy={y + 2} rx={9 * w} ry={2.5 + 8 * talk} fill="#6E2430" />
        <ellipse cx={x} cy={y + 4 + 5 * talk} rx={5 * w} ry={1.5 + 3 * talk} fill="#E07A7A" />
      </g>
    );
  }
  switch (mood) {
    case 'excited':
      return <path d={`M ${x - 13 * w} ${y - 2} Q ${x} ${y + 20} ${x + 13 * w} ${y - 2} Z`} fill="#6E2430" stroke={color} strokeWidth={3} strokeLinejoin="round" />;
    case 'happy':
      return <path d={`M ${x - 12 * w} ${y} Q ${x} ${y + 12} ${x + 12 * w} ${y}`} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round" />;
    case 'surprised':
      return <ellipse cx={x} cy={y + 3} rx={6} ry={8} fill="#6E2430" stroke={color} strokeWidth={3} />;
    case 'sad':
      return <path d={`M ${x - 11 * w} ${y + 6} Q ${x} ${y - 5} ${x + 11 * w} ${y + 6}`} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round" />;
    case 'angry':
      return <path d={`M ${x - 11 * w} ${y + 5} L ${x - 4} ${y + 1} L ${x + 4} ${y + 1} L ${x + 11 * w} ${y + 5}`} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
    case 'thinking':
      return <path d={`M ${x - 9} ${y + 3} Q ${x + 2} ${y - 1} ${x + 10} ${y + 4}`} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round" />;
    default:
      return <path d={`M ${x - 9} ${y + 1} Q ${x} ${y + 6} ${x + 9} ${y + 1}`} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round" />;
  }
}

function Blush({ x, y, mood }: { x: number; y: number; mood: string }) {
  if (mood !== 'happy' && mood !== 'excited') return null;
  return <ellipse cx={x} cy={y} rx={9} ry={5} fill="#FF8FA3" opacity={0.55} />;
}

/** Arm angle in degrees (0 = straight down) for a pose, `side` -1 left, 1 right. */
function armAngle(pose: string, side: number, t: number): number {
  const s = Math.sin(t * 0.25);
  switch (pose) {
    case 'wave':
      return side > 0 ? -150 + s * 22 : 8;
    case 'point':
      return side > 0 ? -95 : 10;
    case 'cheer':
      return side > 0 ? -155 + s * 8 : 155 - s * 8;
    case 'shrug':
      return side > 0 ? -60 : 60;
    default:
      return side > 0 ? -8 - Math.sin(t * 0.08) * 3 : 8 + Math.sin(t * 0.08) * 3;
  }
}

// ── Pip: a round bird ───────────────────────────────────────────────
function Pip({ mood, blink, talk, t, pose, color }: FaceProps) {
  const body = color ?? '#4FA3F7';
  const dark = tint(body, -0.25);
  const wing = (side: number) => {
    const a = armAngle(pose, side, t) * 0.8;
    const sx = side > 0 ? 160 : 40;
    return (
      <g transform={`rotate(${a} ${sx} 140)`}>
        <ellipse cx={sx + side * 4} cy={172} rx={17} ry={38} fill={dark} />
      </g>
    );
  };
  const open = talk * 7;
  return (
    <g>
      <g stroke="#F59E0B" strokeWidth={5} strokeLinecap="round">
        <line x1={84} y1={222} x2={80} y2={240} />
        <line x1={116} y1={222} x2={120} y2={240} />
      </g>
      {wing(-1)}
      {wing(1)}
      <path d="M 92 66 Q 96 44 104 60 Q 112 42 112 68" fill={dark} />
      <ellipse cx={100} cy={148} rx={70} ry={80} fill={body} />
      <ellipse cx={100} cy={176} rx={44} ry={46} fill="#FFF4DE" />
      <Brows lx={78} rx={122} y={106} mood={mood} />
      <Eye x={78} y={124} mood={mood} blink={blink} />
      <Eye x={122} y={124} mood={mood} blink={blink} />
      <Blush x={64} y={146} mood={mood} />
      <Blush x={136} y={146} mood={mood} />
      <path d={`M 88 142 L 112 142 L 100 ${154 - open * 0.3} Z`} fill="#F59E0B" stroke="#C26A06" strokeWidth={2} strokeLinejoin="round" />
      <path d={`M 90 ${146 + open} L 110 ${146 + open} L 100 ${158 + open} Z`} fill="#E58A08" stroke="#C26A06" strokeWidth={2} strokeLinejoin="round" />
      {mood === 'sad' && <path d="M 130 132 q 4 10 0 14 q -4 -4 0 -14" fill="#7CC4FF" />}
    </g>
  );
}

// ── Nova: a person ─────────────────────────────────────────────────
function Nova({ mood, blink, talk, t, pose, color }: FaceProps) {
  const shirt = color ?? '#8B5CF6';
  const skin = '#F4C9A3';
  const hair = '#3A2A22';
  const arm = (side: number) => {
    const a = armAngle(pose, side, t);
    const sx = side > 0 ? 136 : 64;
    return (
      <g transform={`rotate(${a} ${sx} 178)`}>
        <line x1={sx} y1={178} x2={sx} y2={232} stroke={shirt} strokeWidth={20} strokeLinecap="round" />
        <circle cx={sx} cy={238} r={10} fill={skin} />
      </g>
    );
  };
  return (
    <g>
      <rect x={78} y={224} width={18} height={22} rx={6} fill="#2F3547" />
      <rect x={104} y={224} width={18} height={22} rx={6} fill="#2F3547" />
      {arm(-1)}
      <path d="M 62 186 Q 62 166 84 164 L 116 164 Q 138 166 138 186 L 138 232 Q 138 236 134 236 L 66 236 Q 62 236 62 232 Z" fill={shirt} />
      <rect x={92} y={148} width={16} height={20} fill={tint(skin, -0.06)} />
      {arm(1)}
      <circle cx={100} cy={52} r={21} fill={hair} />
      <circle cx={100} cy={104} r={52} fill={skin} />
      <path d="M 48 104 Q 46 52 100 50 Q 154 52 152 104 Q 140 80 118 74 Q 100 90 70 82 Q 56 90 48 104 Z" fill={hair} />
      <circle cx={49} cy={110} r={8} fill={tint(skin, -0.08)} />
      <circle cx={151} cy={110} r={8} fill={tint(skin, -0.08)} />
      <Brows lx={80} rx={120} y={92} mood={mood} color={hair} />
      <Eye x={80} y={108} mood={mood} blink={blink} r={6.5} />
      <Eye x={120} y={108} mood={mood} blink={blink} r={6.5} />
      <Blush x={70} y={124} mood={mood} />
      <Blush x={130} y={124} mood={mood} />
      <Mouth x={100} y={130} mood={mood} talk={talk} />
    </g>
  );
}

// ── Bolt: a robot ──────────────────────────────────────────────────
function Bolt({ mood, blink, talk, t, pose, color }: FaceProps) {
  const metal = color ?? '#94A3B8';
  const light = tint(metal, 0.45);
  const glow = '#5EEAD4';
  const arm = (side: number) => {
    const a = armAngle(pose, side, t);
    const sx = side > 0 ? 146 : 54;
    return (
      <g transform={`rotate(${a} ${sx} 168)`}>
        <line x1={sx} y1={168} x2={sx} y2={222} stroke={tint(metal, -0.2)} strokeWidth={12} strokeLinecap="round" />
        <circle cx={sx} cy={228} r={11} fill={tint(metal, -0.3)} />
      </g>
    );
  };
  const blinkOn = Math.floor(t / 12) % 2 === 0;
  const eye = (x: number) => {
    if (mood === 'happy' || mood === 'excited') return <path d={`M ${x - 10} 100 Q ${x} 88 ${x + 10} 100`} stroke={glow} strokeWidth={5} fill="none" strokeLinecap="round" />;
    const h = (mood === 'surprised' ? 20 : 14) * Math.max(0.12, blink);
    const dx = mood === 'thinking' ? 3 : 0;
    return <rect x={x - 7 + dx} y={96 - h / 2 - (mood === 'thinking' ? 3 : 0)} width={14} height={h} rx={5} fill={glow} />;
  };
  const mouth = () => {
    if (talk > 0) return <rect x={86} y={118 - talk * 5} width={28} height={4 + talk * 10} rx={3} fill={glow} />;
    if (mood === 'sad') return <path d="M 86 124 Q 100 114 114 124" stroke={glow} strokeWidth={4} fill="none" strokeLinecap="round" />;
    if (mood === 'surprised') return <circle cx={100} cy={120} r={6} fill="none" stroke={glow} strokeWidth={4} />;
    if (mood === 'happy' || mood === 'excited') return <path d="M 84 116 Q 100 130 116 116" stroke={glow} strokeWidth={4} fill="none" strokeLinecap="round" />;
    return <line x1={88} y1={120} x2={112} y2={120} stroke={glow} strokeWidth={4} strokeLinecap="round" />;
  };
  return (
    <g>
      <rect x={74} y={222} width={20} height={24} rx={6} fill={tint(metal, -0.3)} />
      <rect x={106} y={222} width={20} height={24} rx={6} fill={tint(metal, -0.3)} />
      {arm(-1)}
      {arm(1)}
      <rect x={58} y={150} width={84} height={78} rx={18} fill={metal} />
      <rect x={82} y={168} width={36} height={26} rx={8} fill={tint(metal, -0.35)} />
      <circle cx={100} cy={181} r={7} fill={blinkOn ? '#F97316' : '#7C2D12'} />
      <line x1={100} y1={46} x2={100} y2={28} stroke={tint(metal, -0.3)} strokeWidth={5} />
      <circle cx={100} cy={24} r={8} fill={blinkOn ? '#EF4444' : '#991B1B'} />
      <rect x={40} y={44} width={120} height={104} rx={28} fill={light} stroke={tint(metal, -0.25)} strokeWidth={4} />
      <rect x={54} y={62} width={92} height={72} rx={18} fill="#1F2937" />
      {eye(80)}
      {eye(120)}
      {mouth()}
      <rect x={30} y={82} width={12} height={30} rx={5} fill={tint(metal, -0.25)} />
      <rect x={158} y={82} width={12} height={30} rx={5} fill={tint(metal, -0.25)} />
    </g>
  );
}

// ── Mo: a cat ─────────────────────────────────────────────────────
function Mo({ mood, blink, talk, t, pose, color }: FaceProps) {
  const fur = color ?? '#F59E42';
  const dark = tint(fur, -0.22);
  const tail = Math.sin(t * 0.12) * 12;
  const paw = (side: number) => {
    const a = armAngle(pose, side, t) * 0.85;
    const sx = side > 0 ? 128 : 72;
    return (
      <g transform={`rotate(${a} ${sx} 180)`}>
        <line x1={sx} y1={180} x2={sx} y2={226} stroke={fur} strokeWidth={18} strokeLinecap="round" />
        <circle cx={sx} cy={230} r={9} fill="#FFF4E6" />
      </g>
    );
  };
  return (
    <g>
      <path d={`M 140 220 Q 186 ${210 + tail} 176 ${168 + tail}`} stroke={fur} strokeWidth={14} fill="none" strokeLinecap="round" />
      <ellipse cx={100} cy={200} rx={50} ry={46} fill={fur} />
      <ellipse cx={100} cy={210} rx={30} ry={30} fill="#FFF4E6" />
      {paw(-1)}
      {paw(1)}
      <path d="M 50 92 L 56 34 L 92 66 Z" fill={fur} stroke={dark} strokeWidth={3} strokeLinejoin="round" />
      <path d="M 150 92 L 144 34 L 108 66 Z" fill={fur} stroke={dark} strokeWidth={3} strokeLinejoin="round" />
      <path d="M 60 80 L 62 50 L 80 66 Z" fill="#FFB4C0" />
      <path d="M 140 80 L 138 50 L 120 66 Z" fill="#FFB4C0" />
      <ellipse cx={100} cy={110} rx={64} ry={56} fill={fur} />
      <path d="M 100 56 L 94 76 M 100 56 L 106 76 M 100 56 L 100 78" stroke={dark} strokeWidth={4} strokeLinecap="round" />
      <ellipse cx={100} cy={134} rx={32} ry={22} fill="#FFF4E6" />
      <Brows lx={78} rx={122} y={92} mood={mood} />
      <Eye x={78} y={108} mood={mood} blink={blink} />
      <Eye x={122} y={108} mood={mood} blink={blink} />
      <Blush x={62} y={128} mood={mood} />
      <Blush x={138} y={128} mood={mood} />
      <path d="M 94 124 L 106 124 L 100 131 Z" fill="#F472B6" />
      <g stroke={INK} strokeWidth={2} strokeLinecap="round" opacity={0.7}>
        <line x1={70} y1={130} x2={42} y2={124} />
        <line x1={70} y1={136} x2={42} y2={140} />
        <line x1={130} y1={130} x2={158} y2={124} />
        <line x1={130} y1={136} x2={158} y2={140} />
      </g>
      <Mouth x={100} y={138} mood={mood} talk={talk} w={0.8} />
    </g>
  );
}

/** Small preview used by the app's help panel. */
export function CharacterThumb({ who, mood = 'happy' }: { who: string; mood?: string }) {
  const face: FaceProps = { mood, blink: 1, talk: 0, t: 0, pose: 'idle' };
  const body = bodyOf(who, face);
  return (
    <svg viewBox="0 0 200 250" width="100%" height="100%">
      {body}
    </svg>
  );
}

export { ramp };

function bodyOf(who: string, face: FaceProps) {
  switch (who) {
    case 'nova': return <Nova {...face} />;
    case 'bolt': return <Bolt {...face} />;
    case 'mo': return <Mo {...face} />;
    case 'bowie': return <Bowie {...face} />;
    case 'hoot': return <Hoot {...face} />;
    default: return <Pip {...face} />;
  }
}

// ── Bowie: a satin bowerbird (Bowerbird's own mascot) ────────────
function Bowie({ mood, blink, talk, t, pose, color }: FaceProps) {
  const body = color ?? '#23306B';
  const sheen = tint(body, 0.35);
  const dark = tint(body, -0.3);
  const wing = (side: number) => {
    const a = armAngle(pose, side, t) * 0.8;
    const sx = side > 0 ? 156 : 44;
    return (
      <g transform={`rotate(${a} ${sx} 140)`}>
        <path d={`M ${sx} 132 q ${side * 26} 40 ${side * 6} 82 q ${-side * 22} -24 ${-side * 6} -82 Z`} fill={dark} />
      </g>
    );
  };
  const open = talk * 6;
  const eye = (x: number) => (
    <g>
      <circle cx={x} cy={120} r={17} fill="#C4B5FD" />
      <circle cx={x} cy={120} r={12.5} fill="#fff" />
      <Eye x={x} y={121} mood={mood} blink={blink} r={7.5} fill="#3B0764" />
    </g>
  );
  return (
    <g>
      <g stroke="#E9C46A" strokeWidth={5} strokeLinecap="round">
        <line x1={86} y1={222} x2={82} y2={242} />
        <line x1={114} y1={222} x2={118} y2={242} />
      </g>
      <path d="M 100 196 L 70 246 L 100 232 L 130 246 Z" fill={dark} />
      {wing(-1)}
      {wing(1)}
      <path d="M 96 62 Q 92 34 112 40 Q 100 46 108 64" fill={dark} />
      <ellipse cx={100} cy={146} rx={66} ry={80} fill={body} />
      <path d="M 58 110 Q 70 76 104 70" stroke={sheen} strokeWidth={8} fill="none" strokeLinecap="round" opacity={0.6} />
      <ellipse cx={100} cy={182} rx={38} ry={34} fill={tint(body, 0.12)} />
      <Brows lx={78} rx={122} y={98} mood={mood} color="#C4B5FD" />
      {eye(78)}
      {eye(122)}
      <Blush x={62} y={148} mood={mood} />
      <Blush x={138} y={148} mood={mood} />
      <path d={`M 88 140 L 112 140 L 100 ${156 - open * 0.3} Z`} fill="#F4E285" stroke="#C9A227" strokeWidth={2} strokeLinejoin="round" />
      <path d={`M 91 ${145 + open} L 109 ${145 + open} L 100 ${157 + open} Z`} fill="#E9C46A" stroke="#C9A227" strokeWidth={2} strokeLinejoin="round" />
      {/* a blue twig, the bowerbird's favourite thing */}
      {pose === 'idle' && <g transform={`rotate(${Math.sin(t * 0.08) * 4} 152 188)`}><line x1={140} y1={200} x2={176} y2={170} stroke="#3B82F6" strokeWidth={6} strokeLinecap="round" /><circle cx={178} cy={168} r={6} fill="#60A5FA" /></g>}
    </g>
  );
}

// ── Hoot: an owl teacher with glasses ───────────────────────────
function Hoot({ mood, blink, talk, t, pose, color }: FaceProps) {
  const body = color ?? '#9A6B43';
  const dark = tint(body, -0.25);
  const face = '#F6E7CB';
  const wing = (side: number) => {
    const a = armAngle(pose, side, t) * 0.75;
    const sx = side > 0 ? 158 : 42;
    return (
      <g transform={`rotate(${a} ${sx} 138)`}>
        <ellipse cx={sx + side * 2} cy={174} rx={18} ry={42} fill={dark} />
      </g>
    );
  };
  const open = talk * 7;
  const eye = (x: number) => (
    <g>
      <circle cx={x} cy={118} r={22} fill="#fff" stroke="#F59E0B" strokeWidth={4} />
      <Eye x={x} y={119} mood={mood} blink={blink} r={9} />
    </g>
  );
  return (
    <g>
      <g stroke="#E58A08" strokeWidth={5} strokeLinecap="round">
        <line x1={84} y1={224} x2={80} y2={242} />
        <line x1={116} y1={224} x2={120} y2={242} />
      </g>
      {wing(-1)}
      {wing(1)}
      <path d="M 44 84 L 50 38 L 80 70 Z" fill={dark} />
      <path d="M 156 84 L 150 38 L 120 70 Z" fill={dark} />
      <ellipse cx={100} cy={146} rx={70} ry={82} fill={body} />
      <path d="M 52 116 Q 52 74 100 74 Q 148 74 148 116 Q 148 150 100 158 Q 52 150 52 116 Z" fill={face} />
      <g fill={dark} opacity={0.35}>
        {[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => <path key={`${r}${c}`} d={`M ${70 + c * 20 - (r % 2) * 10} ${178 + r * 14} q 6 6 12 0`} stroke={dark} strokeWidth={3} fill="none" />))}
      </g>
      <Brows lx={78} rx={122} y={88} mood={mood} color={dark} />
      {eye(78)}
      {eye(122)}
      {/* glasses bridge */}
      <path d="M 96 114 Q 100 108 104 114" stroke="#334155" strokeWidth={3.5} fill="none" />
      <circle cx={78} cy={118} r={24} fill="none" stroke="#334155" strokeWidth={3.5} />
      <circle cx={122} cy={118} r={24} fill="none" stroke="#334155" strokeWidth={3.5} />
      <Blush x={60} y={142} mood={mood} />
      <Blush x={140} y={142} mood={mood} />
      <path d={`M 92 136 L 108 136 L 100 ${150 - open * 0.2} Z`} fill="#F59E0B" stroke="#B45309" strokeWidth={2} strokeLinejoin="round" />
      {talk > 0 && <path d={`M 94 ${140 + open} L 106 ${140 + open} L 100 ${150 + open} Z`} fill="#E58A08" stroke="#B45309" strokeWidth={2} strokeLinejoin="round" />}
      {mood === 'thinking' && <text x={150} y={52} fontSize={34} fontWeight={700} fill="#F59E0B">?</text>}
    </g>
  );
}
