// Layout and timing rules of the scene engine (src/scene/normalize.ts), plus every bundled example.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bb-')), 'normalize.mjs');
await build({ entryPoints: ['src/scene/normalize.ts'], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const { normalize } = await import(out);

const inside = (m, e) => e.x - e.w / 2 >= -1 && e.x + e.w / 2 <= m.W + 1 && e.y - e.h / 2 >= -1 && e.y + e.h / 2 <= m.H + 1;

test('auto layout keeps everything on screen, in both shapes', () => {
  for (const aspect of ['16:9', '9:16', '1:1']) {
    const m = normalize({ aspect, scenes: [{ title: 'x', caption: 'y', elements: [
      { type: 'title', text: 'Hello' },
      ...['a', 'b', 'c', 'd'].map((id) => ({ id, type: 'node', label: id, icon: 'server' })),
      { type: 'bar', data: [{ label: 'a', value: 1 }] },
    ] }] });
    for (const e of m.scenes[0].els) assert.ok(inside(m, e), `${aspect} ${e.type} off screen`);
  }
});

test('an arrow never appears before both of its ends', () => {
  const m = normalize({ scenes: [{ elements: [
    { id: 'a', type: 'node', label: 'A', x: 20, y: 50 },
    { id: 'b', type: 'node', label: 'B', x: 80, y: 50, at: 3 },
    { type: 'arrow', from: 'a', to: 'b', at: 1 },
  ] }] });
  const [, b, arrow] = m.scenes[0].els;
  assert.ok(arrow.at > b.at);
});

test('arrows can point at labels; broken arrows are dropped with a warning', () => {
  const m = normalize({ scenes: [{ elements: [
    { type: 'node', label: 'App', x: 20, y: 50 },
    { type: 'node', label: 'DB', x: 80, y: 50 },
    { type: 'arrow', from: 'App', to: 'db' },
    { type: 'arrow', from: 'App', to: 'nowhere' },
  ] }] });
  assert.equal(m.scenes[0].els.filter((e) => e.type === 'arrow').length, 1);
  assert.match(m.warnings.join(), /nowhere/);
});

test('auto-placed content keeps clear of a talking character at the side', () => {
  const m = normalize({ scenes: [{ elements: [
    { type: 'list', items: ['one', 'two', 'three'] },
    { type: 'character', who: 'pip', x: 85, y: 70, say: 'สวัสดีครับ ยินดีที่ได้รู้จัก' },
  ] }] });
  const [list, ch] = m.scenes[0].els;
  assert.ok(list.x + list.w / 2 < ch.x - ch.w / 2, 'list overlaps the character');
});

test('a block placed on a character gives way', () => {
  const m = normalize({ scenes: [{ elements: [
    { type: 'list', items: ['one', 'two'], x: 50, y: 72 },
    { type: 'character', who: 'mo', x: 14, y: 70 },
  ] }] });
  const [list, ch] = m.scenes[0].els;
  assert.ok(list.x - list.w / 2 > ch.x + ch.w * 0.4);
});

test('duration grows with content and captions; aliases work', () => {
  const m = normalize({ scenes: [
    { elements: [{ type: 'box', label: 'x' }] },
    { caption: 'ก'.repeat(120), elements: [{ type: 'bullets', items: ['a', 'b', 'c', 'd', 'e', 'f'] }] },
  ] });
  assert.equal(m.scenes[0].els[0].type, 'node');
  assert.equal(m.scenes[1].els[0].type, 'list');
  assert.ok(m.scenes[1].dur > m.scenes[0].dur);
  assert.equal(m.total, m.scenes[0].dur + m.scenes[1].dur);
});

test('bad input never throws', () => {
  for (const x of [null, '', 'not json', '{"scenes": 3}', [], { scenes: [{ elements: [null, 5, { type: 'hologram' }] }] }]) {
    const m = normalize(x);
    assert.ok(m.total >= 1);
  }
});

test('every example lays out without warnings', () => {
  for (const f of fs.readdirSync('examples')) {
    const m = normalize(JSON.parse(fs.readFileSync(path.join('examples', f), 'utf8')));
    assert.deepEqual(m.warnings, [], f);
    assert.ok(m.total / 30 > 10, `${f} is too short`);
  }
});
