// Diagram engine: reading what a model writes, layout (ELK), timing, and the SVG exporter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-d-'));
const entry = path.join(dir, 'entry.ts');
fs.writeFileSync(entry, `
export { parseDiagram, parseEdgeText, parseRelation, flowEdges, mergeDiff } from '${path.resolve('src/diagram/model')}';
export { layoutDiagram, layoutBase, applyEdits, sizeNode } from '${path.resolve('src/diagram/layout')}';
export { buildTimeline, autoSteps } from '${path.resolve('src/diagram/timeline')}';
export { prepare } from '${path.resolve('src/diagram/prepare')}';
export { normalize } from '${path.resolve('src/scene/normalize')}';
export { patchNode, withSteps, tidyEdits, findRaw } from '${path.resolve('src/diagram/edit')}';
export { assetFor } from '${path.resolve('src/diagram/assets')}';
`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: path.join(dir, 'd.mjs'), logLevel: 'silent', jsx: 'automatic' });
const D = await import(path.join(dir, 'd.mjs'));

test('edge and relation text', () => {
  assert.deepEqual(D.parseEdgeText('a -> b -> c: hi').map((e) => [e.from, e.to, e.label]), [['a', 'b', ''], ['b', 'c', 'hi']]);
  const d = D.parseEdgeText('api --> queue: event')[0];
  assert.ok(d.dashed);
  assert.ok(D.parseEdgeText('web <-> api')[0].both);
  const r = D.parseRelation('USERS ||--o{ ORDERS : places');
  assert.deepEqual([r.from, r.to, r.card[0], r.card[1], r.label], ['USERS', 'ORDERS', 'one', 'zero-many', 'places']);
  const r2 = D.parseRelation('users.id 1--* orders.user_id');
  assert.deepEqual([r2.fromCol, r2.toCol, r2.card[1]], ['id', 'user_id', 'many']);
});

test('loose input is understood', () => {
  const d = D.parseDiagram({ kind: 'flowchart', nodes: [{ id: 'q', label: 'ok?', shape: 'if' }, 'x'], edges: ['q -> x: yes', 'q -> y'] });
  assert.equal(d.type, 'flow');
  assert.equal(d.nodes.find((n) => n.id === 'q').shape, 'decision');
  assert.ok(d.nodes.some((n) => n.id === 'y'), 'undeclared node is added');
  assert.ok(d.warnings.some((w) => w.includes('"y"')));
  const e = D.parseDiagram({ tables: [{ id: 't', columns: ['id uuid pk', 'u_id uuid fk -> u.id'] }, { id: 'u', columns: ['id pk'] }] });
  assert.equal(e.type, 'erd');
  assert.ok(e.nodes[0].cols[0].pk && e.nodes[0].cols[1].fk === 'u.id');
  assert.equal(e.edges.length, 1, 'fk column becomes a relation');
});

test('assets resolve by many names', () => {
  for (const n of ['postgres', 'PostgreSQL', 'pg', 'Redis', 'aws-lambda', 'user', 'k8s', 'Node.js']) assert.ok(D.assetFor(n), n);
  assert.equal(D.assetFor('zzqx'), null);
});

test('ELK layout: nodes inside their groups, no overlaps, edges end at boxes', async () => {
  const d = D.parseDiagram({
    groups: [{ id: 'g', label: 'Backend' }],
    nodes: [{ id: 'a', label: 'Web', asset: 'react' }, { id: 'b', label: 'API', group: 'g', asset: 'go' }, { id: 'c', label: 'DB', group: 'g', asset: 'postgres' }],
    edges: ['a -> b: REST', 'b -> c: SQL'],
  });
  const L = await D.layoutDiagram(d);
  const g = L.groups.g;
  for (const id of ['b', 'c']) {
    const n = L.nodes[id];
    assert.ok(n.x >= g.x && n.y >= g.y && n.x + n.w <= g.x + g.w && n.y + n.h <= g.y + g.h, `${id} inside group`);
  }
  const ns = Object.values(L.nodes);
  for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
    const [p, q] = [ns[i], ns[j]];
    assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, 'boxes overlap');
  }
  assert.equal(Object.keys(L.edges).length, 2);
  assert.ok(L.edges['a->b'].label);
});

