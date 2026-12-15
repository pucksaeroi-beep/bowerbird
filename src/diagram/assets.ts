// Looks up a diagram asset by the name a model writes ("postgres", "PostgreSQL", "pg", "aws-lambda", "user").
import { BRANDS } from './brands.gen';
import { LUCIDE } from './lucide.gen';
import { iconFor } from '../scene/icons';
import CATALOG from './assets.json';

export type Asset =
  | { kind: 'brand'; name: string; title: string; hex: string; path: string }
  | { kind: 'icon'; name: string; title: string; hex: string | null; Icon: any };

type Entry = { name: string; cat: string; kind: string; title?: string; icon?: string; hex?: string; aliases: string[] };
const entries = CATALOG as Entry[];

const key = (s: string) => s.trim().toLowerCase().replace(/[\s_.]+/g, '-').replace(/[^a-z0-9#+-]/g, '');
const flat = (s: string) => key(s).replace(/-/g, '');

const INDEX = new Map<string, Entry>();
for (const e of entries) {
  for (const n of [e.name, ...e.aliases, e.title ?? '']) {
    if (!n) continue;
    if (!INDEX.has(key(n))) INDEX.set(key(n), e);
    if (!INDEX.has(flat(n))) INDEX.set(flat(n), e);
  }
}

function toAsset(e: Entry): Asset | null {
  if (e.kind === 'brand') {
    const b = BRANDS[e.name];
    return b ? { kind: 'brand', name: e.name, title: b[0], hex: b[1], path: b[2] } : null;
  }
  const Icon = LUCIDE[e.icon!];
  return Icon ? { kind: 'icon', name: e.name, title: e.title ?? e.name, hex: e.hex ?? null, Icon } : null;
}

const cache = new Map<string, Asset | null>();

export function assetFor(name: unknown): Asset | null {
  if (typeof name !== 'string' || !name.trim()) return null;
  if (cache.has(name)) return cache.get(name)!;
  const k = key(name);
  let e = INDEX.get(k) ?? INDEX.get(flat(name));
  // "aws lambda function" → try each word, longest first
  if (!e) {
    const parts = k.split('-').filter(Boolean).sort((a, b) => b.length - a.length);
    for (const p of parts) if ((e = INDEX.get(p))) break;
  }
  let a: Asset | null = e ? toAsset(e) : null;
  if (!a) {
    const Icon = iconFor(name);
    if (Icon) a = { kind: 'icon', name: k, title: k, hex: null, Icon };
  }
  cache.set(name, a);
  return a;
}

export const ASSET_NAMES = entries.map((e) => e.name);
export { entries as ASSET_CATALOG };
