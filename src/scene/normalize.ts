// Turns a loose movie script (what a model writes) into a fully laid-out, timed movie.
// Never throws: unknown things are dropped and reported in `warnings`.
import { THEMES, color, PALETTE, PALETTE_ORDER, type Theme } from './theme';
import { graphemes } from './graphemes';
import { diagramScene } from '../diagram/scene';
import { readTime } from '../diagram/timeline';

export { graphemes };

export type El = {
  i: number;
  id: string;
  type: string;
  x: number; // centre, px
  y: number;
  w: number;
  h: number;
  at: number; // frames from scene start
  until: number | null;
  enter: string;
  exit: string;
  emph: { at: number; effect: string }[];
  color: string;
  scale: number;
  p: any; // the script's own fields
  done: number; // frames after `at` until its own animation is finished
};

export type Caption = { at: number; until: number; text: string };
export type Cam = { at: number; x: number; y: number; zoom: number };

export type NScene = {
  index: number;
  start: number; // frames from movie start
  dur: number;
  title: string;
  sub: string;
  captions: Caption[];
  els: El[];
  transition: string;
  camera: Cam[];
  bg: string | null;
  stops: number[]; // frames from scene start where a step ends (the step player pauses there)
};

export type NMovie = {
  title: string;
  W: number;
  H: number;
  fps: number;
  u: number; // 1 unit = 1px at 1080 short side
  theme: Theme;
  accent: string;
  scenes: NScene[];
  total: number;
  progressBar: boolean;
  warnings: string[];
  stops: number[]; // frames from movie start
};

export const ASPECTS: Record<string, [number, number]> = {
  '16:9': [1920, 1080],
  '9:16': [1080, 1920],
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
};

const TYPE_ALIASES: Record<string, string> = {
  box: 'node', card: 'node', service: 'node', block: 'node', shape: 'node',
  label: 'text', paragraph: 'text', heading: 'title', headline: 'title',
  chart: 'bar', 'bar-chart': 'bar', bars: 'bar', 'line-chart': 'line', 'pie-chart': 'pie', donut: 'pie',
  number: 'counter', stat: 'counter', kpi: 'counter',
  bullets: 'list', checklist: 'list',
  bubble: 'callout', note: 'callout', speech: 'callout', tip: 'callout',
  edge: 'arrow', connector: 'arrow', link: 'arrow', connection: 'arrow',
  person: 'character', avatar: 'character', mascot: 'character',
  token: 'packet', message: 'packet', dot: 'packet',
  console: 'terminal', shell: 'terminal', snippet: 'code',
  progressbar: 'progress', bar_progress: 'progress',
  drawing: 'svg',
};

export const TYPES = [
  'title', 'text', 'node', 'icon', 'emoji', 'character', 'arrow', 'packet', 'steps', 'timeline', 'list',
  'bar', 'line', 'pie', 'counter', 'progress', 'code', 'terminal', 'table', 'callout', 'svg',
];

const POINT = new Set(['node', 'icon', 'emoji', 'character', 'counter', 'callout', 'progress']);
const CONNECTOR = new Set(['arrow', 'packet']);

const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : d);
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : d);
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : v == null ? [] : [v]);

export function normType(t: unknown): string {
  const k = str(t).trim().toLowerCase().replace(/\s+/g, '-');
  if (TYPES.includes(k)) return k;
  return TYPE_ALIASES[k] ?? TYPE_ALIASES[k.replace(/-/g, '')] ?? k;
}

/** Accepts the script as an object or JSON text (also inside a ```json fence). */
export function parseScript(input: unknown): any {
  if (typeof input !== 'string') return input;
  let t = input.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  return JSON.parse(t);
}

