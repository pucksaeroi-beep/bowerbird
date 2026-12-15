// A video-editor style timeline under the player: scenes, steps and the mascot on tracks, each block tied to a
// JSON path. Double-click renames / rewrites, dragging a step's right edge sets its "seconds".
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Braces, ZoomIn, ZoomOut, Smile } from 'lucide-react';
import type { NMovie } from '../scene/normalize';
import { MOODS } from '../scene/character';
import { parseDiagram } from '../diagram/model';
import { clone, scenesOf, withSteps, pathText } from '../diagram/edit';

const FPS = 30;
const MOOD_FACE: Record<string, string> = { neutral: '😐', happy: '🙂', excited: '🤩', thinking: '🤔', surprised: '😮', sad: '😢', angry: '😠' };

type Block = { si: number; k: number; start: number; end: number; say: string; path: (string | number)[]; mood: string; auto: boolean };
type Sel = { kind: 'scene' | 'step' | 'mascot'; si: number; k: number } | null;

export function TimelinePanel({ m, script, frame, seek, save, showJson }: {
  m: NMovie; script: any; frame: number; seek: (f: number) => void;
  save: (next: any, note: string) => Promise<void>; showJson: (needle: string) => void;
}) {
  const scenes = scenesOf(script);
  const [pps, setPps] = useState(0); // pixels per second; 0 = fit the width
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const total = m.total / FPS;
  const k = pps || Math.max(12, (width - 16) / Math.max(1, total));
  const x = (frames: number) => (frames / FPS) * k;

  // every step of every diagram scene, in movie frames
  const blocks: Block[] = useMemo(() => {
    const out: Block[] = [];
    m.scenes.forEach((s, si) => {
      const el = s.els.find((e) => e.type === 'diagram');
      const ds = el?.p?.ds;
      if (!ds || ds.model.type === 'sequence') return;
      const raw = scenes[si];
      const own = Array.isArray(raw?.steps) ? raw.steps : Array.isArray(raw?.diagram?.steps) ? raw.diagram.steps : null;
      const where = Array.isArray(raw?.steps) ? ['steps'] : ['diagram', 'steps'];
      ds.tl.steps.forEach((st: any, k: number) => {
        const r = own?.[k];
        out.push({
          si, k, start: s.start + el!.at + st.start, end: s.start + el!.at + st.end, say: st.say || st.title || '',
          path: ['scenes', si, ...where, k], mood: (r && typeof r === 'object' && (typeof r.mascot === 'string' ? r.mascot : r.mascot?.mood)) || '', auto: !own?.length,
        });
      });
    });
    return out;
  }, [m, script]);
  const hasMascot = (si: number) => !!(scenes[si]?.mascot ?? scenes[si]?.presenter ?? scenes[si]?.diagram?.mascot);

  const [sel, setSel] = useState<Sel>(null);
  const [editing, setEditing] = useState<Sel>(null);
  const [text, setText] = useState('');

  // write one change into a copy of the script
  const change = async (si: number, fn: (scene: any) => any, note: string) => {
    const next = clone(script);
    const list = scenesOf(next);
    list[si] = fn(list[si]);
    await save(next, note);
  };
  const stepsOf = (scene: any, si: number) => {
    const ds = m.scenes[si]?.els.find((e) => e.type === 'diagram')?.p?.ds;
    return withSteps(scene, ds?.model ?? parseDiagram(scene.diagram, scene.steps));
  };
  const commit = async () => {
    const e = editing;
    setEditing(null);
    if (!e) return;
    if (e.kind === 'scene') {
      if (text === (scenes[e.si]?.title ?? '')) return;
      await change(e.si, (s) => ({ ...s, title: text }), `ตั้งชื่อฉาก ${e.si + 1}`);
    } else if (e.kind === 'step') {
      await change(e.si, (s) => {
        const n = stepsOf(s, e.si);
        n.steps[e.k] = { ...n.steps[e.k], say: text };
        if (!text) delete n.steps[e.k].say;
        return n;
      }, `แก้คำบรรยายฉาก ${e.si + 1} ขั้น ${e.k + 1}`);
    }
  };

  // dragging the right edge of a step: its length in seconds
  const [stretch, setStretch] = useState<{ b: Block; x0: number; secs: number } | null>(null);
  const live = useRef<{ b: Block; x0: number; secs: number } | null>(null);
  live.current = stretch;
  const grabbing = stretch?.b;
  useEffect(() => {
    if (!grabbing) return;
    const mv = (e: PointerEvent) => {
      const s = live.current;
      if (!s) return;
      const secs = Math.max(0.5, Math.round(((s.b.end - s.b.start) / FPS + (e.clientX - s.x0) / k) * 10) / 10);
      setStretch({ ...s, secs });
    };
    const up = async () => {
      const s = live.current;
      setStretch(null);
      if (!s || Math.abs(s.secs - (s.b.end - s.b.start) / FPS) < 0.05) return;
      await change(s.b.si, (sc) => {
        const n = stepsOf(sc, s.b.si);
        n.steps[s.b.k] = { ...n.steps[s.b.k], seconds: s.secs };
        return n;
      }, `ตั้งเวลาฉาก ${s.b.si + 1} ขั้น ${s.b.k + 1} = ${s.secs} วิ`);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up, { once: true });
    return () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
  }, [grabbing, k]);

  const setMood = (b: Block, mood: string) =>
    change(b.si, (sc) => {
      const n = stepsOf(sc, b.si);
      const st = { ...n.steps[b.k] };
      const old = typeof st.mascot === 'object' && st.mascot ? st.mascot : {};
      if (mood) st.mascot = { ...old, mood };
      else delete st.mascot;
      n.steps[b.k] = st;
      return n;
    }, `มาสคอตฉาก ${b.si + 1} ขั้น ${b.k + 1}: ${mood || 'อัตโนมัติ'}`);

  // inspector line for what is selected
  const info = (() => {
    if (!sel) return null;
    if (sel.kind === 'scene') return { path: pathText(['scenes', sel.si, 'title']), value: scenes[sel.si]?.title ?? '', needle: scenes[sel.si]?.title ?? '' };
    const b = blocks.find((x) => x.si === sel.si && x.k === sel.k);
    if (!b) return null;
    if (sel.kind === 'mascot') return { path: pathText([...b.path, 'mascot', 'mood']), value: b.mood || 'อัตโนมัติ', needle: b.say };
    return { path: pathText([...b.path, 'say']) + (b.auto ? ' (ขั้นอัตโนมัติ จะเขียนลง JSON เมื่อแก้)' : ''), value: `${b.say || '—'} · ${((b.end - b.start) / FPS).toFixed(1)} วิ`, needle: b.say };
  })();

  const ticks = useMemo(() => {
    const every = k > 60 ? 1 : k > 24 ? 2 : k > 10 ? 5 : 10;
    const out = [];
    for (let t = 0; t <= total; t += every) out.push(t);
    return out;
  }, [k, total]);
  const anyMascot = m.scenes.some((_, i) => hasMascot(i));

  const editBox = (
    <input autoFocus className="tlinput" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(null); }} onPointerDown={(e) => e.stopPropagation()} />
  );

  return (
    <div className="timeline">
      <div className="tlhead">
        <span className="tllabel">ไทม์ไลน์</span>
        <span className="tlnow">{(frame / FPS).toFixed(1)} / {total.toFixed(1)} วิ</span>
        <div className="spacer" />
        <button className="icon" title="ซูมออก" onClick={() => setPps(Math.max(8, (pps || k) / 1.5))}><ZoomOut size={14} /></button>
        <button className="icon" title="ซูมเข้า" onClick={() => setPps(Math.min(400, (pps || k) * 1.5))}><ZoomIn size={14} /></button>
        <button className="tlfit" onClick={() => setPps(0)} title="พอดีความกว้าง">พอดี</button>
      </div>
      <div className="tlbody">
        <div className="tlnames">
          <div className="tlruler-name" />
          <div>ฉาก</div>
          {blocks.length > 0 && <div>ขั้น</div>}
          {anyMascot && <div><Smile size={12} /> มาสคอต</div>}
        </div>
        <div className="tlscroll" ref={box}>
          <div className="tltracks" style={{ width: x(m.total) + 16 }}>
            <div className="tlruler" onPointerDown={(e) => seek(Math.round(((e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left) / k) * FPS))}>
              {ticks.map((t) => <span key={t} style={{ left: t * k }}>{t}s</span>)}
            </div>
            <div className="tltrack">
              {m.scenes.map((s, si) => {
                const on = sel?.kind === 'scene' && sel.si === si;
                const title = (scenes[si]?.title ?? s.title ?? '').replace(/\*\*/g, '');
                return (
                  <div key={si} className={`tlblock scene ${on ? 'on' : ''}`} style={{ left: x(s.start), width: Math.max(4, x(s.dur) - 2) }}
                    title={`${pathText(['scenes', si, 'title'])}\nดับเบิลคลิกเพื่อเปลี่ยนชื่อ`}
                    onClick={() => { setSel({ kind: 'scene', si, k: 0 }); seek(s.start); }}
                    onDoubleClick={() => { setText(scenes[si]?.title ?? ''); setEditing({ kind: 'scene', si, k: 0 }); }}>
                    {editing?.kind === 'scene' && editing.si === si ? editBox : <><b>{si + 1}</b> {title || <i>ไม่มีชื่อ</i>}</>}
                  </div>
                );
              })}
            </div>
            {blocks.length > 0 && (
              <div className="tltrack">
                {blocks.map((b) => {
                  const on = sel?.kind === 'step' && sel.si === b.si && sel.k === b.k;
                  const w = stretch && stretch.b === b ? stretch.secs * k : x(b.end - b.start);
                  return (
                    <div key={`${b.si}.${b.k}`} className={`tlblock step ${on ? 'on' : ''} ${b.auto ? 'auto' : ''}`} style={{ left: x(b.start), width: Math.max(6, w - 2) }}
                      title={`${pathText([...b.path, 'say'])}\n${b.say}\nดับเบิลคลิกเพื่อแก้คำบรรยาย · ลากขอบขวาเพื่อตั้งเวลา`}
                      onClick={() => { setSel({ kind: 'step', si: b.si, k: b.k }); seek(b.start); }}
                      onDoubleClick={() => { setText(b.say); setEditing({ kind: 'step', si: b.si, k: b.k }); }}>
                      {editing?.kind === 'step' && editing.si === b.si && editing.k === b.k ? editBox : <span>{b.say || `ขั้น ${b.k + 1}`}</span>}
                      {stretch?.b === b && <em>{stretch.secs.toFixed(1)}s</em>}
                      <i className="grip" onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); setStretch({ b, x0: e.clientX, secs: (b.end - b.start) / FPS }); }} />
                    </div>
                  );
                })}
              </div>
            )}
            {anyMascot && (
              <div className="tltrack">
                {blocks.filter((b) => hasMascot(b.si)).map((b) => {
                  const on = sel?.kind === 'mascot' && sel.si === b.si && sel.k === b.k;
                  return (
                    <div key={`m${b.si}.${b.k}`} className={`tlblock mascot ${on ? 'on' : ''}`} style={{ left: x(b.start), width: Math.max(6, x(b.end - b.start) - 2) }}
                      title={`${pathText([...b.path, 'mascot', 'mood'])}\nคลิกเพื่อเลือกอารมณ์`}
                      onClick={() => { setSel({ kind: 'mascot', si: b.si, k: b.k }); seek(b.start); }}>
                      {b.mood ? `${MOOD_FACE[b.mood] ?? ''} ${b.mood}` : <i>อัตโนมัติ</i>}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="tlplayhead" style={{ left: x(frame) }} />
          </div>
        </div>
      </div>
      {info && (
        <div className="tlinfo">
          <code>{info.path}</code>
          <span className="v">{info.value}</span>
          {sel?.kind === 'mascot' && (() => {
            const b = blocks.find((x) => x.si === sel.si && x.k === sel.k)!;
            return (
              <span className="moods">
                <button className={!b.mood ? 'on' : ''} onClick={() => setMood(b, '')}>อัตโนมัติ</button>
                {MOODS.map((md) => <button key={md} className={b.mood === md ? 'on' : ''} onClick={() => setMood(b, md)} title={md}>{MOOD_FACE[md]}</button>)}
              </span>
            );
          })()}
          <div className="spacer" />
          <button onClick={() => showJson(info.needle)}><Braces size={13} /> ดูใน JSON</button>
        </div>
      )}
    </div>
  );
}
