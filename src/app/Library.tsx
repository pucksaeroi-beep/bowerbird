// The library tab: ready-made templates, mascots, animation presets and icons, applied to the current scene in one click.
import React, { useMemo, useState } from 'react';
import { Network, Workflow, ArrowLeftRight, Table2, Code2, AlignLeft, CalendarRange, Share2, GitCompare, Plus, FilePlus2, Search, Copy } from 'lucide-react';
import { CHARACTERS, CharacterThumb } from '../scene/character';
import { ENTERS, FOCUSES, EDGE_STYLES, PACKETS } from '../diagram/model';
import { ASSET_CATALOG } from '../diagram/assets';
import { AssetIcon } from '../diagram/Diagram';
import { THEMES } from '../scene/theme';
import { clone, scenesOf } from '../diagram/edit';
import { TEMPLATES, scriptOf, type Template } from './templates';

const TYPE_ICON: Record<string, any> = {
  architecture: Network, flow: Workflow, sequence: ArrowLeftRight, erd: Table2, code: Code2, summary: AlignLeft, timeline: CalendarRange, mindmap: Share2, diff: GitCompare,
};
const MASCOT_NAME: Record<string, string> = { bowie: 'Bowie นกบาวเวอร์', hoot: 'Hoot นกฮูกแว่น', pip: 'Pip', nova: 'Nova', bolt: 'Bolt หุ่นยนต์', mo: 'Mo' };
const ENTER_TH: Record<string, string> = { pop: 'เด้ง', fade: 'จางเข้า', rise: 'ลอยขึ้น', drop: 'ตกลงมา', zoom: 'ขยาย', slide: 'เลื่อนเข้า', flip: 'พลิก', bounce: 'กระดอน', wipe: 'กวาดเปิด', none: 'ไม่มี' };
const FOCUS_TH: Record<string, string> = { ring: 'วงแหวน', pulse: 'เต้นเป็นจังหวะ', glow: 'เรืองแสง', shake: 'สั่น', bounce: 'กระโดด', spotlight: 'สปอตไลต์' };
const EDGE_TH: Record<string, string> = { draw: 'วาดเส้น', fade: 'จางเข้า', flow: 'เส้นวิ่ง' };
const PACKET_TH: Record<string, string> = { dot: 'จุด', comet: 'ดาวหาง', pulse: 'คลื่น' };
const PACKET_ICONS = ['mail', 'file', 'key', 'user', 'database', 'rocket', 'payment', 'chat', 'image', 'bug'];

