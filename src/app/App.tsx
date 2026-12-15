import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import {
  Plus, Settings as Cog, Film, Image as ImageIcon, Code2, FileVideo, Sparkles, Send, Undo2, Trash2, FolderOpen, X, Copy, Check,
  Clock, Coins, Wand2, CircleAlert, LoaderCircle, Play, Footprints, PenTool, ChevronLeft, ChevronRight, Network, MousePointer2, LayoutTemplate,
} from 'lucide-react';
import { Movie } from '../scene/Movie';
import { normalize } from '../scene/normalize';
import { prepare } from '../diagram/prepare';
import { api, listen, EXAMPLES, DIAGRAM_EXAMPLES, type Project, type Summary, type Settings, type Info, type Job, type Version } from './api';
import { Editor, canEdit } from './Editor';
import { TimelinePanel } from './Timeline';
import { Library, TemplateGrid } from './Library';
import { scriptOf } from './templates';
import { scenesOf } from '../diagram/edit';

const THB = 35;
const money = (usd: number) => (usd <= 0 ? 'ฟรี' : `$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(3)} (~฿${(usd * THB).toFixed(2)})`);
const ago = (t: number) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'เมื่อกี้';
  if (s < 3600) return `${Math.floor(s / 60)} นาทีก่อน`;
  if (s < 86400) return `${Math.floor(s / 3600)} ชม.ก่อน`;
  return new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
};
const MODELS = [
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', note: 'ถูกสุด ~฿0.1 ต่อคลิป' },
  { id: 'claude-sonnet-5-5', name: 'Sonnet 5.5', note: 'ฉลาดขึ้น ~฿2 ต่อคลิป' },
  { id: 'claude-opus-5-5', name: 'Opus 5.5', note: 'ดีที่สุด ~฿4 ต่อคลิป' },
];
const IDEAS = [
  'Architecture ของระบบสั่งอาหาร: แอปมือถือ → API gateway → order service, payment (Stripe), Kafka, Postgres, Redis',
  'Flow การ login: ตรวจรหัสผ่าน, ล็อกบัญชีเมื่อผิด 5 ครั้ง, ส่ง OTP ทางอีเมล',
  'Sequence: ผู้ใช้จ่ายเงินผ่าน Stripe จนได้ webhook ยืนยัน order',
  'ERD ของระบบจองห้องประชุม: users, rooms, bookings, invitations',
  'อธิบายโค้ด bubble sort ทีละบรรทัด พร้อมค่าตัวแปร',
];
const MOVIE_IDEAS = [
  'อธิบายว่า DNS ทำงานยังไง ตั้งแต่พิมพ์ชื่อเว็บจนเว็บขึ้น',
  'ทำคลิปแนวตั้งให้แมวกับนกคุยกันเรื่องดอกเบี้ยทบต้น พร้อมกราฟ',
  'สอนคำสั่ง git พื้นฐาน 4 คำสั่ง พร้อมตัวอย่างใน terminal',
];