export function normalize(input: unknown, opts: { fps?: number } = {}): NMovie {
  const warnings: string[] = [];
  let m: any;
  try {
    m = parseScript(input) ?? {};
  } catch (e) {
    warnings.push(`JSON: ${(e as Error).message}`);
    m = {};
  }
  if (Array.isArray(m)) m = { scenes: m };
  const [W, H] = ASPECTS[str(m.aspect, '16:9')] ?? ASPECTS['16:9'];
  const fps = opts.fps ?? 30;
  const u = Math.min(W, H) / 1080;
  const theme = THEMES[str(m.theme, 'light').toLowerCase()] ?? THEMES.light;
  const accent = color(m.accent, PALETTE.blue);
  const sec = (s: number) => Math.round(s * fps);

  let scenesIn = arr(m.scenes);
  if (!scenesIn.length && Array.isArray(m.elements)) scenesIn = [{ elements: m.elements, title: m.title }];
  if (!scenesIn.length) warnings.push('no scenes');

  const scenes: NScene[] = [];
  let start = 0;
  scenesIn.forEach((sIn: any, si: number) => {
    const s = normScene(sIn ?? {}, si);
    s.start = start;
    start += s.dur;
    scenes.push(s);
  });

  function normScene(sIn: any, si: number): NScene {
    if (sIn.diagram) return diagramNScene(sIn, si);
    const title = str(sIn.title);
    const sub = str(sIn.subtitle ?? sIn.sub);
    const capIn = sIn.captions ?? sIn.caption ?? sIn.narration ?? sIn.subtitle_text;
    const hasCaption = capIn != null && capIn !== '';
    const top = title ? H * (W > H ? 0.2 : 0.15) : H * 0.08;
    const bottom = hasCaption ? H * (W > H ? 0.84 : 0.86) : H * 0.93;

    // 1. elements with types, ids, sizes
    const els: El[] = [];
    let colorI = 0;
    arr(sIn.elements ?? sIn.items ?? sIn.objects).forEach((raw: any, i: number) => {
      if (!raw || typeof raw !== 'object') return;
      const type = normType(raw.type ?? raw.kind ?? (raw.from && raw.to ? 'arrow' : raw.code ? 'code' : 'node'));
      if (!TYPES.includes(type)) {
        warnings.push(`scene ${si + 1}: unknown element type "${raw.type}"`);
        return;
      }
      const scale = Math.max(0.3, Math.min(3, num(raw.scale, sizeWord(raw.size))));
      const autoColor = type === 'node' || type === 'icon' || type === 'counter' ? PALETTE[PALETTE_ORDER[colorI++ % PALETTE_ORDER.length]] : accent;
      const [w0, h0] = baseSize(type, raw);
      const wPct = num(raw.w ?? raw.width, NaN);
      const hPct = num(raw.h ?? raw.height, NaN);
      const w = isFinite(wPct) && wPct > 0 && wPct <= 100 ? (wPct / 100) * W : w0 * scale;
      const h = isFinite(hPct) && hPct > 0 && hPct <= 100 ? (hPct / 100) * H : h0 * scale * (isFinite(wPct) && wPct <= 100 ? (wPct / 100) * W / (w0 * scale) : 1);
      const hasPos = raw.x != null && raw.y != null && isFinite(num(raw.x, NaN)) && isFinite(num(raw.y, NaN));
      els.push({
        i,
        id: str(raw.id, `e${i + 1}`),
        type,
        x: hasPos ? (Math.max(0, Math.min(100, num(raw.x, 50))) / 100) * W : NaN,
        y: hasPos ? (Math.max(0, Math.min(100, num(raw.y, 50))) / 100) * H : NaN,
        w,
        h,
        at: raw.at != null ? sec(Math.max(0, num(raw.at, 0))) : -1,
        until: raw.until != null && isFinite(num(raw.until, NaN)) ? sec(num(raw.until, 0)) : null,
        enter: str(raw.enter ?? raw.animation ?? raw.animate, defaultEnter(type)).toLowerCase(),
        exit: str(raw.exit, 'fade').toLowerCase(),
        emph: arr(raw.emphasis ?? raw.emphasize ?? raw.highlight_at).flatMap((e: any) =>
          typeof e === 'number' ? [{ at: sec(e), effect: 'pulse' }] : e && typeof e === 'object' ? [{ at: sec(num(e.at, 1)), effect: str(e.effect ?? e.type, 'pulse') }] : [],
        ),
        color: color(raw.color, autoColor),
        scale,
        p: raw,
        done: 0,
      });
    });

    // 2. layout of elements without a position
    // keep auto-placed elements clear of ones the script put at the sides
    let left = W * 0.05, right = W * 0.95;
    let bottomFree = bottom;
    for (const e of els) {
      if (isNaN(e.x) || CONNECTOR.has(e.type)) continue;
      if (e.y + e.h / 2 < top || e.y - e.h / 2 > bottom) continue;
      // tall frames: someone standing at the bottom takes height, not width
      if (W < H && e.y > H * 0.55) { bottomFree = Math.min(bottomFree, e.y - e.h / 2 - 30 * u); continue; }
      // a talking character's bubble opens towards the middle (landscape), so reserve room for it too
      const bubble = e.type === 'character' && W >= H && (e.p.say || (Array.isArray(e.p.script) && e.p.script.some((x: any) => x?.say)))
        ? Math.min(W * 0.4, 600 * u, 60 * u + Math.max(graphemes(str(e.p.say)).length, ...arr(e.p.script).map((x: any) => graphemes(str(x?.say)).length)) * 22 * u) - e.w * 0.14
        : 0;
      if (e.x > W * 0.62) right = Math.min(right, e.x - e.w / 2 - bubble - 40 * u);
      else if (e.x < W * 0.38) left = Math.max(left, e.x + e.w / 2 + bubble + 40 * u);
    }
    if (right - left < W * 0.4) { left = W * 0.05; right = W * 0.95; }
    if (bottomFree - top < (bottom - top) * 0.45) bottomFree = bottom;
    layout(els.filter((e) => !CONNECTOR.has(e.type) && !(e.type === 'callout' && e.p.target) && isNaN(e.x)), top, bottomFree, left, right);
    for (const e of els) {
      if (e.type === 'callout' && e.p.target && isNaN(e.x)) {
        const t = find(els, e.p.target);
        if (t && !isNaN(t.x)) {
          e.x = Math.min(W - e.w / 2 - 20 * u, Math.max(e.w / 2 + 20 * u, t.x + t.w * 0.35));
          e.y = t.y - t.h / 2 - e.h / 2 - 34 * u;
          if (e.y - e.h / 2 < 10 * u) e.y = t.y + t.h / 2 + e.h / 2 + 34 * u;
        } else {
          e.x = W / 2;
          e.y = H * 0.25;
        }
      }
    }

    // 2b. a block the script placed on top of a character gives way to it
    for (const c of els) {
      if (c.type !== 'character' || isNaN(c.x)) continue;
      for (const b of els) {
        if (b === c || isNaN(b.x) || POINT.has(b.type) || CONNECTOR.has(b.type)) continue;
        const overlapX = Math.min(b.x + b.w / 2, c.x + c.w * 0.4) - Math.max(b.x - b.w / 2, c.x - c.w * 0.4);
        const overlapY = Math.min(b.y + b.h / 2, c.y + c.h / 2) - Math.max(b.y - b.h / 2, c.y - c.h / 2);
        if (overlapX <= 0 || overlapY <= 0) continue;
        let l = b.x - b.w / 2, r = b.x + b.w / 2;
        if (c.x < b.x) l = Math.max(l, c.x + c.w * 0.4 + 30 * u);
        else r = Math.min(r, c.x - c.w * 0.4 - 30 * u);
        if (r - l >= b.w * 0.45) { b.w = r - l; b.x = (l + r) / 2; }
      }
    }

    // 3. timing
    let cursor = 0.4;
    const step = num(sIn.pace, 0.6);
    for (const e of els) {
      e.done = sec(intrinsic(e));
      if (CONNECTOR.has(e.type)) continue;
      if (e.at < 0) {
        e.at = sec(cursor);
        cursor += step;
      } else cursor = Math.max(cursor, e.at / fps + step);
    }
    for (const e of els) {
      if (!CONNECTOR.has(e.type)) continue;
      const a = find(els, e.p.from);
      const b = find(els, e.p.to);
      if (!a || !b) {
        warnings.push(`scene ${si + 1}: ${e.type} "${e.id}" points at "${!a ? e.p.from : e.p.to}" which does not exist`);
        e.type = 'dead';
        continue;
      }
      e.p._from = a.id;
      e.p._to = b.id;
      const ready = Math.max(a.at, b.at) + sec(e.type === 'packet' ? 0.6 : 0.3);
      if (e.at < 0) e.at = Math.max(a.at, b.at) + sec(e.type === 'packet' ? 1.1 : 0.5);
      else e.at = Math.max(e.at, ready); // never draw towards something that isn't there yet
    }
    const live = els.filter((e) => e.type !== 'dead');

    // 4. captions
    const captions: Caption[] = [];
    const capList = Array.isArray(capIn) ? capIn : hasCaption ? [{ at: 0, text: capIn }] : [];
    capList.forEach((c: any, k: number) => {
      const text = typeof c === 'string' ? c : str(c?.text);
      if (!text) return;
      const at = typeof c === 'string' ? (k === 0 ? 0 : -1) : sec(num(c.at, 0));
      captions.push({ at: at < 0 ? 0 : at, until: -1, text });
    });
    if (capList.length > 1 && capList.every((c: any) => typeof c === 'string')) {
      // plain list: spread over the scene later
      captions.forEach((c, k) => (c.at = -k - 1));
    }

    // 5. duration
    let end = sec(2.5);
    for (const e of live) end = Math.max(end, e.at + e.done + sec(2));
    for (const c of captions) end = Math.max(end, Math.max(0, c.at) + sec(graphemes(c.text).length * 0.07 + 1.2));
    const totalCapRead = captions.reduce((a, c) => a + graphemes(c.text).length * 0.07 + 1, 0);
    end = Math.max(end, sec(totalCapRead + 0.5));
    let dur = sIn.duration != null ? sec(Math.max(1, Math.min(120, num(sIn.duration, 5)))) : Math.min(end, sec(60));
    dur = Math.max(dur, sec(1));
    if (captions.some((c) => c.at < 0)) {
      const n = captions.length;
      captions.forEach((c, k) => (c.at = Math.round((dur * k) / n)));
    }
    captions.sort((a, b) => a.at - b.at);
    captions.forEach((c, k) => (c.until = k + 1 < captions.length ? captions[k + 1].at : dur));

    // 6. camera
    const camera: Cam[] = [];
    for (const c of arr(sIn.camera ?? sIn.zoom)) {
      if (!c || typeof c !== 'object') continue;
      const t = c.target ? find(live, c.target) : null;
      camera.push({
        at: sec(num(c.at, 0)),
        x: t ? t.x : c.x != null ? (num(c.x, 50) / 100) * W : W / 2,
        y: t ? t.y : c.y != null ? (num(c.y, 50) / 100) * H : H / 2,
        zoom: Math.max(0.5, Math.min(4, num(c.zoom ?? c.scale, 1.6))),
      });
    }
    camera.sort((a, b) => a.at - b.at);

    return {
      index: si,
      start: 0,
      dur,
      title,
      sub,
      captions,
      els: live,
      transition: str(sIn.transition, si === 0 ? 'none' : 'fade').toLowerCase(),
      camera,
      bg: sIn.background ? color(sIn.background, '') || null : null,
      stops: [dur],
    };
  }

  function diagramNScene(sIn: any, si: number): NScene {
    const title = str(sIn.title);
    const sub = str(sIn.subtitle ?? sIn.sub);
    const ds = diagramScene(sIn, fps);
    for (const w of ds.model.warnings) warnings.push(`scene ${si + 1}: ${w}`);
    const top = title ? H * (W > H ? (sub ? 0.2 : 0.165) : 0.14) : H * 0.05;
    const bottom = ds.captions.length ? H * (W > H ? 0.855 : 0.87) : H * 0.96;
    const box = { x: W * 0.03, y: top, w: W * 0.94, h: bottom - top };
    // a presenter character beside the diagram, reacting to each step
    const mz = mascotOf(sIn.mascot ?? sIn.presenter ?? sIn.diagram?.mascot);
    let mascotEl: El | null = null;
    if (mz) {
      const ch = Math.min(H * (W > H ? 0.4 : 0.2), 430 * u) * mz.size;
      const cw = ch * 0.8;
      let cx: number, cy: number;
      if (W > H) {
        const reserve = cw + W * 0.02;
        if (mz.side === 'left') { box.x += reserve; cx = W * 0.012 + cw / 2; } else cx = W - W * 0.012 - cw / 2;
        box.w -= reserve;
        cy = bottom - ch / 2 - 8 * u;
      } else {
        box.h -= ch * 0.85;
        cx = mz.side === 'left' ? W * 0.06 + cw / 2 : W * 0.94 - cw / 2;
        cy = bottom - ch / 2 - 8 * u;
      }
      const steps = ds.tl.steps;
      const script = steps.map((st, k) => {
        const own = ds.model.steps[k]?.mascot;
        const focus = st.focusNodes.length || st.flows.length;
        const mood = own?.mood || (k === 0 ? mz.mood : k === steps.length - 1 && steps.length > 1 ? 'excited' : focus ? 'neutral' : 'happy');
        const pose = own?.pose || (k === 0 ? 'wave' : k === steps.length - 1 && steps.length > 1 ? 'cheer' : focus ? 'point' : 'idle');
        return { at: st.start / fps, mood, pose, say: own?.say ?? '' };
      });
      const talk = mz.talk ? steps.filter((st) => st.say).map((st) => [st.start / fps, (st.start + Math.min(st.end - st.start, readTime(st.say) * fps * 0.8)) / fps]) : [];
      mascotEl = {
        i: 1, id: 'mascot', type: 'character', x: cx, y: cy, w: cw, h: ch, at: 0, until: null, enter: 'pop', exit: 'none', emph: [],
        color: accent, scale: mz.size, p: { who: mz.who, color: mz.color || undefined, facing: mz.side === 'left' ? 'right' : 'left', mood: mz.mood, script, talk }, done: 20,
      };
    }
    let dur = sIn.duration != null ? sec(Math.max(1, Math.min(300, num(sIn.duration, 5)))) : ds.tl.dur;
    dur = Math.max(dur, sec(1));
    const captions = ds.captions.map((c, k) => ({ at: c.at, until: k === ds.captions.length - 1 ? Math.max(c.until, dur - sec(0.3)) : c.until, text: c.text }));
    const el: El = {
      i: 0, id: 'diagram', type: 'diagram',
      x: box.x + box.w / 2, y: box.y + box.h / 2, w: box.w, h: box.h,
      at: 0, until: null, enter: 'none', exit: 'none', emph: [], color: accent, scale: 1,
      p: { ds }, done: ds.tl.dur,
    };
    return {
      index: si, start: 0, dur, title, sub, captions, els: mascotEl ? [el, mascotEl] : [el],
      transition: str(sIn.transition, si === 0 ? 'none' : 'fade').toLowerCase(),
      camera: [], bg: sIn.background ? color(sIn.background, '') || null : null,
      // stop just before the caption starts fading out
      stops: ds.tl.steps.map((s) => Math.min(dur - 1, s.end - 7)).filter((x, i, a) => i === 0 || x > a[i - 1]),
    };
  }

  function mascotOf(v: any): { who: string; side: string; mood: string; color: string; size: number; talk: boolean } | null {
    if (!v) return null;
    if (v === true) v = 'bowie';
    if (typeof v === 'string') v = { who: v };
    if (typeof v !== 'object') return null;
    const who = str(v.who ?? v.name ?? v.character, 'bowie').toLowerCase();
    return {
      who,
      side: /left|ซ้าย/i.test(str(v.side ?? v.position ?? v.at)) ? 'left' : 'right',
      mood: str(v.mood, 'happy'),
      color: v.color ? color(v.color, '') : '',
      size: Math.max(0.6, Math.min(1.4, sizeWord(v.size ?? 1))),
      talk: v.talk !== false,
    };
  }

  function sizeWord(s: unknown): number {
    if (typeof s === 'number') return s;
    return ({ xs: 0.6, s: 0.8, small: 0.8, m: 1, medium: 1, l: 1.25, large: 1.25, xl: 1.6, huge: 2 } as Record<string, number>)[str(s).toLowerCase()] ?? 1;
  }

  function baseSize(type: string, p: any): [number, number] {
    const items = arr(p.items ?? p.data ?? p.steps);
    switch (type) {
      case 'node': {
        const shape = str(p.shape).toLowerCase();
        if (shape === 'circle') return [210 * u, 210 * u];
        if (shape === 'diamond') return [300 * u, 210 * u];
        if (shape === 'pill') return [300 * u, 110 * u];
        const hasIcon = p.icon || p.emoji;
        return [320 * u, (hasIcon ? 186 : 128) * u + (p.sub || p.text ? 46 * u : 0)];
      }
      case 'icon':
      case 'emoji':
        return [170 * u, (150 + (p.label ? 50 : 0)) * u];
      case 'character':
        return [300 * u, 380 * u];
      case 'counter':
        return [440 * u, 230 * u];
      case 'progress':
        return [Math.min(W * 0.7, 760 * u), 120 * u];
      case 'callout':
        return [Math.min(W * 0.6, 440 * u), Math.max(120, 60 + graphemes(str(p.text)).length * 1.9) * u];
      case 'text': {
        const size = textSize(p.size);
        const w = Math.min(W * 0.84, 1500 * u);
        const chars = graphemes(str(p.text)).length;
        const lines = Math.max(1, Math.ceil((chars * size * 0.52) / w) + (str(p.text).match(/\n/g)?.length ?? 0));
        return [w, lines * size * 1.45 + 10 * u];
      }
      case 'title':
        return [W * 0.86, (p.sub || p.subtitle ? 280 : 190) * u];
      case 'steps': {
        const n = Math.max(1, items.length);
        if (W < H) return [W * 0.86, n * 190 * u];
        return [W * 0.92, 330 * u];
      }
      case 'timeline':
        if (W < H) return [W * 0.86, Math.max(1, items.length) * 170 * u];
        return [W * 0.92, 340 * u];
      case 'list':
        return [Math.min(W * 0.78, 1250 * u), Math.max(1, items.length) * 84 * u];
      case 'bar':
      case 'line':
      case 'pie':
        return [Math.min(W * 0.66, 1150 * u), Math.min(H * 0.56, 600 * u)];
      case 'code': {
        const lines = str(p.code).split('\n').length;
        return [Math.min(W * 0.78, 1300 * u), Math.min(H * 0.8, (lines * 46 + 100) * u)];
      }
      case 'terminal': {
        const lines = arr(p.lines).reduce((a: number, l: any) => a + (typeof l === 'string' ? 1 : (l?.cmd ? 1 : 0) + str(l?.out).split('\n').length), 0);
        return [Math.min(W * 0.74, 1250 * u), Math.min(H * 0.8, (lines * 46 + 110) * u)];
      }
      case 'table': {
        const rows = arr(p.rows).length;
        return [Math.min(W * 0.8, 1350 * u), (rows + 1) * 74 * u + 10 * u];
      }
      case 'svg':
        return [560 * u, 420 * u];
      default:
        return [300 * u, 150 * u];
    }
  }

  function textSize(s: unknown): number {
    const map: Record<string, number> = { s: 38, small: 38, m: 50, medium: 50, l: 66, large: 66, xl: 92 };
    return (typeof s === 'number' ? s : map[str(s).toLowerCase()] ?? 50) * u;
  }

  function defaultEnter(type: string): string {
    if (type === 'arrow') return 'draw';
    if (type === 'title' || type === 'text' || type === 'list') return 'up';
    if (type === 'character' || type === 'callout' || type === 'node' || type === 'icon' || type === 'emoji') return 'pop';
    return 'fade';
  }

  function intrinsic(e: El): number {
    const p = e.p;
    const n = arr(p.items ?? p.data ?? p.steps ?? p.rows).length;
    const interval = num(p.interval, 0.9);
    switch (e.type) {
      case 'steps':
      case 'timeline':
      case 'list':
      case 'table':
        return n * interval + 0.6;
      case 'code':
        return p.typing === false ? 0.8 : Math.min(14, str(p.code).length / num(p.speed, 40)) + 0.5;
      case 'terminal':
        return arr(p.lines).reduce((a: number, l: any) => a + (typeof l === 'string' ? 0.5 : str(l?.cmd).length / 22 + 0.6), 0.3);
      case 'counter':
        return num(p.duration, 1.6);
      case 'character':
        return p.say ? graphemes(str(p.say)).length * 0.055 + 1.2 : 0.8;
      case 'callout':
        return graphemes(str(p.text)).length * 0.03 + 0.6;
      case 'bar':
      case 'line':
      case 'pie':
        return 1.8;
      case 'packet':
        return num(p.duration, 1.4);
      default:
        return 0.8;
    }
  }

  function layout(items: El[], top: number, bottom: number, left: number, right: number) {
    if (!items.length) return;
    const availW = right - left;
    for (const e of items) {
      if (!POINT.has(e.type) && e.w > availW) {
        const k = availW / e.w;
        e.w = availW;
        if (e.type === 'bar' || e.type === 'line' || e.type === 'pie' || e.type === 'title' || e.type === 'text') e.h *= Math.max(k, 0.8);
      }
    }
    const maxPer = W > H * 1.2 ? 5 : W < H * 0.9 ? 2 : 3;
    const rows: El[][] = [];
    let cur: El[] = [];
    for (const e of items) {
      if (POINT.has(e.type)) {
        cur.push(e);
        if (cur.length >= maxPer) {
          rows.push(cur);
          cur = [];
        }
      } else {
        if (cur.length) rows.push(cur);
        cur = [];
        rows.push([e]);
      }
    }
    if (cur.length) rows.push(cur);
    const gapY = 56 * u;
    const gapX = 90 * u;
    // fit each row horizontally
    for (const r of rows) {
      const tw = r.reduce((a, e) => a + e.w, 0) + gapX * (r.length - 1);
      if (tw > availW) {
        const k = (availW - gapX * (r.length - 1)) / r.reduce((a, e) => a + e.w, 0);
        r.forEach((e) => { e.w *= k; e.h *= Math.max(k, 0.75); e.scale *= k; });
      }
    }
    const rowH = rows.map((r) => Math.max(...r.map((e) => e.h)));
    const avail = bottom - top;
    let total = rowH.reduce((a, b) => a + b, 0) + gapY * (rows.length - 1);
    if (total > avail) {
      const k = (avail - gapY * (rows.length - 1)) / rowH.reduce((a, b) => a + b, 0);
      rows.forEach((r, ri) => {
        rowH[ri] *= k;
        r.forEach((e) => { e.h *= k; if (POINT.has(e.type)) { e.w *= k; e.scale *= k; } });
      });
      total = avail;
    }
    let y = top + (avail - total) / 2;
    rows.forEach((r, ri) => {
      const tw = r.reduce((a, e) => a + e.w, 0) + gapX * (r.length - 1);
      let x = left + (availW - tw) / 2;
      for (const e of r) {
        e.x = x + e.w / 2;
        e.y = y + rowH[ri] / 2;
        x += e.w + gapX;
      }
      y += rowH[ri] + gapY;
    });
  }

  return {
    title: str(m.title, 'Untitled'),
    W,
    H,
    fps,
    u,
    theme,
    accent,
    scenes,
    total: Math.max(1, start),
    progressBar: m.progress !== false,
    warnings,
    stops: scenes.flatMap((s) => (s.stops.length ? s.stops : [s.dur]).map((x) => s.start + x)).filter((x, i, a) => i === 0 || x > a[i - 1]),
  };
}

export function find(els: El[], ref: unknown): El | undefined {
  if (ref == null) return undefined;
  const r = str(ref).trim().toLowerCase();
  if (!r) return undefined;
  return (
    els.find((e) => e.id.toLowerCase() === r) ??
    els.find((e) => str(e.p.label ?? e.p.text ?? e.p.title ?? e.p.name).trim().toLowerCase() === r)
  );
}
