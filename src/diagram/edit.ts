// Changes the app's editor and timeline make to a script: always on a copy, always as plain JSON a model could have written.
import { autoSteps } from './timeline';
import type { DModel, DNode, DStep } from './model';

export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

export function scenesOf(script: any): any[] {
  return Array.isArray(script) ? script : Array.isArray(script?.scenes) ? script.scenes : [];
}

/** JSON path text for people: scenes[1].steps[0].say */
export const pathText = (parts: (string | number)[]) =>
  parts.map((p, i) => (typeof p === 'number' ? `[${p}]` : i ? `.${p}` : p)).join('');

const LABEL_KEYS = ['label', 'title', 'name', 'topic'];
const SUB_KEYS = ['sub', 'text', 'description', 'desc', 'detail', 'body'];

/** Where node `id` is written in the diagram JSON: the array and index holding it (after/before for a diff: after first). */
export function findRaw(diagram: any, n: DNode, type: string): { list: any[]; i: number; path: (string | number)[] } | null {
  const id = n.id.toLowerCase();
  const label = (n.label ?? '').toLowerCase();
  const hit = (x: any, auto: string | null): boolean => {
    if (typeof x === 'string' || typeof x === 'number') {
      const s = String(x).trim().toLowerCase();
      if (auto) return auto === id;
      return s === id || s === label;
    }
    if (!x || typeof x !== 'object') return false;
    const xid = String(x.id ?? x.key ?? '').trim().toLowerCase();
    if (xid) return xid === id;
    if (auto && auto === id) return true;
    const xl = String(LABEL_KEYS.map((k) => x[k]).find((v) => v != null) ?? '').trim().toLowerCase();
    return !!xl && (xl === id || xl === label);
  };
  const autoId = (key: string, i: number) => (key === 'events' || key === 'milestones' ? `e${i + 1}` : key === 'items' && type === 'summary' ? `p${i + 1}` : null);
  let found: { list: any[]; i: number; path: (string | number)[] } | null = null;
  const walk = (o: any, path: (string | number)[]) => {
    if (found || !o || typeof o !== 'object') return;
    const keys = Object.keys(o).sort((a, b) => (a === 'after' ? -1 : b === 'after' ? 1 : 0));
    for (const k of keys) {
      if (found) return;
      if (k === 'edit' || k === 'edges' || k === 'relations' || k === 'messages' || k === 'animate' || k === 'steps') continue;
      const v = o[k];
      if (Array.isArray(v)) {
        v.forEach((x, i) => {
          if (!found && hit(x, autoId(k, i))) found = { list: v, i, path: [...path, k, i] };
        });
        v.forEach((x, i) => walk(x, [...path, k, i]));
      } else if (v && typeof v === 'object') {
        if (k === 'root' && type === 'mindmap' && id === 'root' && !found) {
          found = { list: [o], i: -1, path: [...path, k] };
          (found as any).holder = o;
          (found as any).key = k;
          return;
        }
        walk(v, [...path, k]);
      }
    }
  };
  walk(diagram, []);
  if (!found && type === 'mindmap' && id === 'root' && diagram && diagram.root != null) {
    return { list: [diagram], i: -1, path: ['root'], ...({ holder: diagram, key: 'root' } as any) };
  }
  return found;
}

export type NodePatch = { label?: string; sub?: string; asset?: string; color?: string };

/** The diagram with node `n` changed (label, detail, icon, colour). A string node becomes an object keeping its id. */
export function patchNode(diagram: any, n: DNode, type: string, patch: NodePatch): any {
  const d = clone(diagram);
  const f: any = findRaw(d, n, type);
  if (!f) return d;
  const get = () => (f.i < 0 ? f.holder[f.key] : f.list[f.i]);
  const set = (v: any) => (f.i < 0 ? (f.holder[f.key] = v) : (f.list[f.i] = v));
  let raw = get();
  if (typeof raw !== 'object' || raw === null) {
    const s = String(raw);
    if (type === 'timeline') {
      const m = s.match(/^\s*([^:—–]{1,24}?)\s*[:—–]\s*(.+)$/);
      raw = m ? { date: m[1], title: m[2] } : { title: s };
    } else if (type === 'summary') raw = { text: s };
    else raw = { label: s };
  } else raw = { ...raw };
  if (!raw.id && !raw.key) raw.id = n.id;
  const lk = LABEL_KEYS.find((k) => raw[k] != null) ?? (type === 'summary' || type === 'timeline' ? 'title' : 'label');
  const sk = SUB_KEYS.find((k) => raw[k] != null) ?? (type === 'summary' || type === 'timeline' ? 'text' : 'sub');
  if (patch.label != null) raw[lk] = patch.label;
  if (patch.sub != null) {
    if (patch.sub) raw[sk] = patch.sub;
    else delete raw[sk];
  }
  if (patch.asset != null) {
    delete raw.icon;
    delete raw.logo;
    if (patch.asset) raw.asset = patch.asset;
    else delete raw.asset;
  }
  if (patch.color != null) {
    if (patch.color) raw.color = patch.color;
    else delete raw.color;
  }
  set(raw);
  return d;
}

/** A step as a model would write it. */
export function rawStep(s: DStep): any {
  const o: any = {};
  if (s.say) o.say = s.say;
  if (s.show.length) o.show = s.show;
  if (s.focus.length) o.focus = s.focus;
  if (s.flow.length) o.flow = s.flow;
  if (s.zoom) o.zoom = true;
  if (s.seconds) o.seconds = s.seconds;
  if (s.mascot) o.mascot = s.mascot;
  return o;
}

/** The scene with its steps written out (the automatic ones, when it had none), so they can be changed one by one. */
export function withSteps(scene: any, model: DModel): any {
  const own = Array.isArray(scene.steps) ? scene.steps : Array.isArray(scene.diagram?.steps) ? scene.diagram.steps : null;
  if (own && own.length) return { ...scene, steps: own.map((s: any) => (typeof s === 'string' ? { say: s } : s)), diagram: scene.diagram?.steps ? { ...scene.diagram, steps: undefined } : scene.diagram };
  return { ...scene, steps: autoSteps(model).map(rawStep) };
}

/** Edits rounded to whole layout units, empty ones dropped. */
export function tidyEdits(e: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [id, v] of Object.entries(e)) {
    const o: any = {};
    for (const k of ['x', 'y', 'w', 'h']) if (typeof v?.[k] === 'number') o[k] = Math.round(v[k]);
    if (typeof v?.font === 'number' && Math.abs(v.font - 1) > 0.01) o.font = Math.round(v.font * 100) / 100;
    if (Object.keys(o).length) out[id] = o;
  }
  return out;
}