export function Library({ script, si, apply, newFrom, pickIcon, toast }: {
  script: any; si: number;
  apply: (next: any, note: string) => Promise<void>;
  newFrom: (script: any) => Promise<void>;
  pickIcon: React.MutableRefObject<((name: string) => void) | null>;
  toast: (t: { text: string; error?: boolean }) => void;
}) {
  const [tab, setTab] = useState<'templates' | 'mascots' | 'motion' | 'icons'>('templates');
  const scenes = scenesOf(script);
  const scene = scenes[si];
  const isDiagram = !!scene?.diagram;

  const change = (fn: (scene: any) => any, note: string) => {
    const next = clone(script);
    const list = scenesOf(next);
    list[si] = fn(list[si]);
    return apply(next, note);
  };

  return (
    <div className="library">
      <div className="libtabs">
        {([['templates', 'เทมเพลต'], ['mascots', 'มาสคอต'], ['motion', 'แอนิเมชัน'], ['icons', 'ไอคอน']] as const).map(([k, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      <div className="libbody">
        <div className="libscene">ใช้กับ: <b>ฉาก {si + 1}</b> {scene?.title ? `· ${String(scene.title).replace(/\*\*/g, '')}` : ''}</div>
        {tab === 'templates' && <Templates add={(t) => {
          const next = clone(script);
          const list = scenesOf(next);
          list.push(...scriptOf(t).scenes);
          return apply(next, `เพิ่มฉากจากเทมเพลต ${t.title}`);
        }} open={(t) => newFrom({ ...scriptOf(t), theme: script?.theme, aspect: script?.aspect })} />}
        {tab === 'mascots' && <Mascots scene={scene} isDiagram={isDiagram} change={change} />}
        {tab === 'motion' && <Motion scene={scene} isDiagram={isDiagram} change={change} />}
        {tab === 'icons' && <Icons pick={(name) => {
          if (pickIcon.current) { pickIcon.current(name); toast({ text: `ใส่ไอคอน ${name} ให้กล่องที่เลือกแล้ว` }); return; }
          navigator.clipboard?.writeText(name);
          toast({ text: `คัดลอกชื่อ "${name}" แล้ว (เปิดโหมดแก้ภาพแล้วเลือกกล่องเพื่อใส่ไอคอนทันที)` });
        }} />}
      </div>
    </div>
  );
}

export function TemplateGrid({ onPick, action }: { onPick: (t: Template) => void; action?: string }) {
  return (
    <div className="tplgrid">
      {TEMPLATES.map((t) => {
        const I = TYPE_ICON[t.template.type] ?? Network;
        return (
          <button key={t.name} className="tpl" onClick={() => onPick(t)} title={t.template.about}>
            <span className={`tplic ${t.template.type}`}><I size={16} /></span>
            <span className="tplt"><b>{t.title}</b><span>{t.template.type} · {t.template.about}</span></span>
            {action && <span className="tpla">{action}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Templates({ add, open }: { add: (t: Template) => Promise<void>; open: (t: Template) => Promise<void> }) {
  const [sel, setSel] = useState<Template | null>(null);
  return (
    <>
      <p className="libhint">บทสำเร็จรูป แก้ชื่อนิดหน่อยก็ใช้ได้ หรือบอก Claude Code ให้ใช้ (<code>list_templates</code>)</p>
      {TEMPLATES.map((t) => {
        const I = TYPE_ICON[t.template.type] ?? Network;
        const on = sel?.name === t.name;
        return (
          <div key={t.name} className={`tplrow ${on ? 'on' : ''}`} onClick={() => setSel(t)}>
            <span className={`tplic ${t.template.type}`}><I size={15} /></span>
            <span className="tplt"><b>{t.title}</b><span>{t.template.about}</span></span>
            {on && (
              <span className="tplbtns">
                <button onClick={(e) => { e.stopPropagation(); add(t); }} title="ต่อท้ายเป็นฉากใหม่ในงานนี้"><Plus size={13} /> เพิ่มเป็นฉาก</button>
                <button onClick={(e) => { e.stopPropagation(); open(t); }} title="เปิดเป็นงานใหม่"><FilePlus2 size={13} /> งานใหม่</button>
              </span>
            )}
          </div>
        );
      })}
    </>
  );
}

function Mascots({ scene, isDiagram, change }: { scene: any; isDiagram: boolean; change: (fn: (s: any) => any, note: string) => Promise<void> }) {
  if (!isDiagram) return <p className="libhint">มาสคอตผู้นำเสนอใช้กับฉากไดอะแกรม (ฉากการ์ตูนใส่ตัวละครได้ในบทอยู่แล้ว)</p>;
  const m = scene.mascot ?? scene.presenter ?? scene.diagram?.mascot;
  const who = typeof m === 'string' ? m : m?.who ?? m?.name ?? '';
  const side = typeof m === 'object' && m?.side === 'left' ? 'left' : 'right';
  const set = (v: any, note: string) => change((s) => {
    const n = { ...s };
    delete n.presenter;
    if (n.diagram?.mascot) n.diagram = { ...n.diagram, mascot: undefined };
    if (v) n.mascot = v; else delete n.mascot;
    return n;
  }, note);
  return (
    <>
      <p className="libhint">ตัวละครยืนข้างไดอะแกรม โบกมือตอนเริ่ม ชี้ตอนเน้น ดีใจตอนจบ และขยับปากตามคำบรรยาย ปรับอารมณ์รายขั้นได้ที่ไทม์ไลน์</p>
      <div className="mascots">
        {CHARACTERS.map((c) => (
          <button key={c} className={who === c ? 'on' : ''} onClick={() => set(side === 'left' ? { who: c, side } : c, `มาสคอต ${c}`)}>
            <span className="thumb"><CharacterThumb who={c} mood="happy" /></span>
            <span>{MASCOT_NAME[c] ?? c}</span>
          </button>
        ))}
      </div>
      {who && (
        <div className="opt">
          <span>ยืนฝั่ง</span>
          <button className={`chip ${side === 'left' ? 'on' : ''}`} onClick={() => set({ who, side: 'left' }, 'มาสคอตยืนซ้าย')}>ซ้าย</button>
          <button className={`chip ${side === 'right' ? 'on' : ''}`} onClick={() => set(who, 'มาสคอตยืนขวา')}>ขวา</button>
          <div className="spacer" />
          <button className="chip" onClick={() => set(null, 'เอามาสคอตออก')}>เอาออก</button>
        </div>
      )}
    </>
  );
}

function Motion({ scene, isDiagram, change }: { scene: any; isDiagram: boolean; change: (fn: (s: any) => any, note: string) => Promise<void> }) {
  if (!isDiagram) return <p className="libhint">ชุดแอนิเมชันใช้กับฉากไดอะแกรม</p>;
  const raw = scene.diagram.animate ?? scene.diagram.animation ?? {};
  const a = typeof raw === 'string' ? { enter: raw } : raw;
  const set = (k: string, v: string) => change((s) => {
    const cur = typeof s.diagram.animate === 'string' ? { enter: s.diagram.animate } : { ...(s.diagram.animate ?? s.diagram.animation ?? {}) };
    cur[k] = v;
    const d = { ...s.diagram, animate: cur };
    delete d.animation;
    return { ...s, diagram: d };
  }, `แอนิเมชัน ${k}: ${v}`);
  const row = (k: string, title: string, list: readonly string[], th: Record<string, string>, def: string) => (
    <div className="motion">
      <div className="mlabel">{title}</div>
      <div className="mgrid">
        {list.map((x) => (
          <button key={x} className={`mcard ${(a[k] ?? def) === x ? 'on' : ''}`} onClick={() => set(k, x)} title={x}>
            <span className={`demo ${k}-${x}`}><i /></span>
            <span>{th[x] ?? x}</span>
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <>
      <p className="libhint">ชี้เมาส์ที่การ์ดเพื่อดูตัวอย่าง คลิกเพื่อใช้กับฉากนี้ (<code>diagram.animate</code>)</p>
      {row('enter', 'กล่องปรากฏ (enter)', ENTERS, ENTER_TH, 'pop')}
      {row('focus', 'เวลาเน้น (focus)', FOCUSES, FOCUS_TH, 'ring')}
      {row('edges', 'เส้นเชื่อม (edges)', EDGE_STYLES, EDGE_TH, 'draw')}
      <div className="motion">
        <div className="mlabel">ของที่วิ่งตามเส้น (packet)</div>
        <div className="mgrid">
          {PACKETS.map((x) => (
            <button key={x} className={`mcard ${(a.packet ?? 'dot') === x ? 'on' : ''}`} onClick={() => set('packet', x)}>
              <span className={`demo packet-${x}`}><i /></span><span>{PACKET_TH[x]}</span>
            </button>
          ))}
          {PACKET_ICONS.map((x) => (
            <button key={x} className={`mcard ${a.packet === x ? 'on' : ''}`} onClick={() => set('packet', x)} title={x}>
              <span className="demo packet-icon"><svg width={20} height={20} viewBox="0 0 24 24"><AssetIcon name={x} x={0} y={0} size={24} theme={THEMES.light} fallback="#555ce6" /></svg></span><span>{x}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

const CATS = ['all', 'generic', 'database', 'messaging', 'cloud', 'devops', 'language', 'framework', 'ai', 'saas'];
function Icons({ pick }: { pick: (name: string) => void }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return ASSET_CATALOG.filter((e: any) => (cat === 'all' || e.cat === cat) && (!k || e.name.includes(k) || (e.title ?? '').toLowerCase().includes(k) || e.aliases.some((a: string) => a.includes(k))));
  }, [q, cat]);
  return (
    <>
      <div className="isearch"><Search size={14} /><input className="field" placeholder={`ค้นหาจาก ${ASSET_CATALOG.length} โลโก้และไอคอน`} value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="opt cats">{CATS.map((c) => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c === 'all' ? 'ทั้งหมด' : c}</button>)}</div>
      <div className="igrid">
        {list.slice(0, 400).map((e: any) => (
          <button key={e.name} onClick={() => pick(e.name)} title={`${e.title ?? e.name} — "asset": "${e.name}"`}>
            <svg width={26} height={26} viewBox="0 0 24 24"><AssetIcon name={e.name} x={0} y={0} size={24} theme={THEMES.light} fallback="#555ce6" /></svg>
            <span>{e.name}</span>
          </button>
        ))}
      </div>
      <p className="libhint"><Copy size={12} /> คลิกเพื่อคัดลอกชื่อ หรือถ้าเปิดโหมดแก้ภาพและเลือกกล่องอยู่ จะใส่ไอคอนให้กล่องนั้นทันที</p>
    </>
  );
}
