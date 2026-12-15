// node dist-svg/svg.mjs --script s.json --out file.svg
// Writes one standalone SVG per diagram scene (final state, fonts embedded): file.svg, file-2.svg, …
// Prints {"done":[paths]} or {"error":"…"} as JSON.
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prepare } from '../diagram/prepare';
import { normalize } from '../scene/normalize';
import { DiagramSvg } from '../diagram/Diagram';
import { FONT } from '../scene/theme';
import th400 from '@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-thai-400-normal.woff2';
import la400 from '@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-latin-400-normal.woff2';
import th500 from '@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-thai-500-normal.woff2';
import la500 from '@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-latin-500-normal.woff2';
import th600 from '@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-thai-600-normal.woff2';
import la600 from '@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-latin-600-normal.woff2';
import th700 from '@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-thai-700-normal.woff2';
import la700 from '@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-latin-700-normal.woff2';
import mono from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2';

const THAI = 'U+0E01-0E5B,U+200C-200D,U+25CC';
const face = (fam: string, w: number, b64: string, range?: string) =>
  `@font-face{font-family:"${fam}";font-weight:${w};src:url(data:font/woff2;base64,${b64}) format("woff2");${range ? `unicode-range:${range};` : ''}}`;
const FONTS =
  face('IBM Plex Sans Thai', 400, th400, THAI) + face('IBM Plex Sans Thai', 400, la400) +
  face('IBM Plex Sans Thai', 500, th500, THAI) + face('IBM Plex Sans Thai', 500, la500) +
  face('IBM Plex Sans Thai', 600, th600, THAI) + face('IBM Plex Sans Thai', 600, la600) +
  face('IBM Plex Sans Thai', 700, th700, THAI) + face('IBM Plex Sans Thai', 700, la700) +
  face('JetBrains Mono', 400, mono);

export async function toSvgs(input: unknown): Promise<{ title: string; svg: string }[]> {
  const script = await prepare(input);
  const m = normalize(script, { fps: 30 });
  const out: { title: string; svg: string }[] = [];
  for (const s of m.scenes) {
    const el = s.els.find((e) => e.type === 'diagram');
    if (!el) continue;
    const ds = el.p.ds;
    const W = m.W, H = m.H, u = m.u;
    const title = s.title.replace(/\*\*/g, '');
    // the diagram box without the caption band (no captions in a still)
    const box = { x: el.x - el.w / 2, y: el.y - el.h / 2, w: el.w, h: Math.min(H * 0.95 - (el.y - el.h / 2), el.h + H * 0.1) };
    const inner = renderToStaticMarkup(
      <DiagramSvg model={ds.model} layout={ds.layout} tl={ds.tl} f={ds.tl.dur} fps={30} theme={m.theme} accent={m.accent} box={{ x: 0, y: 0, w: box.w, h: box.h }} standalone still />,
    ).replace('<svg ', `<svg x="${box.x}" y="${box.y}" `);
    const head = title
      ? `<rect x="${W * 0.05}" y="${H * 0.06 + 4 * u}" width="${12 * u}" height="${58 * u}" rx="${6 * u}" fill="${m.accent}"/>` +
        `<text x="${W * 0.05 + 34 * u}" y="${H * 0.06 + 52 * u}" font-size="${60 * u}" font-weight="700" fill="${m.theme.fg}">${esc(title)}</text>`
      : '';
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${FONT}'>` +
      `<style>${FONTS}</style><rect width="${W}" height="${H}" fill="${m.theme.bg}"/>${head}${inner}</svg>`;
    out.push({ title, svg });
  }
  return out;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function main() {
  const args: Record<string, string> = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i += 2) args[a[i].replace(/^--/, '')] = a[i + 1];
  const script = JSON.parse(fs.readFileSync(args.script, 'utf8'));
  const list = await toSvgs(script);
  if (!list.length) throw new Error('no diagram scenes to export as SVG (SVG is for diagram scenes)');
  const ext = path.extname(args.out);
  const base = args.out.slice(0, args.out.length - ext.length);
  const done = list.map((x, i) => {
    const p = i === 0 ? args.out : `${base}-${i + 1}${ext || '.svg'}`;
    fs.writeFileSync(p, x.svg);
    return p;
  });
  console.log(JSON.stringify({ done }));
}

if (process.argv[1] && /svg\.mjs$/.test(process.argv[1])) {
  main().catch((e) => {
    console.log(JSON.stringify({ error: String(e?.message ?? e) }));
    process.exit(1);
  });
}
