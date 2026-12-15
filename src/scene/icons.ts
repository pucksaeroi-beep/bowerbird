import { ICONS, type IconC } from './icons.gen';

export { ICONS };

/** Words a model is likely to use for an icon that has another name here. */
const ALIASES: Record<string, string> = {
  db: 'database', sql: 'database', storage: 'database', disk: 'hard-drive',
  phone: 'smartphone', mobile: 'smartphone', computer: 'monitor', pc: 'monitor', desktop: 'monitor',
  browser: 'globe', web: 'globe', internet: 'globe', world: 'earth', website: 'globe',
  person: 'user', people: 'users', customer: 'user', team: 'users', client: 'laptop',
  robot: 'bot', ai: 'brain', llm: 'brain', model: 'brain', chip: 'cpu', processor: 'cpu',
  api: 'webhook', endpoint: 'webhook', queue: 'inbox', cache: 'zap', fast: 'zap', lightning: 'zap', power: 'zap',
  docker: 'container', kubernetes: 'boxes', k8s: 'boxes', microservice: 'box', service: 'server', backend: 'server',
  github: 'git-branch', git: 'git-branch', branch: 'git-branch', merge: 'git-merge', commit: 'git-commit',
  email: 'mail', message: 'message-circle', chat: 'message-circle', notification: 'bell',
  document: 'file-text', doc: 'file-text', page: 'file-text', script: 'file-code', photo: 'image', picture: 'image',
  gear: 'settings', config: 'settings', tool: 'wrench', tools: 'wrench', fix: 'wrench', build: 'hammer',
  money: 'banknote', cash: 'banknote', dollar: 'dollar-sign', coin: 'coins', payment: 'credit-card', card: 'credit-card',
  bank: 'landmark', cart: 'shopping-cart', shop: 'store', home: 'house', office: 'building',
  chart: 'chart-bar', graph: 'chart-line', stats: 'chart-bar', analytics: 'chart-line', pie: 'chart-pie',
  growth: 'trending-up', up: 'trending-up', down: 'trending-down', speed: 'gauge', metric: 'gauge',
  time: 'clock', schedule: 'calendar', date: 'calendar', wait: 'hourglass',
  ok: 'circle-check', success: 'circle-check', done: 'circle-check', yes: 'check', correct: 'check',
  error: 'circle-x', fail: 'circle-x', no: 'x', wrong: 'x', warning: 'triangle-alert', alert: 'triangle-alert', danger: 'siren',
  question: 'circle-help', help: 'circle-help', idea: 'lightbulb', launch: 'rocket', deploy: 'rocket', release: 'rocket',
  security: 'shield-check', secure: 'shield-check', auth: 'key-round', password: 'key-round', login: 'key-round', token: 'key',
  unlock: 'lock-open', open: 'lock-open', private: 'lock', encrypt: 'lock',
  location: 'map-pin', place: 'map-pin', pin: 'map-pin', navigation: 'compass',
  love: 'heart', like: 'thumbs-up', favorite: 'star', award: 'trophy', win: 'trophy', goal: 'target',
  edit: 'pencil', write: 'pencil', delete: 'trash', remove: 'trash', copy: 'clipboard', todo: 'list-checks', checklist: 'list-checks',
  sync: 'refresh-cw', refresh: 'refresh-cw', loop: 'repeat', retry: 'repeat', share: 'share', url: 'link',
  view: 'eye', see: 'eye', hidden: 'eye-off', hide: 'eye-off', find: 'search', magnify: 'search', filter: 'filter',
  fire: 'flame', hot: 'flame', nature: 'leaf', eco: 'leaf', weather: 'cloud-rain', rain: 'cloud-rain', cold: 'snowflake', water: 'droplet',
  food: 'pizza', drink: 'coffee', present: 'gift', learn: 'graduation-cap', education: 'graduation-cap', study: 'book-open',
  work: 'briefcase', job: 'briefcase', deal: 'handshake', partner: 'handshake', law: 'gavel', legal: 'scale', balance: 'scale',
  health: 'stethoscope', doctor: 'stethoscope', medicine: 'pill', science: 'flask-conical', lab: 'flask-conical', research: 'microscope',
  identity: 'fingerprint', face: 'scan-face', scan: 'qr-code', print: 'printer', game: 'gamepad', television: 'tv',
  hook: 'webhook', plugin: 'plug', integration: 'plug', connect: 'cable', network: 'network', router: 'router', wireless: 'wifi',
  pipeline: 'workflow', flow: 'workflow', process: 'workflow', layer: 'layers', stack: 'layers', module: 'puzzle', component: 'blocks',
  magic: 'wand', sparkle: 'sparkles', new: 'sparkles', announce: 'megaphone', marketing: 'megaphone',
  invoice: 'receipt', bill: 'receipt', ticket: 'ticket', archive: 'archive', factory: 'factory', warehouse: 'warehouse',
  save: 'piggy-bank', savings: 'piggy-bank', delivery: 'truck', shipping: 'truck', travel: 'plane', car: 'car',
};

export function iconFor(name: unknown): IconC | null {
  if (typeof name !== 'string' || !name.trim()) return null;
  const k = name.trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/([a-z])([A-Z])/g, '$1-$2');
  if (ICONS[k]) return ICONS[k];
  if (ALIASES[k] && ICONS[ALIASES[k]]) return ICONS[ALIASES[k]];
  const bare = k.replace(/-?(icon|alt|2|outline|filled)$/g, '');
  if (ICONS[bare]) return ICONS[bare];
  if (ALIASES[bare]) return ICONS[ALIASES[bare]];
  for (const part of k.split('-')) {
    if (ICONS[part]) return ICONS[part];
    if (ALIASES[part]) return ICONS[ALIASES[part]];
  }
  return null;
}

export const ICON_NAMES = Object.keys(ICONS);
