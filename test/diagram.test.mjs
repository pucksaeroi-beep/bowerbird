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
export { parseDiagram, parseEdgeText, parseRelation, flowEdges } from '${path.resolve('src/diagram/model')}';
export { layoutDiagram } from '${path.resolve('src/diagram/layout')}';
export { buildTimeline } from '${path.resolve('src/diagram/timeline')}';
export { prepare } from '${path.resolve('src/diagram/prepare')}';
export { normalize } from '${path.resolve('src/scene/normalize')}';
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
    const steps = s.scenes.reduce((a, x) => a + (x.diagram.type === 'sequence' ? x.diagram.messages.length : Math.max(1, (x.steps ?? []).length)), 0);
    assert.equal(m.stops.length, steps, f);
    assert.ok(m.stops.every((x, i) => x < m.total && (i === 0 || x > m.stops[i - 1])), `${f} stops`);
  }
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