test('timeline: steps reveal in order, edges wait for both ends', () => {
  const d = D.parseDiagram({ nodes: ['a', 'b', 'c'], edges: ['a -> b', 'b -> c'] }, [
    { say: 'one', show: ['a'] }, { say: 'two', show: ['b'], flow: ['a->b'] }, { say: 'three', show: ['c'], focus: ['c'] },
  ]);
  const t = D.buildTimeline(d, 30);
  assert.equal(t.steps.length, 3);
  assert.ok(t.nodeAt.a < t.nodeAt.b && t.nodeAt.b < t.nodeAt.c);
  assert.ok(t.edgeAt['a->b'] >= t.nodeAt.b);
  assert.ok(t.edgeAt['b->c'] >= t.steps[2].start);
  assert.equal(t.steps[1].flows[0].edge, 'a->b');
  assert.deepEqual(t.steps[2].focusNodes, ['c']);
});

test('every diagram example lays out and gets one stop per step', async () => {
  for (const f of fs.readdirSync('examples')) {
    const s = JSON.parse(fs.readFileSync(path.join('examples', f), 'utf8'));
    if (!s.scenes.some((x) => x.diagram)) continue;
    const p = await D.prepare(s);
    assert.ok(p.scenes.every((x) => !x.diagram || x._layout), `${f} prepared`);
    const m = D.normalize(p, { fps: 30 });
    assert.deepEqual(m.warnings, [], `${f}: ${m.warnings.join('; ')}`);
    const steps = s.scenes.reduce((a, x) => a + (x.diagram.type === 'sequence' ? x.diagram.messages.length : x.steps?.length ? x.steps.length : Math.max(1, D.autoSteps(D.parseDiagram(x.diagram)).length)), 0);
    assert.equal(m.stops.length, steps, f);
    assert.ok(m.stops.every((x, i) => x < m.total && (i === 0 || x > m.stops[i - 1])), `${f} stops`);
  }
});

test('summary: a page of text cards, one per step, nothing cut', async () => {
  const long = 'Bowerbird reads a Claude Code session, asks Haiku for the structure, then lays it out and animates every step so a person can follow it.';
  const d = D.parseDiagram({ type: 'สรุป', items: [{ title: 'ทำอะไร', text: long, asset: 'claude' }, 'จุดเดียวไม่มีหัวข้อ', { title: 'ข้อดี', points: ['ถูก', 'เร็ว'] }] });
  assert.equal(d.type, 'summary');
  assert.deepEqual(d.nodes.map((n) => n.id), ['p1', 'p2', 'p3']);
  assert.ok(d.nodes[2].sub.includes('• ถูก'));
  assert.equal(D.parseDiagram({ items: ['a', 'b'] }).type, 'summary', 'items alone means summary');
  const L = await D.layoutDiagram(d, 2.4);
  const cards = Object.values(L.nodes);
  assert.equal(cards.length, 3);
  for (const c of cards) assert.ok(!c.subLines.join('').includes('…'), 'card text is not cut');
  for (const a of cards) for (const b of cards) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, 'cards do not overlap');
  // the page fills the frame, so the text shows at least at its own size
  assert.ok(Math.min((760 * 2.4) / (L.w + 48), 760 / (L.h + 48)) >= 0.95);
  const tl = D.buildTimeline(d, 30);
  assert.equal(tl.steps.length, 3, 'one card per step');
  assert.ok(tl.steps[0].end - tl.steps[0].start > 30 * 4, 'a long card stays up long enough to read');
});

