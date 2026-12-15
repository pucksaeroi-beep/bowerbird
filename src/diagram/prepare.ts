// ELK is async, the movie is not: lay out every diagram scene first and keep the result in the script.
import { parseScript } from '../scene/normalize';
import { parseDiagram } from './model';
import { layoutDiagram, type DLayout } from './layout';

const cache = new Map<string, DLayout>();

/** Returns a copy of the script where each `diagram` scene carries `_layout`. Never throws. */
export async function prepare(input: unknown): Promise<any> {
  let script: any;
  try {
    script = parseScript(input);
  } catch {
    return input;
  }
  if (!script || typeof script !== 'object') return script;
  const scenes = Array.isArray(script) ? script : Array.isArray(script.scenes) ? script.scenes : null;
  if (!scenes || !scenes.some((s: any) => s && s.diagram)) return script;
  const out = Array.isArray(script) ? [...script] : { ...script, scenes: [...scenes] };
  const list = Array.isArray(out) ? out : out.scenes;
  // the space a diagram gets: frame minus title and caption bands (see normalize.diagramNScene)
  const portrait = /^(9:16|4:5)$/.test(String((script as any).aspect ?? ''));
  const square = String((script as any).aspect ?? '') === '1:1';
  const aspect = portrait ? 0.72 : square ? 1.3 : 2.4;
  await Promise.all(
    list.map(async (s: any, i: number) => {
      if (!s || !s.diagram) return;
      const key = JSON.stringify([s.diagram, s.steps ?? null, aspect]);
      let lay = cache.get(key);
      if (!lay) {
        try {
          lay = await layoutDiagram(parseDiagram(s.diagram, s.steps), aspect);
          if (cache.size > 200) cache.clear();
          cache.set(key, lay);
        } catch (e) {
          console.warn('diagram layout failed', e);
          return;
        }
      }
      list[i] = { ...s, _layout: lay };
    }),
  );
  return out;
}

export function needsPrepare(input: unknown): boolean {
  try {
    const s = parseScript(input);
    const scenes = Array.isArray(s) ? s : s?.scenes;
    return Array.isArray(scenes) && scenes.some((x: any) => x && x.diagram && !x._layout);
  } catch {
    return false;
  }
}
