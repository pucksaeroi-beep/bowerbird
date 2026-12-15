// Talks to the Rust side through Tauri. In a plain browser (vite dev, screenshots) a mock with example data is used.
import https from '../../examples/how-https-works.json';
import oauth from '../../examples/oauth-google.json';
import story from '../../examples/save-50-baht-a-day.json';
import git from '../../examples/git-rebase-vs-merge.json';
import k8s from '../../examples/kubernetes-autoscaling.json';
import arch from '../../examples/bowerbird-architecture.json';
import flow from '../../examples/flow-ai-repair-loop.json';
import seq from '../../examples/sequence-oauth-login.json';
import erd from '../../examples/erd-shop.json';
import codeWalk from '../../examples/code-binary-search.json';
import recap from '../../examples/summary-session-recap.json';
import roadmap from '../../examples/timeline-roadmap.json';
import mindmap from '../../examples/mindmap-features.json';
import diffEx from '../../examples/diff-add-cache.json';
import presenter from '../../examples/architecture-presenter.json';

export const DIAGRAM_EXAMPLES: { title: string; script: any }[] = [
  { title: 'Summary: สรุป session', script: recap },
  { title: 'Timeline: roadmap', script: roadmap },
  { title: 'Mindmap: ความสามารถ', script: mindmap },
  { title: 'Diff: PR เพิ่ม cache', script: diffEx },
  { title: 'มาสคอต + ท่าทาง: คิวส่งเมล', script: presenter },
  { title: 'Architecture: Bowerbird', script: arch },
  { title: 'Flow: ลูปเขียนบท + ซ่อมเอง', script: flow },
  { title: 'Sequence: OAuth 2.0', script: seq },
  { title: 'ERD: ร้านค้าออนไลน์', script: erd },
  { title: 'Code: binary search', script: codeWalk },
];

export const EXAMPLES: { title: string; script: any }[] = [
  { title: 'HTTPS ทำงานยังไง', script: https },
  { title: 'OAuth login ด้วย Google', script: oauth },
  { title: 'ออมเงินวันละ 50 บาท (แนวตั้ง)', script: story },
  { title: 'git rebase vs merge', script: git },
  { title: 'Kubernetes autoscaling', script: k8s },
];

export type Version = {
  at: number; kind: string; prompt: string; model: string; via: string; cost_usd: number;
  input_tokens: number; output_tokens: number; ms: number; repairs: number; warnings: string[]; script: any;
};
export type Project = { id: string; title: string; created: number; updated: number; current: number; versions: Version[] };
export type Summary = { id: string; title: string; updated: number; versions: number; aspect: string; cost_usd: number };
export type Settings = { auth: string; api_key: string; model: string; effort: string; export_dir: string; mcp: boolean };
export type Opts = { aspect?: string; theme?: string; seconds?: number; model?: string; mode?: 'diagram' | 'movie' };
export type Job = { id: string; kind: 'write' | 'render'; stage?: string; progress?: number; done?: boolean; error?: string; path?: string };
export type Info = {
  version: string; data: string; exportDir: string; route: string | null; routeError: string | null; claudeCode: string | null;
  renderer: { node: string | null; installed: boolean; bundle: boolean; player: boolean };
  mcp: { url: string; command: string; on: boolean };
};

const tauri = typeof window !== 'undefined' && (window as any).__TAURI_INTERNALS__;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (tauri) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<T>(cmd, args);
  }
  return mock(cmd, args ?? {}) as Promise<T>;
}

export async function listen(event: string, f: (payload: any) => void): Promise<() => void> {
  if (tauri) {
    const { listen } = await import('@tauri-apps/api/event');
    return listen(event, (e) => f(e.payload));
  }
  mockListeners.push([event, f]);
  return () => {};
}

export const api = {
  info: () => invoke<Info>('app_info'),
  settings: () => invoke<Settings>('settings_get'),
  saveSettings: (settings: Settings) => invoke<Settings>('settings_set', { settings }),
  projects: () => invoke<Summary[]>('projects'),
  project: (id: string) => invoke<Project>('project', { id }),
  newProject: () => invoke<Project>('project_new'),
  deleteProject: (id: string) => invoke<void>('project_delete', { id }),
  rename: (id: string, title: string) => invoke<Project>('project_rename', { id, title }),
  select: (id: string, index: number) => invoke<Project>('version_select', { id, index }),
  generate: (id: string | null, prompt: string, opts: Opts) => invoke<Project>('generate', { id, prompt, opts }),
  setScript: (id: string, script: string, note?: string) => invoke<Project>('script_set', { id, script, note: note ?? null }),
  check: (script: string) => invoke<{ errors: string[]; warnings: string[] }>('script_check', { script }),
  export: (id: string, format: string) => invoke<string>('export', { id, format }),
  reveal: (path: string) => invoke<void>('reveal', { path }),
  open: (path: string) => invoke<void>('open_path', { path }),
};