export function App() {
  const [list, setList] = useState<Summary[]>([]);
  const [current, setCurrent] = useState<Project | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [toast, setToast] = useState<{ text: string; path?: string; error?: boolean } | null>(null);

  const refresh = useCallback(async () => setList(await api.projects()), []);
  const open = useCallback(async (id: string | null) => setCurrent(id ? await api.project(id) : null), []);

  useEffect(() => {
    refresh();
    api.info().then(setInfo);
    api.settings().then(setSettings);
    const p = new URLSearchParams(location.search);
    if (p.get('open')) api.project(p.get('open')!).then(setCurrent).catch(() => {});
    if (p.has('settings')) setShowSettings(true);
  }, [refresh]);

  useEffect(() => {
    const offs: Promise<() => void>[] = [];
    offs.push(listen('job', (j: Job) => setJobs((m) => ({ ...m, [`${j.id}:${j.kind}`]: j }))));
    offs.push(listen('projects', (e: { id?: string }) => {
      refresh();
      setCurrent((c) => {
        if (c && e?.id === c.id) api.project(c.id).then(setCurrent);
        return c;
      });
    }));
    return () => offs.forEach((o) => o.then((f) => f()));
  }, [refresh]);

  const busy = (id: string | undefined, kind: 'write' | 'render') => {
    const j = id ? jobs[`${id}:${kind}`] : undefined;
    return j && !j.done && !j.error ? j : null;
  };

  const run = async (prompt: string, opts: any, id: string | null) => {
    try {
      const p = await api.generate(id, prompt, opts);
      setCurrent(p);
      refresh();
    } catch (e) {
      setToast({ text: String(e), error: true });
      refresh();
    }
  };

  const exportAs = async (format: string) => {
    if (!current) return;
    try {
      const path = await api.export(current.id, format);
      setToast({ text: `บันทึกแล้ว: ${path.split('/').pop()}`, path });
    } catch (e) {
      setToast({ text: String(e), error: true });
    }
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="drag" data-tauri-drag-region />
        <button className="new" onClick={() => setCurrent(null)}>
          <Plus size={16} /> สร้างใหม่
        </button>
        <div className="list">
          {list.map((p) => (
            <button key={p.id} className={`item ${current?.id === p.id ? 'on' : ''}`} onClick={() => open(p.id)}>
              <span className={`ratio r${p.aspect.replace(':', '')}`} />
              <span className="meta">
                <span className="name">{p.title}</span>
                <span className="sub">{ago(p.updated)} · {p.versions} เวอร์ชัน</span>
              </span>
              {busy(p.id, 'write') && <LoaderCircle size={14} className="spin" />}
            </button>
          ))}
          {!list.length && <div className="emptylist">ยังไม่มีงาน<br />เริ่มจากพิมพ์โจทย์ทางขวา</div>}
        </div>
        <button className="foot" onClick={() => setShowSettings(true)}>
          <Cog size={16} /> ตั้งค่า
          <span className={`dot ${info?.route ? 'ok' : 'bad'}`} title={info?.routeError ?? `ใช้ ${info?.route}`} />
        </button>
      </aside>

      <main className="main">
        {current && current.versions.length ? (
          <Studio key={current.id} p={current} setP={setCurrent} busy={busy} run={run} exportAs={exportAs} refresh={refresh} toast={setToast} />
        ) : (
          <Hero p={current} busy={busy(current?.id, 'write')} run={run} onExample={async (ex) => {
            const p = current ?? (await api.newProject());
            setCurrent(await api.setScript(p.id, JSON.stringify(ex.script)));
            refresh();
          }} info={info} />
        )}
      </main>

      {showSettings && settings && info && (
        <SettingsDialog s={settings} info={info} close={() => setShowSettings(false)} save={async (s) => {
          setSettings(await api.saveSettings(s));
          setInfo(await api.info());
        }} />
      )}
      {toast && (
        <div className={`toast ${toast.error ? 'err' : ''}`}>
          {toast.error ? <CircleAlert size={16} /> : <Check size={16} />}
          <span className="t">{toast.text}</span>
          {toast.path && <button onClick={() => api.open(toast.path!)}>เปิด</button>}
          {toast.path && <button onClick={() => api.reveal(toast.path!)}>แสดงใน Finder</button>}
          <button className="x" onClick={() => setToast(null)}><X size={14} /></button>
        </div>
      )}
    </div>
  );
}

function Options({ o, set }: { o: any; set: (o: any) => void }) {
  const chip = (k: string, v: any, label: string) => (
    <button key={label} className={`chip ${o[k] === v ? 'on' : ''}`} onClick={() => set({ ...o, [k]: v })}>{label}</button>
  );
  return (
    <div className="options">
      <div className="opt"><span>แบบ</span>{chip('mode', 'diagram', 'ไดอะแกรม (ระบบ, flow, DB, โค้ด)')}{chip('mode', 'movie', 'คลิปการ์ตูน')}</div>
      <div className="opt"><span>สัดส่วน</span>{chip('aspect', 'auto', 'ให้ AI เลือก')}{chip('aspect', '16:9', '16:9 แนวนอน')}{chip('aspect', '9:16', '9:16 แนวตั้ง')}{chip('aspect', '1:1', '1:1')}</div>
      <div className="opt"><span>ธีม</span>{chip('theme', 'auto', 'ให้ AI เลือก')}{['light', 'dark', 'paper', 'blueprint', 'candy'].map((t) => chip('theme', t, t))}</div>
      {o.mode === 'movie' && <div className="opt"><span>ความยาว</span>{chip('seconds', 15, '15 วิ')}{chip('seconds', 30, '30 วิ')}{chip('seconds', 60, '1 นาที')}</div>}
    </div>
  );
}

