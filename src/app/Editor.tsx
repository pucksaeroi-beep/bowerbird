// Picture editing: drag boxes, resize them, change their text, icon, colour and text size. Saves `diagram.edit`
// plus the changed node fields as a new version of the script.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Save, X, Type, Move } from 'lucide-react';
import { DiagramSvg, camera, AssetIcon, type VB } from '../diagram/Diagram';
import { parseDiagram, type DModel, type DNode } from '../diagram/model';
import { layoutBase, applyEdits, type DLayout } from '../diagram/layout';
import { buildTimeline } from '../diagram/timeline';
import { clone, scenesOf, patchNode, tidyEdits, type NodePatch } from '../diagram/edit';
import { ASSET_NAMES } from '../diagram/assets';
import { PALETTE, PALETTE_ORDER, type Theme } from '../scene/theme';

type Edits = Record<string, { x?: number; y?: number; w?: number; h?: number; font?: number }>;

export function aspectOf(script: any) {
  const a = String(script?.aspect ?? '');
  return /^(9:16|4:5)$/.test(a) ? 0.72 : a === '1:1' ? 1.3 : 2.4;
}

export function canEdit(scene: any) {
  if (!scene?.diagram) return false;
  const t = parseDiagram(scene.diagram, scene.steps).type;
  return t !== 'sequence' && t !== 'code';
}