// ── mock (browser only) ─────────────────────────────────────────
const mockListeners: [string, (p: any) => void][] = [];
const emit = (e: string, p: any) => mockListeners.filter(([n]) => n === e).forEach(([, f]) => f(p));
const now = () => Date.now();
const db: Project[] = [];
let settings: Settings = { auth: 'auto', api_key: '', model: 'claude-haiku-5-5', effort: 'low', export_dir: '', mcp: true };
function seed() {
  if (db.length || typeof location === 'undefined' || new URLSearchParams(location.search).has('empty')) return;
  EXAMPLES.slice().reverse().forEach((ex, i) => {
    db.unshift({
      id: `p${i}`, title: ex.title, created: now() - i * 3.6e6, updated: now() - i * 3.6e6, current: i === 4 ? 1 : 0,
      versions: [
        { at: now() - i * 3.6e6, kind: 'create', prompt: `อธิบาย ${ex.title} ยาวประมาณ 30 วินาที`, model: 'claude-haiku-5-5', via: 'claude-code', cost_usd: 0.0024 + i * 0.0002, input_tokens: 4917, output_tokens: 2900, ms: 14800, repairs: 0, warnings: [], script: ex.script },
        ...(i === 4 ? [{ at: now() - 60000, kind: 'edit', prompt: 'ให้นกพูดตอนท้ายว่า "ไปลองกันเลย!" และใช้สีส้มเป็นสีหลัก', model: 'claude-haiku-5-5', via: 'claude-code', cost_usd: 0.0019, input_tokens: 7400, output_tokens: 2700, ms: 12100, repairs: 1, warnings: [], script: { ...ex.script, accent: 'orange' } }] : []),
      ],
    });
  });
  // diagrams drawn through MCP by Claude Code (newest first)
  DIAGRAM_EXAMPLES.slice().reverse().forEach((ex, i) => {
    const last = DIAGRAM_EXAMPLES.length - 1;
    const t = now() - (last - i) * 6e5;
    db.unshift({
      id: `d${last - i}`, title: ex.script.title, created: t, updated: t, current: 0,
      versions: [{ at: t, kind: 'diagram', prompt: 'create_diagram (MCP)', model: '', via: 'mcp', cost_usd: 0, input_tokens: 0, output_tokens: 0, ms: 0, repairs: 0, warnings: [], script: ex.script }],
    });
  });
}
function summary(p: Project): Summary {
  const s = p.versions[p.current]?.script;
  return { id: p.id, title: p.title, updated: p.updated, versions: p.versions.length, aspect: s?.aspect ?? '16:9', cost_usd: p.versions.reduce((a, v) => a + v.cost_usd, 0) };
}
async function mock(cmd: string, a: any): Promise<any> {
  seed();
  const get = (id: string) => db.find((p) => p.id === id)!;
  switch (cmd) {
    case 'app_info':
      return { version: '0.4.0', data: '~/Library/Application Support/Bowerbird', exportDir: '~/Movies/Bowerbird', route: 'claude-code', routeError: null, claudeCode: '~/.local/bin/claude', renderer: { node: '/opt/homebrew/bin/node', installed: true, bundle: true, player: true }, mcp: { url: 'http://127.0.0.1:7436/mcp', command: 'claude mcp add --transport http bowerbird http://127.0.0.1:7436/mcp', on: true } };
    case 'settings_get': return settings;
    case 'settings_set': settings = a.settings; return settings;
    case 'projects': return db.map(summary).sort((x, y) => y.updated - x.updated);
    case 'project': return get(a.id);
    case 'project_new': { const p = { id: `p${now()}`, title: 'ไม่มีชื่อ', created: now(), updated: now(), current: 0, versions: [] }; db.unshift(p); return p; }
    case 'project_delete': db.splice(db.findIndex((p) => p.id === a.id), 1); return;
    case 'project_rename': { const p = get(a.id); p.title = a.title; return p; }
    case 'version_select': { const p = get(a.id); p.current = a.index; return p; }
    case 'generate': {
      let p = a.id ? get(a.id) : await mock('project_new', {});
      emit('job', { id: p.id, kind: 'write', stage: 'กำลังเขียนบท…' });
      await new Promise((r) => setTimeout(r, 1500));
      const ex = EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)];
      p.versions.push({ at: now(), kind: p.versions.length ? 'edit' : 'create', prompt: a.prompt, model: settings.model, via: 'claude-code', cost_usd: 0.0023, input_tokens: 4900, output_tokens: 2800, ms: 1500, repairs: 0, warnings: [], script: ex.script });
      p.current = p.versions.length - 1;
      if (p.title === 'ไม่มีชื่อ') p.title = ex.script.title;
      emit('job', { id: p.id, kind: 'write', done: true });
      return p;
    }
    case 'script_set': { const p = get(a.id); p.versions.push({ at: now(), kind: 'manual', prompt: a.note || 'แก้บทเอง', model: '', via: '', cost_usd: 0, input_tokens: 0, output_tokens: 0, ms: 0, repairs: 0, warnings: [], script: JSON.parse(a.script) }); p.current = p.versions.length - 1; return p; }
    case 'script_check': try { JSON.parse(a.script); return { errors: [], warnings: [] }; } catch (e) { return { errors: [String(e)], warnings: [] }; }
    case 'export': emit('job', { id: a.id, kind: 'render', stage: 'กำลัง render…', progress: 0.4 }); await new Promise((r) => setTimeout(r, 800)); emit('job', { id: a.id, kind: 'render', done: true }); return `~/Movies/Bowerbird/${get(a.id).title}.${a.format}`;
    default: return null;
  }
}