function Hero({ p, busy, run, onExample, info }: { p: Project | null; busy: Job | null; run: (prompt: string, o: any, id: string | null) => void; onExample: (ex: (typeof EXAMPLES)[number]) => void; info: Info | null }) {
  const [text, setText] = useState('');
  const [o, setO] = useState<any>({ mode: 'diagram', aspect: 'auto', theme: 'auto', seconds: 30 });
  const go = () => text.trim() && !busy && run(text, o, p?.id ?? null);
  return (
    <div className="hero">
      <div className="drag top" data-tauri-drag-region />
      <div className="heroin">
        <h1>อยากให้<span>วาด</span>ระบบไหน?</h1>
        <p className="lead">บอก architecture, flow, ฐานข้อมูล หรือโค้ดที่อยากอธิบาย Haiku เขียนแค่โครง Bowerbird จัดวาง ใส่โลโก้ และทำแอนิเมชันทีละขั้นให้ ส่งออกเป็น HTML กดทีละขั้น วิดีโอ หรือ SVG — หรือให้ Claude Code อ่าน repo แล้ววาดเองผ่าน MCP</p>
        <div className={`prompt big ${busy ? 'busy' : ''}`}>
          <textarea
            autoFocus
            value={text}
            placeholder={o.mode === 'movie' ? 'เช่น อธิบายว่า HTTPS ทำงานยังไง ให้นกเป็นคนเล่า ยาวประมาณ 30 วินาที' : 'เช่น วาด architecture ของระบบชำระเงิน: เว็บ Next.js, API Go, Postgres, Redis, Stripe webhook'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) go(); }}
          />
          <div className="row">
            <Options o={o} set={setO} />
            <button className="primary" disabled={!text.trim() || !!busy} onClick={go}>
              {busy ? <><LoaderCircle size={16} className="spin" /> {busy.stage}</> : <><Wand2 size={16} /> ให้ AI วาด</>}
            </button>
          </div>
        </div>
        {info?.routeError && <div className="warn"><CircleAlert size={15} /> {info.routeError}</div>}
        <div className="ideas">
          {(o.mode === 'movie' ? MOVIE_IDEAS : IDEAS).map((i) => <button key={i} onClick={() => setText(i)}><Sparkles size={13} /> {i}</button>)}
        </div>
        <div className="examples">
          <div className="label"><LayoutTemplate size={13} /> เริ่มจากเทมเพลตสำเร็จรูป (แก้ชื่อแล้วใช้ได้เลย ไม่เสียค่า AI)</div>
          <TemplateGrid onPick={(t) => onExample({ title: t.title, script: scriptOf(t) })} />
          <div className="label">หรือเปิดตัวอย่างไดอะแกรม</div>
          <div className="exgrid">
            {DIAGRAM_EXAMPLES.map((ex) => (
              <button key={ex.title} onClick={() => onExample(ex)}>
                <Network size={14} /> {ex.title}
              </button>
            ))}
          </div>
          <div className="label">ตัวอย่างคลิปการ์ตูน (เขียนโดย Haiku)</div>
          <div className="exgrid">
            {EXAMPLES.map((ex) => (
              <button key={ex.title} onClick={() => onExample(ex)}>
                <Play size={14} /> {ex.title}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Studio({ p, setP, busy, run, exportAs, refresh, toast }: {
  p: Project; setP: (p: Project) => void; busy: (id: string, k: 'write' | 'render') => Job | null;
  run: (prompt: string, o: any, id: string | null) => Promise<void>; exportAs: (f: string) => void; refresh: () => void;
  toast: (t: { text: string; error?: boolean }) => void;
}) {
  const v = p.versions[p.current];
  const player = useRef<PlayerRef>(null);
  const [frame, setFrame] = useState(0);
  // diagrams are laid out (ELK, async) before they play; until then a rough layout shows
  const [script, setScript] = useState<any>(v.script);
  useEffect(() => {
    let on = true;
    setScript(v.script);
    prepare(v.script).then((s) => on && setScript(s));
    return () => { on = false; };
  }, [v.script]);
  const m = useMemo(() => normalize(script, { fps: 30 }), [script]);
  const isDiagram = m.scenes.some((s) => s.els.some((e) => e.type === 'diagram'));
  const stopAt = m.stops.findIndex((x) => x >= frame - 1);
  const stepIndex = stopAt < 0 ? m.stops.length - 1 : stopAt;
  const target = useRef<number | null>(null);
  const goStep = (k: number) => {
    const pl = player.current;
    if (!pl || !m.stops.length) return;
    const n = Math.max(0, Math.min(m.stops.length - 1, k));
    const from = n === 0 ? 0 : m.stops[n - 1];
    target.current = m.stops[n];
    pl.seekTo(from);
    pl.play();
  };
  const [tab, setTab] = useState<'chat' | 'json' | 'library'>('chat');
  const [title, setTitle] = useState(p.title);
  const [editing, setEditing] = useState(false);
  const [jsonFind, setJsonFind] = useState('');
  const pickIcon = useRef<((name: string) => void) | null>(null);
  const saveScript = async (next: any, note: string) => {
    try { setP(await api.setScript(p.id, JSON.stringify(next), note)); } catch (e) { toast({ text: String(e), error: true }); }
  };
  const seek = (f: number) => { player.current?.pause(); player.current?.seekTo(Math.max(0, Math.min(m.total - 1, f))); setFrame(f); };
  const writing = busy(p.id, 'write');
  const rendering = busy(p.id, 'render');
  useEffect(() => { setTitle(p.title); }, [p.title]);
  useEffect(() => {
    const pl = player.current;
    if (!pl) return;
    const f = (e: any) => {
      setFrame(e.detail.frame);
      if (target.current != null && e.detail.frame >= target.current) {
        pl.pause();
        pl.seekTo(target.current);
        target.current = null;
      }
    };
    pl.addEventListener('frameupdate', f);
    return () => pl.removeEventListener('frameupdate', f);
  }, [script]);
  // fit the movie inside the stage, keeping its shape
  const wrap = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 800, h: 450 });
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { if (e.contentRect.width > 0) setArea({ w: e.contentRect.width, h: e.contentRect.height }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [editing]);
  const k = Math.min(area.w / m.W, area.h / m.H);
  const box = { w: Math.floor(m.W * k), h: Math.floor(m.H * k) };
  const scene = m.scenes.findIndex((s) => frame >= s.start && frame < s.start + s.dur);
  const si = Math.max(0, scene);
  const editable = canEdit(scenesOf(v.script)[si]);
  const dEl = m.scenes[si]?.els.find((e) => e.type === 'diagram');

  return (
    <div className="studio">
      <div className="stage">
        <div className="toolbar" data-tauri-drag-region>
          <input className="title" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={async () => {
            if (title.trim() && title !== p.title) { setP(await api.rename(p.id, title)); refresh(); }
          }} />
          <span className="facts">{m.W}×{m.H} · {(m.total / 30).toFixed(1)} วิ · {m.scenes.length} ฉาก</span>
          <div className="spacer" data-tauri-drag-region />
          {isDiagram && (
            <button className={`editbtn ${editing ? 'on' : ''}`} disabled={!editable && !editing} onClick={() => { player.current?.pause(); setEditing(!editing); }}
              title={editable ? 'ลากย้ายกล่อง ปรับขนาด แก้ชื่อ ไอคอน สี และขนาดตัวอักษรของฉากนี้' : 'ฉาก sequence และโค้ดจัดวางเองทั้งหมด แก้ภาพไม่ได้'}>
              <MousePointer2 size={15} /> {editing ? 'กำลังแก้ภาพ' : 'แก้ภาพ'}
            </button>
          )}
          {rendering ? (
            <div className="rendering"><LoaderCircle size={15} className="spin" /> {rendering.stage} {rendering.progress ? `${Math.round(rendering.progress * 100)}%` : ''}
              <div className="bar"><div style={{ width: `${(rendering.progress ?? 0) * 100}%` }} /></div></div>
          ) : (
            <div className="exports">
              <button onClick={() => exportAs('mp4')} title="วิดีโอ MP4 (H.264)"><FileVideo size={15} /> MP4</button>
              <button onClick={() => exportAs('gif')} title="GIF ครึ่งขนาด"><Film size={15} /> GIF</button>
              {isDiagram && <button onClick={() => exportAs('steps')} title="หน้า HTML ที่คนดูกดถัดไปทีละขั้น (ปุ่มลูกศร/คลิก) ฝังด้วย iframe ได้"><Footprints size={15} /> ทีละขั้น</button>}
              <button onClick={() => exportAs('html')} title="หน้า HTML ไฟล์เดียว เล่นเอง ฝังด้วย iframe"><Code2 size={15} /> HTML</button>
              <button onClick={() => { player.current?.pause(); exportAs('png'); }} title={isDiagram ? 'ภาพนิ่งของไดอะแกรมที่เสร็จแล้ว' : 'ภาพนิ่ง'}><ImageIcon size={15} /> PNG</button>
              {isDiagram && <button onClick={() => exportAs('svg')} title="ไฟล์เวกเตอร์ของไดอะแกรม (ฉากละไฟล์)"><PenTool size={15} /> SVG</button>}
            </div>
          )}
        </div>
        {editing && editable ? (
          <Editor key={`${si}:${p.current}`} script={v.script} si={si} theme={m.theme} accent={m.accent} frameAspect={dEl ? dEl.w / dEl.h : m.W / m.H} pickIcon={pickIcon}
            close={() => setEditing(false)}
            save={async (next) => { await saveScript(next, `แก้ภาพฉาก ${si + 1}`); setEditing(false); }} />
        ) : (<>
        <div className="playerwrap" ref={wrap}>
          <div className="playerbox" style={{ width: box.w, height: box.h }}>
            <Player
              ref={player}
              component={Movie}
              inputProps={{ script }}
              durationInFrames={m.total}
              compositionWidth={m.W}
              compositionHeight={m.H}
              fps={30}
              controls
              loop
              autoPlay
              clickToPlay
              acknowledgeRemotionLicense
              style={{ width: '100%', height: '100%' }}
            />
            {writing && <div className="veil"><LoaderCircle size={22} className="spin" /> {writing.stage}</div>}
          </div>
        </div>
        {isDiagram && m.stops.length > 1 && (
          <div className="stepbar">
            <button onClick={() => goStep(stepIndex - 1)} disabled={stepIndex <= 0} title="ขั้นก่อนหน้า"><ChevronLeft size={15} /></button>
            <span>ขั้นที่ {stepIndex + 1} / {m.stops.length}</span>
            <button onClick={() => goStep(frame >= m.stops[stepIndex] - 1 ? stepIndex + 1 : stepIndex)} disabled={stepIndex >= m.stops.length - 1 && frame >= m.stops[m.stops.length - 1] - 1} title="ขั้นถัดไป"><ChevronRight size={15} /></button>
          </div>
        )}
        </>)}
        <TimelinePanel m={m} script={v.script} frame={frame} seek={seek} save={saveScript} showJson={(needle) => { setJsonFind(needle); setTab('json'); }} />
        {(m.warnings.length > 0 || v.warnings.length > 0) && (
          <div className="warnings"><CircleAlert size={14} /> {[...v.warnings, ...m.warnings].slice(0, 3).join(' · ')}</div>
        )}
      </div>

      <section className="panel">
        <div className="tabs">
          <button className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}>สั่งแก้</button>
          <button className={tab === 'library' ? 'on' : ''} onClick={() => setTab('library')}>คลัง</button>
          <button className={tab === 'json' ? 'on' : ''} onClick={() => setTab('json')}>บท (JSON)</button>
          <div className="spacer" />
          <button className="icon" title="ลบงานนี้" onClick={async () => {
            if (!confirm(`ลบ "${p.title}" ?`)) return;
            await api.deleteProject(p.id); refresh(); location.reload();
          }}><Trash2 size={15} /></button>
        </div>
        {tab === 'chat' ? (
          <Chat p={p} setP={setP} writing={writing} run={run} />
        ) : tab === 'library' ? (
          <Library script={v.script} si={si} apply={saveScript} pickIcon={pickIcon} toast={toast} newFrom={async (s) => {
            const np = await api.newProject();
            setP(await api.setScript(np.id, JSON.stringify(s), 'เริ่มจากเทมเพลต'));
            refresh();
          }} />
        ) : (
          <JsonEditor p={p} setP={setP} toast={toast} find={jsonFind} />
        )}
      </section>
    </div>
  );
}

function Chat({ p, setP, writing, run }: { p: Project; setP: (p: Project) => void; writing: Job | null; run: (prompt: string, o: any, id: string | null) => Promise<void> }) {
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [p.versions.length, writing]);
  const total = p.versions.reduce((a, v) => a + v.cost_usd, 0);
  const go = async () => {
    if (!text.trim() || writing) return;
    const t = text;
    setText('');
    await run(t, {}, p.id);
  };
  return (
    <div className="chat">
      <div className="history">
        {p.versions.map((v, i) => <Turn key={i} v={v} i={i} on={i === p.current} pick={async () => setP(await api.select(p.id, i))} />)}
        {writing && (
          <div className="turn pending"><div className="bubble you">{writing.stage}</div><div className="res"><LoaderCircle size={13} className="spin" /> {writing.stage}</div></div>
        )}
        <div ref={end} />
      </div>
      <div className="total"><Coins size={13} /> รวมทั้งงาน {money(total)}</div>
      <div className={`prompt ${writing ? 'busy' : ''}`}>
        <textarea
          value={text}
          placeholder="สั่งแก้ เช่น “เปลี่ยนเป็นธีมมืด” “เพิ่มฉากสรุปท้ายเรื่อง” “ให้แมวพูดว่า...”"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } }}
        />
        <button className="primary send" disabled={!text.trim() || !!writing} onClick={go}>{writing ? <LoaderCircle size={16} className="spin" /> : <Send size={16} />}</button>
      </div>
    </div>
  );
}

