#!/usr/bin/env node
// Renders a Bowerbird script with Remotion. Used by the app (and by tests / screenshots).
//
//   node render.mjs --bundle <dir|entry.ts> --script movie.json --out movie.mp4 [--format mp4|gif|webm|png]
//                   [--frame 120] [--stills 30,90,150 --outdir dir] [--scale 1]
//
// Prints JSON lines on stdout: {"progress":0.42} … {"done":"/path/out.mp4"} or {"error":"…"}.
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']);
    return acc;
  }, []),
);
const say = (o) => process.stdout.write(JSON.stringify(o) + '\n');

async function main() {
  const { renderMedia, renderStill, selectComposition, ensureBrowser } = await import('@remotion/renderer');
  let serveUrl = args.bundle;
  if (!serveUrl) throw new Error('--bundle missing');
  if (/\.(t|j)sx?$/.test(serveUrl)) {
    const { bundle } = await import('@remotion/bundler');
    say({ stage: 'bundling' });
    serveUrl = await bundle({ entryPoint: path.resolve(serveUrl), onProgress: () => {} });
  }
  say({ stage: 'browser' });
  await ensureBrowser({ onBrowserDownload: () => ({ onProgress: ({ percent }) => say({ stage: 'download-browser', progress: percent }), version: null }) });
  const script = JSON.parse(fs.readFileSync(args.script, 'utf8'));
  const inputProps = { script };
  const composition = await selectComposition({ serveUrl, id: 'Movie', inputProps });
  const scale = Number(args.scale ?? 1);
  const format = (args.format ?? path.extname(args.out ?? '').slice(1) ?? 'mp4').toLowerCase();

  if (args.sheet) {
    // contact sheet: N frames spread over the movie, tiled 2 per row (needs ffmpeg)
    // "--sheet stops": the end of every step (diagrams), at most 8; "--sheet N": N frames spread evenly
    const last = composition.durationInFrames - 1;
    let frames;
    if (args.sheet === 'stops') {
      let st = (composition.props?.stops ?? []).map((f) => Math.min(last, f));
      if (st.length > 8) st = Array.from({ length: 8 }, (_, i) => st[Math.round((i * (st.length - 1)) / 7)]);
      frames = st.length ? st : [last];
    } else {
      const n = Number(args.sheet);
      frames = Array.from({ length: n }, (_, k) => Math.round(((k + 0.85) / n) * last));
    }
    const dir = fs.mkdtempSync(path.join(path.dirname(path.resolve(args.out)), '.sheet-'));
    const files = [];
    for (let k = 0; k < frames.length; k++) {
      const frame = frames[k];
      const file = path.join(dir, `${k}.png`);
      await renderStill({ composition, serveUrl, inputProps, frame, output: file, scale: Number(args.scale ?? 0.5) });
      files.push(file);
    }
    if (files.length === 1) { fs.copyFileSync(files[0], args.out); fs.rmSync(dir, { recursive: true, force: true }); say({ done: args.out, frames: composition.durationInFrames }); return; }
    if (files.length % 2) files.push(files[files.length - 1]);
    const { execFileSync } = await import('node:child_process');
    const inputs = files.flatMap((f) => ['-i', f]);
    const rows = [];
    let fc = '';
    for (let r = 0; r < files.length / 2; r++) { fc += `[${2 * r}][${2 * r + 1}]hstack[r${r}];`; rows.push(`[r${r}]`); }
    fc += rows.length > 1 ? `${rows.join('')}vstack=inputs=${rows.length}` : 'null';
    if (rows.length === 1) fc = `[0][1]hstack`;
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', fc, args.out]);
    fs.rmSync(dir, { recursive: true, force: true });
    say({ done: args.out, frames: composition.durationInFrames });
    return;
  }
  if (args.stills) {
    const dir = args.outdir ?? '.';
    fs.mkdirSync(dir, { recursive: true });
    const frames = String(args.stills).split(',').map(Number);
    const out = [];
    for (const f of frames) {
      const file = path.join(dir, `frame-${String(f).padStart(5, '0')}.png`);
      await renderStill({ composition, serveUrl, inputProps, frame: Math.min(f, composition.durationInFrames - 1), output: file, scale });
      out.push(file);
    }
    say({ done: out, frames: composition.durationInFrames, fps: composition.fps });
    return;
  }
  if (format === 'png' || format === 'jpg' || format === 'jpeg') {
    // a diagram's picture is its finished state: the last step's end
    const stops = composition.props?.stops ?? [];
    const isDiagram = Array.isArray(script.scenes) && script.scenes.some((s) => s && s.diagram);
    const def = isDiagram && stops.length ? composition.durationInFrames - 1 : 0;
    const frame = Math.min(Number(args.frame ?? def), composition.durationInFrames - 1);
    await renderStill({ composition, serveUrl, inputProps, frame, output: args.out, scale, imageFormat: format === 'png' ? 'png' : 'jpeg' });
    say({ done: args.out });
    return;
  }
  const codec = format === 'gif' ? 'gif' : format === 'webm' ? 'vp8' : 'h264';
  say({ stage: 'rendering', frames: composition.durationInFrames });
  await renderMedia({
    composition,
    serveUrl,
    codec,
    inputProps,
    outputLocation: args.out,
    scale: format === 'gif' ? Math.min(scale, 0.5) : scale,
    everyNthFrame: format === 'gif' ? 2 : 1,
    concurrency: args.concurrency ? Number(args.concurrency) : null,
    onProgress: ({ progress }) => say({ progress: Math.round(progress * 1000) / 1000 }),
  });
  say({ done: args.out });
}

main().catch((e) => {
  say({ error: String(e?.stack ?? e) });
  process.exit(1);
});