test('boxes grow with long text instead of cutting it; size makes room for more', async () => {
  const sub = 'รับคำขอจาก Claude Code ผ่าน MCP แล้วส่งต่อให้ตัวจัดวางและตัวเรนเดอร์';
  const d = D.parseDiagram({ type: 'architecture', nodes: [{ id: 'a', label: 'MCP server', sub }, { id: 'b', label: 'Big', size: 'xl', sub: sub + ' ' + sub + ' ' + sub }], edges: ['a -> b'] });
  assert.equal(d.nodes[1].size, 2.2);
  const L = await D.layoutDiagram(d);
  assert.ok(!L.nodes.a.subLines.join('').includes('…'), 'a two-line sentence is not cut');
  assert.ok(L.nodes.a.w > 300, 'the box got wider');
  assert.ok(!L.nodes.b.subLines.join('').includes('…'));
  assert.ok(L.nodes.b.w > 600);
});

test('SVG export writes a standalone file per diagram scene', { skip: !fs.existsSync('dist-svg/svg.mjs') }, async () => {
  const { execFileSync } = await import('node:child_process');
  const out = path.join(dir, 'x.svg');
  const r = JSON.parse(execFileSync('node', ['dist-svg/svg.mjs', '--script', 'examples/erd-shop.json', '--out', out]).toString());
  assert.deepEqual(r.done, [out]);
  const svg = fs.readFileSync(out, 'utf8');
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.includes('@font-face') && svg.includes('order_items'));
});

test('every template lays out without warnings', async () => {
  const files = fs.readdirSync('templates');
  assert.ok(files.length >= 12);
  for (const f of files) {
    const s = JSON.parse(fs.readFileSync(path.join('templates', f), 'utf8'));
    assert.ok(s.template?.type && s.template?.about, `${f} has template info`);
    const m = D.normalize(await D.prepare(s), { fps: 30 });
    assert.deepEqual(m.warnings, [], `${f}: ${m.warnings.join('; ')}`);
  }
});

test('timeline, mindmap and diff get automatic steps', () => {
  const tl = D.parseDiagram({ type: 'roadmap', events: ['Q1: MVP', { date: 'Q2', title: 'Beta', status: 'now' }] });
  assert.equal(tl.type, 'timeline');
  assert.equal(tl.nodes[0].date, 'Q1');
  assert.equal(tl.nodes[1].state, 'now');
  assert.equal(D.autoSteps(tl).length, 2);
  const mm = D.parseDiagram({ type: 'mindmap', root: 'App', branches: [{ label: 'UI', children: ['React'] }, 'API'] });
  assert.equal(mm.nodes.length, 4);
  assert.equal(D.autoSteps(mm).length, 3);
  const df = D.parseDiagram({ before: { nodes: ['a', 'b'], edges: ['a -> b'] }, after: { nodes: ['a', { id: 'b', label: 'B2' }, 'c'], edges: ['a -> c'] } });
  assert.ok(df.diff);
  const st = Object.fromEntries(df.nodes.map((n) => [n.id, n.status]));
  assert.equal(st.c, 'added');
  assert.equal(st.b, 'changed');
  assert.ok(df.edges.some((e) => e.status === 'removed') && df.edges.some((e) => e.status === 'added'));
});