function Turn({ v, i, on, pick }: { v: Version; i: number; on: boolean; pick: () => void }) {
  const kind = v.kind === 'manual' ? 'แก้บทเอง' : v.kind === 'mcp' ? 'จาก Claude Code (MCP)' : null;
  const model = MODELS.find((x) => x.id === v.model)?.name ?? v.model;
  return (
    <div className={`turn ${on ? 'on' : ''}`}>
      <div className="bubble you">{kind && <span className="tag">{kind}</span>}{v.prompt}</div>
      <div className="res">
        {v.model ? (
          <span><Check size={13} /> {model} · <Clock size={12} /> {(v.ms / 1000).toFixed(1)} วิ · {money(v.cost_usd)}{v.repairs ? ` · แก้เอง ${v.repairs} รอบ` : ''}</span>
        ) : <span><Check size={13} /> บันทึกแล้ว</span>}
        {on ? <span className="cur">กำลังแสดง</span> : <button onClick={pick}><Undo2 size={12} /> ใช้เวอร์ชัน {i + 1}</button>}
      </div>
    </div>
  );
}

function JsonEditor({ p, setP, toast, find }: { p: Project; setP: (p: Project) => void; toast: (t: { text: string; error?: boolean }) => void; find?: string }) {
  const pretty = useMemo(() => JSON.stringify(p.versions[p.current].script, null, 2), [p]);
  const [text, setText] = useState(pretty);
  const area = useRef<HTMLTextAreaElement>(null);
  // "ดูใน JSON" from the timeline: select that text and scroll to it
  useEffect(() => {
    const el = area.current;
    if (!el || !find) return;
    const needle = JSON.stringify(find).slice(1, -1);
    const i = el.value.indexOf(needle);
    if (i < 0) return;
    el.focus();
    el.setSelectionRange(i, i + needle.length);
    const line = el.value.slice(0, i).split('\n').length;
    el.scrollTop = Math.max(0, line * 18.6 - el.clientHeight / 3);
  }, [find, pretty]);
  const [report, setReport] = useState<{ errors: string[]; warnings: string[] } | null>(null);
  useEffect(() => { setText(pretty); }, [pretty]);
  useEffect(() => {
    const t = setTimeout(() => api.check(text).then(setReport), 300);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <div className="json">
      <textarea ref={area} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="jsonbar">
        {report?.errors.length ? <span className="bad"><CircleAlert size={13} /> {report.errors[0]}{report.errors.length > 1 ? ` (+${report.errors.length - 1})` : ''}</span>
          : <span className="good"><Check size={13} /> บทถูกต้อง{report?.warnings.length ? ` · ${report.warnings.length} คำเตือน` : ''}</span>}
        <div className="spacer" />
        <button onClick={() => navigator.clipboard.writeText(text)} title="คัดลอก"><Copy size={14} /></button>
        <button className="primary" disabled={text === pretty || !!report?.errors.length} onClick={async () => {
          try { setP(await api.setScript(p.id, text)); } catch (e) { toast({ text: String(e), error: true }); }
        }}>บันทึกเป็นเวอร์ชันใหม่</button>
      </div>
    </div>
  );
}

function SettingsDialog({ s, info, close, save }: { s: Settings; info: Info; close: () => void; save: (s: Settings) => Promise<void> }) {
  const [d, setD] = useState(s);
  const [copied, setCopied] = useState(false);
  const set = (k: keyof Settings, v: any) => setD({ ...d, [k]: v });
  return (
    <div className="modal" onClick={close}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dhead"><h2>ตั้งค่า</h2><button className="icon" onClick={close}><X size={16} /></button></div>

        <h3>เรียก AI ผ่าน</h3>
        <div className="seg">
          {[['auto', 'อัตโนมัติ'], ['claude-code', 'Claude Code'], ['api', 'API key']].map(([k, l]) => (
            <button key={k} className={d.auth === k ? 'on' : ''} onClick={() => set('auth', k)}>{l}</button>
          ))}
        </div>
        <p className="hint">
          {d.auth === 'claude-code' || (d.auth === 'auto' && !d.api_key) ? `ใช้ login ของ Claude Code บนเครื่องนี้ (${info.claudeCode ?? 'ไม่พบคำสั่ง claude'}) ไม่ต้องใส่ key` : 'ส่งตรงไปที่ Anthropic API ด้วย key ของคุณ เก็บไว้ในเครื่องนี้เท่านั้น'}
        </p>
        {(d.auth === 'api' || d.auth === 'auto') && (
          <input className="field" type="password" placeholder="sk-ant-… (ไม่ใส่ก็ได้ถ้าใช้ Claude Code)" value={d.api_key} onChange={(e) => set('api_key', e.target.value)} />
        )}

        <h3>โมเดลที่เขียนบท</h3>
        <div className="models">
          {MODELS.map((x) => (
            <button key={x.id} className={d.model === x.id ? 'on' : ''} onClick={() => set('model', x.id)}>
              <b>{x.name}</b><span>{x.note}</span>
            </button>
          ))}
        </div>
        <div className="opt"><span>ความคิด (effort)</span>
          {['low', 'medium', 'high'].map((e) => <button key={e} className={`chip ${d.effort === e ? 'on' : ''}`} onClick={() => set('effort', e)}>{e}</button>)}
        </div>

        <h3>ไฟล์ที่ส่งออก</h3>
        <div className="pathrow"><FolderOpen size={14} /><input className="field" placeholder={info.exportDir} value={d.export_dir} onChange={(e) => set('export_dir', e.target.value)} /></div>
        <p className="hint">
          ตัว render: {info.renderer.node ? `Node ${info.renderer.node}` : 'ยังไม่มี Node.js (brew install node) ทำได้แค่ HTML'}
          {info.renderer.node && !info.renderer.installed ? ' · จะติดตั้ง Remotion ให้อัตโนมัติครั้งแรกที่ส่งออกวิดีโอ' : ''}
        </p>

        <h3>ให้ Claude Code สั่งงานได้ (MCP)</h3>
        <label className="check"><input type="checkbox" checked={d.mcp} onChange={(e) => set('mcp', e.target.checked)} /> เปิด MCP server ที่ {info.mcp.url} (มีผลหลังเปิดแอปใหม่)</label>
        <div className="cmd">
          <code>{info.mcp.command}</code>
          <button className="icon" onClick={() => { navigator.clipboard.writeText(info.mcp.command); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check size={14} /> : <Copy size={14} />}</button>
        </div>

        <div className="dfoot">
          <span className="ver">Bowerbird {info.version}</span>
          <div className="spacer" />
          <button onClick={close}>ยกเลิก</button>
          <button className="primary" onClick={async () => { await save(d); close(); }}>บันทึก</button>
        </div>
      </div>
    </div>
  );
}