export function Editor({ script, si, theme, accent, frameAspect, save, close, pickIcon }: {
  script: any; si: number; theme: Theme; accent: string; frameAspect: number;
  save: (next: any) => Promise<void>; close: () => void;
  pickIcon: React.MutableRefObject<((name: string) => void) | null>;
}) {
  const [draft, setDraft] = useState<any>(() => clone(script));
  const scene = scenesOf(draft)[si];
  const [edits, setEdits] = useState<Edits>(() => clone(scene?.diagram?.edit ?? {}));
  const [sel, setSel] = useState<string | null>(null);
  const [base, setBase] = useState<DLayout | null>(null);
  const [saving, setSaving] = useState(false);
  const labelRef = useRef<HTMLInputElement>(null);

  // the model without manual positions; its layout is redone only when the text changes
  const model: DModel = useMemo(() => parseDiagram({ ...scene.diagram, edit: {} }, scene.steps), [scene]);
  useEffect(() => {
    let on = true;
    layoutBase(model, aspectOf(draft)).then((b) => on && setBase(b));
    return () => { on = false; };
  }, [model]);
  const live: DModel = useMemo(() => ({ ...model, edit: edits as any }), [model, edits]);
  const L = useMemo(() => (base ? applyEdits(live, base) : null), [live, base]);
  const tl = useMemo(() => buildTimeline(live, 30), [live]);

  // the canvas, and a camera fixed when editing starts (so the picture does not jump while dragging)
  const wrap = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 900, h: 500 });
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setArea({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const k = Math.min(area.w / frameAspect, area.h);
  const box = { x: 0, y: 0, w: Math.max(200, Math.floor(k * frameAspect)), h: Math.max(120, Math.floor(k)) };
  const [view, setView] = useState<VB | null>(null);
  useEffect(() => {
    if (!L || view) return;
    const v = camera(live, L, tl, 0, 30, box, true);
    const pad = 0.08;
    setView({ x: v.x - v.w * pad / 2, y: v.y - v.h * pad / 2, w: v.w * (1 + pad), h: v.h * (1 + pad) });
  }, [L]);
  const fit = () => {
    if (!L) return;
    const v = camera(live, L, tl, 0, 30, box, true);
    setView({ x: v.x - v.w * 0.04, y: v.y - v.h * 0.04, w: v.w * 1.08, h: v.h * 1.08 });
  };
  const unit = view ? view.w / box.w : 1;

  // dragging: move, or resize from the right edge / corner
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; mode: 'move' | 'w' | 'wh'; x0: number; y0: number; b: { x: number; y: number; w: number; h: number } } | null>(null);
  const toLayout = (e: React.PointerEvent | PointerEvent) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const start = (e: React.PointerEvent, id: string, mode: 'move' | 'w' | 'wh') => {
    if (!L) return;
    e.stopPropagation();
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = toLayout(e);
    const b = L.nodes[id];
    drag.current = { id, mode, x0: p.x, y0: p.y, b: { x: b.x, y: b.y, w: b.w, h: b.h } };
    setSel(id);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toLayout(e);
    let dx = p.x - d.x0, dy = p.y - d.y0;
    if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    const snap = (v: number) => (e.altKey ? v : Math.round(v / 8) * 8);
    setEdits((m) => {
      const cur = { ...(m[d.id] ?? {}) };
      if (d.mode === 'move') { cur.x = snap(d.b.x + dx); cur.y = snap(d.b.y + dy); }
      else {
        cur.x = cur.x ?? d.b.x; cur.y = cur.y ?? d.b.y;
        cur.w = Math.max(80, snap(d.b.w + dx));
        if (d.mode === 'wh') cur.h = Math.max(40, snap(d.b.h + dy));
      }
      return { ...m, [d.id]: cur };
    });
  };
  const end = () => { drag.current = null; };

  // keyboard: arrows nudge, Esc deselects
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!sel || !L || (e.target as HTMLElement)?.closest('input,textarea,select')) return;
      const step = e.shiftKey ? 24 : 4;
      const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, number[]>)[e.key];
      if (e.key === 'Escape') setSel(null);
      if (!d) return;
      e.preventDefault();
      const b = L.nodes[sel];
      setEdits((m) => ({ ...m, [sel]: { ...(m[sel] ?? {}), x: (m[sel]?.x ?? b.x) + d[0], y: (m[sel]?.y ?? b.y) + d[1] } }));
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [sel, L]);

  const node: DNode | undefined = sel ? model.nodes.find((n) => n.id === sel) : undefined;
  const patch = (p: NodePatch) => {
    if (!node) return;
    setDraft((s: any) => {
      const next = clone(s);
      const sc = scenesOf(next)[si];
      sc.diagram = patchNode(sc.diagram, node, model.type, p);
      return next;
    });
  };
  // the library's icon grid sets the selected box's icon while the editor is open
  useEffect(() => {
    pickIcon.current = node ? (name: string) => patch({ asset: name }) : null;
    return () => { pickIcon.current = null; };
  });
  const font: number = (sel ? edits[sel]?.font : undefined) ?? node?.font ?? 1;
  const setFont = (v: number) => sel && setEdits((m) => ({ ...m, [sel]: { ...(m[sel] ?? {}), font: v } }));
  const resetOne = () => sel && setEdits((m) => { const n = { ...m }; delete n[sel]; return n; });
  const dirty = JSON.stringify(tidyEdits(edits)) !== JSON.stringify(tidyEdits(scene?.diagram?.edit ?? {})) || JSON.stringify(draft) !== JSON.stringify(script);

  const doSave = async () => {
    const next = clone(draft);
    const sc = scenesOf(next)[si];
    const e = tidyEdits(edits);
    if (Object.keys(e).length) sc.diagram.edit = e;
    else delete sc.diagram.edit;
    setSaving(true);
    try { await save(next); } finally { setSaving(false); }
  };

  return (
    <div className="editor">
      <div className="edcanvas" ref={wrap} onPointerDown={() => setSel(null)}>
        {L && view ? (
          <div className="edframe" style={{ width: box.w, height: box.h, background: theme.bg, backgroundImage: theme.bgImage }}>
            <DiagramSvg model={live} layout={L} tl={tl} f={tl.dur + 60} fps={30} theme={theme} accent={accent} box={box} still view={view} />
            <svg ref={svg} className="edover" width={box.w} height={box.h} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
              onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
              {Object.entries(L.nodes).map(([id, b]) => {
                const on = id === sel;
                const h = 10 * unit;
                return (
                  <g key={id} className={on ? 'on' : ''}>
                    <rect className="hit" x={b.x} y={b.y} width={b.w} height={b.h} rx={10 * unit}
                      onPointerDown={(e) => start(e, id, 'move')}
                      onDoubleClick={() => { setSel(id); setTimeout(() => labelRef.current?.select(), 0); }} />
                    {on && <>
                      <rect className="selbox" x={b.x - 3 * unit} y={b.y - 3 * unit} width={b.w + 6 * unit} height={b.h + 6 * unit} rx={12 * unit} strokeWidth={2 * unit} strokeDasharray={`${6 * unit} ${4 * unit}`} />
                      <rect className="handle" x={b.x + b.w - h / 2} y={b.y + b.h / 2 - h} width={h} height={h * 2} rx={h / 3} strokeWidth={1.5 * unit} onPointerDown={(e) => start(e, id, 'w')} style={{ cursor: 'ew-resize' }} />
                      <rect className="handle" x={b.x + b.w - h / 2} y={b.y + b.h - h / 2} width={h} height={h} rx={h / 4} strokeWidth={1.5 * unit} onPointerDown={(e) => start(e, id, 'wh')} style={{ cursor: 'nwse-resize' }} />
                    </>}
                  </g>
                );
              })}
            </svg>
          </div>
        ) : <div className="edwait">กำลังจัดวาง…</div>}
      </div>
      <div className="edbar">
        <span className="edhint"><Move size={13} /> ลากกล่องเพื่อย้าย · ลากขอบขวาหรือมุมเพื่อปรับขนาด · ดับเบิลคลิกเพื่อแก้ชื่อ · ปุ่มลูกศรขยับทีละนิด (Shift = ทีละมาก, Alt = ไม่ติดตาราง)</span>
        <div className="spacer" />
        <button onClick={fit} title="จัดมุมมองให้พอดี">พอดีจอ</button>
        <button onClick={() => setEdits({})} disabled={!Object.keys(edits).length} title="คืนตำแหน่งและขนาดเดิมทุกกล่อง"><RotateCcw size={14} /> คืนทั้งหมด</button>
        <button onClick={close}><X size={14} /> ยกเลิก</button>
        <button className="primary" disabled={!dirty || saving} onClick={doSave}><Save size={14} /> บันทึกเป็นเวอร์ชันใหม่</button>
      </div>
      {node && (
        <div className={`inspector ${L && view && L.nodes[node.id] && L.nodes[node.id].x + L.nodes[node.id].w / 2 > view.x + view.w * 0.55 ? 'left' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
          <div className="insrow head"><Type size={14} /> <b>{node.label || node.id}</b> <span className="path">id: {node.id}</span><div className="spacer" />
            <button onClick={resetOne} disabled={!edits[node.id]} title="คืนตำแหน่งและขนาดเดิมของกล่องนี้"><RotateCcw size={13} /> คืนค่า</button>
            <button onClick={() => setSel(null)}><X size={14} /></button></div>
          <label>ชื่อ<input ref={labelRef} className="field" value={node.label} onChange={(e) => patch({ label: e.target.value })} /></label>
          <label>รายละเอียด<textarea className="field" rows={2} value={node.sub} onChange={(e) => patch({ sub: e.target.value })} /></label>
          <div className="insgrid">
            <label>ไอคอน
              <div className="iconpick">
                {node.asset && <svg width={22} height={22} viewBox="0 0 24 24"><AssetIcon name={node.asset} x={0} y={0} size={24} theme={theme} fallback={accent} /></svg>}
                <input className="field" list="bb-assets" value={node.asset} placeholder="เช่น postgres, user, queue" onChange={(e) => patch({ asset: e.target.value })} />
              </div>
            </label>
            <label>ขนาดตัวอักษร <span className="val">{Math.round(font * 100)}%</span>
              <input type="range" min={0.6} max={2.5} step={0.05} value={font} onChange={(e) => setFont(+e.target.value)} />
            </label>
          </div>
          <div className="colors">
            <span>สี</span>
            <button className={`sw auto ${!node.color ? 'on' : ''}`} onClick={() => patch({ color: '' })} title="อัตโนมัติ">A</button>
            {PALETTE_ORDER.map((c) => <button key={c} className={`sw ${node.color === PALETTE[c] ? 'on' : ''}`} style={{ background: PALETTE[c] }} title={c} onClick={() => patch({ color: c })} />)}
          </div>
          <datalist id="bb-assets">{ASSET_NAMES.map((n) => <option key={n} value={n} />)}</datalist>
        </div>
      )}
    </div>
  );
}