test('manual edits move and resize boxes; step seconds are exact', async () => {
  const raw = { type: 'flow', nodes: ['a', 'b'], edges: ['a -> b'] };
  const base = await D.layoutDiagram(D.parseDiagram(raw));
  const a0 = base.nodes.a;
  const moved = await D.layoutDiagram(D.parseDiagram({ ...raw, edit: { a: { x: a0.x + 300, y: a0.y + 50, w: a0.w + 100 } } }));
  assert.equal(moved.nodes.a.w, a0.w + 100);
  assert.ok(Math.abs(moved.nodes.a.x - (a0.x + 300)) < 1);
  const e = moved.edges['a->b'].points;
  assert.ok(e.length >= 2);
  // only wider: the old route is kept and stretched to the new right edge
  const wider = await D.layoutDiagram(D.parseDiagram({ ...raw, edit: { a: { w: a0.w + 60 } } }));
  const pw = wider.edges['a->b'].points, p0 = base.edges['a->b'].points;
  assert.equal(pw.length, p0.length);
  assert.ok(Math.abs(pw[0].x - (wider.nodes.a.x + wider.nodes.a.w)) < 1 || Math.abs(pw[0].y - (wider.nodes.a.y + wider.nodes.a.h)) < 1);
  assert.deepEqual(pw[pw.length - 1], p0[p0.length - 1]);
  const s = D.parseDiagram({ ...raw, steps: [{ show: ['a'], seconds: 4 }, { show: ['b'], seconds: 2.5 }] });
  const t = D.buildTimeline(s, 30);
  assert.equal(t.steps[0].end - t.steps[0].start, 120);
});

test('editor patches: string nodes become objects that keep their id; steps get written out', () => {
  const tl = { type: 'timeline', events: ['Q1: MVP', { date: 'Q2', title: 'Beta' }] };
  const m = D.parseDiagram(tl);
  const d2 = D.patchNode(tl, m.nodes[0], 'timeline', { label: 'MVP แรก', asset: 'rocket' });
  assert.deepEqual(d2.events[0], { date: 'Q1', title: 'MVP แรก', asset: 'rocket', id: 'e1' });
  assert.equal(tl.events[0], 'Q1: MVP', 'the original is not changed');
  const arch = { nodes: ['web', { id: 'db', label: 'DB', icon: 'postgres' }], groups: [{ id: 'g', nodes: [{ id: 'api' }] }], edges: ['web -> api'] };
  const am = D.parseDiagram(arch);
  const a2 = D.patchNode(arch, am.nodes.find((n) => n.id === 'api'), 'architecture', { label: 'API', color: 'green' });
  assert.deepEqual(a2.groups[0].nodes[0], { id: 'api', label: 'API', color: 'green' });
  const a3 = D.patchNode(arch, am.nodes.find((n) => n.id === 'db'), 'architecture', { asset: 'mysql', sub: 'main' });
  assert.deepEqual(a3.nodes[1], { id: 'db', label: 'DB', asset: 'mysql', sub: 'main' });
  const a4 = D.patchNode(arch, am.nodes.find((n) => n.id === 'web'), 'architecture', { label: 'Web app' });
  assert.deepEqual(a4.nodes[0], { label: 'Web app', id: 'web' });
  const diff = { before: { nodes: ['a', 'b'] }, after: { nodes: ['a', 'c'] } };
  const dm = D.parseDiagram(diff);
  const d4 = D.patchNode(diff, dm.nodes.find((n) => n.id === 'a'), dm.type, { label: 'A!' });
  assert.equal(d4.after.nodes[0].label, 'A!');
  assert.equal(d4.before.nodes[0], 'a');
  const mm = { type: 'mindmap', root: 'App', branches: ['UI'] };
  const r = D.patchNode(mm, D.parseDiagram(mm).nodes[0], 'mindmap', { label: 'My app' });
  assert.equal(r.root.label, 'My app');
  const sc = D.withSteps({ diagram: tl }, m);
  assert.equal(sc.steps.length, 2);
  assert.deepEqual(sc.steps[0].show, ['e1']);
  assert.deepEqual(D.tidyEdits({ a: { x: 10.4, y: 3.6, font: 1 }, b: {} }), { a: { x: 10, y: 4 } });
});

test('the app lists every template file', () => {
  const src = fs.readFileSync('src/app/templates.ts', 'utf8');
  for (const f of fs.readdirSync('templates')) assert.ok(src.includes(`templates/${f}'`), `${f} missing in src/app/templates.ts`);
});
