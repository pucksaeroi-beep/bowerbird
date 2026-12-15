// Themes and the colour palette that a movie script can name ("blue", "green", ...).

export type Theme = {
  name: string;
  bg: string;
  bgImage?: string;
  fg: string;
  muted: string;
  card: string;
  cardBorder: string;
  shadow: string;
  line: string;
  codeBg: string;
  captionBg: string;
  captionFg: string;
  dark: boolean;
};

export const THEMES: Record<string, Theme> = {
  light: {
    name: 'light',
    bg: '#F6F4EF',
    bgImage: 'radial-gradient(rgba(30,30,40,0.09) 1.6px, transparent 1.6px)',
    fg: '#1C1C22',
    muted: '#6B6B76',
    card: '#FFFFFF',
    cardBorder: 'rgba(20,20,40,0.08)',
    shadow: '0 10px 30px rgba(30,30,60,0.10), 0 2px 6px rgba(30,30,60,0.06)',
    line: '#3A3A48',
    codeBg: '#1E1F29',
    captionBg: 'rgba(20,20,28,0.82)',
    captionFg: '#FFFFFF',
    dark: false,
  },
  dark: {
    name: 'dark',
    bg: '#101217',
    bgImage: 'radial-gradient(rgba(255,255,255,0.06) 1.6px, transparent 1.6px)',
    fg: '#F1F1F5',
    muted: '#9A9AA8',
    card: '#1B1E26',
    cardBorder: 'rgba(255,255,255,0.08)',
    shadow: '0 12px 34px rgba(0,0,0,0.45)',
    line: '#C9CBD6',
    codeBg: '#0B0C10',
    captionBg: 'rgba(255,255,255,0.92)',
    captionFg: '#111111',
    dark: true,
  },
  paper: {
    name: 'paper',
    bg: '#F3EAD7',
    bgImage:
      'repeating-linear-gradient(0deg, rgba(120,90,40,0.07) 0 1.5px, transparent 1.5px 44px)',
    fg: '#2A2118',
    muted: '#7A6A55',
    card: '#FFFBF2',
    cardBorder: 'rgba(42,33,24,0.85)',
    shadow: '5px 6px 0 rgba(42,33,24,0.85)',
    line: '#2A2118',
    codeBg: '#2A2118',
    captionBg: 'rgba(42,33,24,0.88)',
    captionFg: '#FFF8E8',
    dark: false,
  },
  blueprint: {
    name: 'blueprint',
    bg: '#123B6E',
    bgImage:
      'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
    fg: '#EAF3FF',
    muted: '#A9C4E8',
    card: 'rgba(255,255,255,0.06)',
    cardBorder: 'rgba(234,243,255,0.75)',
    shadow: 'none',
    line: '#EAF3FF',
    codeBg: '#0B2748',
    captionBg: 'rgba(5,20,40,0.8)',
    captionFg: '#EAF3FF',
    dark: true,
  },
  candy: {
    name: 'candy',
    bg: '#FDEFF4',
    bgImage: 'linear-gradient(135deg, #FFE3EE 0%, #EDE4FF 55%, #DDF3FF 100%)',
    fg: '#2B2140',
    muted: '#7D6F95',
    card: '#FFFFFF',
    cardBorder: 'rgba(110,80,160,0.14)',
    shadow: '0 14px 30px rgba(140,90,200,0.18)',
    line: '#5B4A80',
    codeBg: '#2B2140',
    captionBg: 'rgba(43,33,64,0.85)',
    captionFg: '#FFFFFF',
    dark: false,
  },
};

export const PALETTE: Record<string, string> = {
  blue: '#3B82F6',
  green: '#22C55E',
  orange: '#F97316',
  red: '#EF4444',
  purple: '#8B5CF6',
  pink: '#EC4899',
  teal: '#14B8A6',
  yellow: '#EAB308',
  gray: '#64748B',
  indigo: '#6366F1',
  brown: '#A16207',
  black: '#1F2937',
};

export const PALETTE_ORDER = ['blue', 'orange', 'green', 'purple', 'pink', 'teal', 'yellow', 'red'];

export function color(c: unknown, fallback = PALETTE.blue): string {
  if (typeof c !== 'string' || !c.trim()) return fallback;
  const k = c.trim().toLowerCase();
  if (PALETTE[k]) return PALETTE[k];
  if (/^#[0-9a-f]{3,8}$/i.test(k)) return c.trim();
  return fallback;
}

/** Mix a hex colour with white (amount > 0) or black (amount < 0). */
export function tint(hex: string, amount: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6);
  const n = parseInt(full, 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const t = amount > 0 ? 255 : 0;
  const a = Math.abs(amount);
  r = Math.round(r + (t - r) * a);
  g = Math.round(g + (t - g) * a);
  b = Math.round(b + (t - b) * a);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export function alpha(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6);
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export const FONT = '"IBM Plex Sans Thai", "Helvetica Neue", system-ui, sans-serif';
export const MONO = '"JetBrains Mono", "IBM Plex Sans Thai", Menlo, monospace';
