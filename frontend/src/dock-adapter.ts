import type { ConsentChoice, ConsentRequest, DockAdapter, DockAgentStatus, DockAppTab, DockChannel, DockOwnChat, DockProgram, DockState, DockTerminal, PtyKind, StoredChoice, StoredChoiceState } from './dock/adapter';
import { t } from './i18n';
import { live, type LiveMessage } from './io/live';
import { streamTicket, windowKey, WINDOW_KEY_HEADER } from './io/window-key';
import { onAndroid } from './ui/android';
import { ChatPanel } from './ui/chat-panel';
import { el, isMac } from './ui/dom';
import { SETTINGS_EVENT } from './ui/themes';

export const DOCK_KEY = 'formchem.dock';
export const DOCK_SIZES = { minHeight: 140, maxHeightShare: 0.7, defaultHeight: 280, minWidth: 460, maxWidthShare: 0.6, defaultWidth: 460, keepWidth: 440 };
const RIGHT_FROM = 900;
export type OwnKind = 'antigravity' | 'grok' | 'opencode' | 'ollama';
export const KINDS: Array<PtyKind | OwnKind> = ['shell', 'claude', 'codex', 'opencode', 'grok', 'cursor', 'antigravity', 'ollama'];
const OFFERED: Array<Exclude<PtyKind, 'agent'> | OwnKind | 'chat'> = ['chat', 'shell', 'claude', 'codex', 'opencode', 'grok', 'cursor', 'antigravity', 'ollama'];
const LABELS: Record<string, string> = { opencode: 'OpenCode', grok: 'Grok Build', ollama: 'Ollama' };
const NOTES = ['Agents edit live: you see every change as it happens on the canvas.', 'Every change an agent makes can be undone with Edit, Undo.', 'You can turn this off any time in Agents.'];

export interface ConsentAnswer { allowed: boolean; once?: boolean }
export interface ChatPaneHooks { openClaude(resume?: string): void; fill(text: string): boolean }
export interface DockHost {
  context?(): string;
  chatPane?(host: HTMLElement, hooks: ChatPaneHooks): DockOwnChat;
  openSettings?(): void;
  layerOpen?(): boolean;
  firstRun?(): boolean;
  allowed?(): boolean;
  choose?(value: StoredChoice): void;
  ownTabs?(): DockAppTab[];
}
export interface FormchemDockHandle { claude(prompt?: string, resume?: string): unknown; root: HTMLElement }

export class DockError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(path, body === undefined ? { method } : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) {
    const said = (await r.json().catch(() => ({}))) as { detail?: unknown };
    throw new DockError(typeof said.detail === 'string' ? said.detail : r.statusText, r.status);
  }
  return r.json() as Promise<T>;
}

export function setDockTourSeen(on: boolean): void {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(DOCK_KEY) ?? 'null');
    const { seen: _old, ...rest } = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    localStorage.setItem(DOCK_KEY, JSON.stringify(on ? { ...rest, seen: true } : rest));
  } catch { return; }
}

export function reserveDock(none = false): void {
  const html = document.documentElement;
  let s: Partial<DockState> = {};
  try {
    const raw = localStorage.getItem(DOCK_KEY);
    const own: unknown = raw ? JSON.parse(raw) : null;
    s = own && typeof own === 'object' ? own as Partial<DockState> : {};
  } catch { s = {}; }
  const z = DOCK_SIZES;
  const maxW = Math.min(window.innerWidth * z.maxWidthShare, window.innerWidth - z.keepWidth);
  const h = Math.round(Math.max(z.minHeight, Math.min(window.innerHeight * z.maxHeightShare, typeof s.h === 'number' ? s.h : z.defaultHeight)));
  const w = Math.round(Math.max(z.minWidth, Math.min(maxW, typeof s.w === 'number' ? s.w : z.defaultWidth)));
  const right = s.side === 'right' && window.innerWidth >= RIGHT_FROM && maxW >= z.minWidth;
  const want: Array<[string, string]> = [['data-ft-dock', s.open === true && !none ? 'open' : 'closed'], ['data-ft-dock-side', right ? 'right' : 'bottom'], ['data-ft-dock-h', String(h)], ['data-ft-dock-w', String(w)]];
  for (const [name, value] of want) if (html.getAttribute(name) !== value) html.setAttribute(name, value);
  const sizes: Array<[string, string]> = [['--ft-dock-size', `${h}px`], ['--ft-dock-wsize', `${w}px`]];
  for (const [name, value] of sizes) if (html.style.getPropertyValue(name) !== value) html.style.setProperty(name, value);
}

interface Waiting { request: ConsentRequest; settle(answer: ConsentAnswer | null): void }
const waiting = new Map<string, Waiting>();
const adders: Array<(r: ConsentRequest) => void> = [];
const withdrawers: Array<(id: string) => void> = [];
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const SETTLE_MS = 1000;
let changedAt = 0;
const changed = (): void => { changedAt = Date.now(); };

export const outsideAgents = {
  ask(args: Record<string, unknown>): Promise<ConsentAnswer | null> {
    const id = text(args.request) || `w${Date.now().toString(36)}${waiting.size}`;
    const had = waiting.get(id);
    if (had) had.settle(null);
    const offered = (Array.isArray(args.answers) ? args.answers : ['deny', 'always']).filter((x): x is ConsentChoice => x === 'deny' || x === 'once' || x === 'always');
    const request: ConsentRequest = {
      id, agent: text(args.agent), what: text(args.what) || 'create and change drawings', offers: offered, always: args.alwaysScope === 'agent' ? 'agent' : 'all', escape: 'deny',
      notes: NOTES.map((n) => t(n)), ...(typeof args.expires === 'number' ? { expires: args.expires } : {}),
    };
    return new Promise((resolve) => {
      waiting.set(id, { request, settle: (answer) => { if (waiting.get(id)?.request === request) waiting.delete(id); resolve(answer); } });
      changed();
      for (const add of adders) add(request);
    });
  },
  gone(id: string): void {
    const w = waiting.get(id);
    if (!w) return;
    w.settle(null);
    changed();
    for (const withdraw of withdrawers) withdraw(id);
  },
  subscribe(add: (r: ConsentRequest) => void, withdraw: (id: string) => void): void {
    adders.push(add);
    withdrawers.push(withdraw);
    for (const w of waiting.values()) add(w.request);
  },
  answer(id: string, choice: ConsentChoice): Promise<void> {
    const w = waiting.get(id);
    if (!w || Date.now() - changedAt < SETTLE_MS) return Promise.resolve();
    changed();
    w.settle(choice === 'deny' ? { allowed: false } : choice === 'once' ? { allowed: true, once: true } : { allowed: true });
    live.send({ t: 'consentAnswer', request: id, choice });
    return Promise.resolve();
  },
  waiting: (): number => waiting.size,
};

export async function consentTool(args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const answer = await outsideAgents.ask(args);
  if (!answer) return { content: [{ type: 'text', text: 'The question was withdrawn before the person answered it.' }], isError: true };
  return { content: [{ type: 'text', text: answer.allowed ? 'The user allowed agents to edit drawings.' : 'The user did not allow agents to edit drawings for now.' }], structuredContent: { ...answer } };
}

let consentWired = false;
export function watchConsent(): void {
  if (consentWired) return;
  consentWired = true;
  live.on('tool', (m: LiveMessage) => {
    if (m.name !== 'consent' || typeof m.id !== 'string') return;
    const id = m.id;
    const args = m.args && typeof m.args === 'object' ? m.args as Record<string, unknown> : {};
    void consentTool(args).then((result) => live.send({ t: 'toolResult', id, result }));
  });
  live.on('consentGone', (m: LiveMessage) => outsideAgents.gone(text(m.request)));
}

function socketChannel(socket: WebSocket): DockChannel {
  let data = (_chunk: string | Uint8Array): void => undefined;
  let exit = (): void => undefined;
  let closed = (): void => undefined;
  socket.binaryType = 'arraybuffer';
  socket.addEventListener('message', (msg) => {
    if (typeof msg.data === 'string') { data(msg.data); return; }
    try { if ((JSON.parse(new TextDecoder().decode(msg.data as ArrayBuffer)) as { type?: string }).type === 'exit') exit(); } catch { return; }
  });
  socket.addEventListener('close', () => closed());
  const send = (frame: string): void => {
    if (socket.readyState === WebSocket.OPEN) socket.send(frame);
    else if (socket.readyState === WebSocket.CONNECTING) socket.addEventListener('open', () => socket.send(frame), { once: true });
  };
  return {
    send: (chunk) => send(JSON.stringify({ type: 'input', data: chunk })),
    resize: (cols, rows) => send(JSON.stringify({ type: 'resize', cols, rows })),
    onData: (handler) => { data = handler; },
    onExit: (handler) => { exit = handler; },
    onClose: (handler) => { closed = handler; },
    close: () => socket.close(),
  };
}

interface EngineTerminal { id: string; title: string; kind?: string; alive?: boolean }
const record = (x: EngineTerminal): DockTerminal<OwnKind> => ({ id: x.id, title: x.title, alive: x.alive !== false, kind: KINDS.find((k) => k === x.kind) ?? 'shell' });
const mod = (e: KeyboardEvent): boolean => (isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);
const inDock = (e: KeyboardEvent): boolean => e.target instanceof Element && e.target.closest('.ft-dock') !== null;
const anyLayer = (): boolean => document.querySelector('#overlay-root [role="dialog"], #overlay-root .fc-dialog, .fc-home-host:not(:empty)') !== null;

let storedAllowed = false;
async function storeChoice(value: StoredChoice): Promise<void> {
  storedAllowed = value === 'allowed';
  try { await call('/api/settings', 'POST', { agentsAllowed: value === 'allowed', agentsBlocked: value === 'blocked' }); } catch { return; }
}

function defaultChatPane(node: HTMLElement, hooks: ChatPaneHooks): DockOwnChat {
  const pane = el('<div class="fc-dock-chat-pane"></div>');
  node.appendChild(pane);
  const panel = new ChatPanel(pane, () => null, { openClaude: hooks.openClaude, fill: hooks.fill });
  return { send: (said) => panel.ask(said), shown: () => panel.sync(), hidden: () => panel.rest(), closed: () => panel.rest(), busy: () => panel.isBusy() };
}

export function formchemDock(host: DockHost = {}, dock: () => FormchemDockHandle | null = () => null): DockAdapter<OwnKind> {
  const allowed = (): boolean => host.allowed?.() ?? storedAllowed;
  const choose = (value: StoredChoice): void => { if (host.choose) host.choose(value); else void storeChoice(value); };
  const layerOpen = (): boolean => host.layerOpen?.() ?? anyLayer();
  watchConsent();
  const hooks: ChatPaneHooks = {
    openClaude: (resume) => { void dock()?.claude(undefined, resume); },
    fill: (said) => {
      const line = dock()?.root.querySelector<HTMLInputElement>('.ft-dock-ask input');
      if (!line) return false;
      line.value = said;
      line.focus();
      return true;
    },
  };
  const words = { app: 'FormChem', noun: 'drawing', start: './formchem boot' };
  return {
    words: { ...words, example: 'draw aspirin and tidy its layout', lead: 'Chat with an assistant about this drawing' },
    strings: {
      grok: 'Grok Build',
      tourClose: 'Skip',
      tourInstalledBody: 'Claude Code is installed. The robot button here opens it; the first time, it may ask you to sign in. Codex, OpenCode, Grok Build, Cursor, Antigravity and Ollama each get a button of their own here when they are on this computer, and More agents installs any that are missing.',
      tourReadyBody: 'Claude Code is installed and signed in. The robot button here opens it when you want it to take on a bigger job. Codex, OpenCode, Grok Build, Cursor, Antigravity and Ollama each get a button of their own here when they are on this computer, and More agents installs any that are missing.',
      chatPlaceholder: 'Ask about your {noun} (Enter to send)', askLabel: 'Ask about your {noun}', send: 'Send', tourChatBody: 'Type what you want in this line, for example "{example}", and press Enter. Your assistant does it in {app}.', consentAlwaysAll: 'Always allow this tool, for any outside agent, until {app} restarts' },
    placement: {
      mode: 'own',
      storage: { key: DOCK_KEY },
      sizes: DOCK_SIZES,
      canDockRight: () => window.innerWidth >= RIGHT_FROM,
    },
    isDockChord: (e) => mod(e) && !e.altKey && !e.shiftKey && (e.code === 'Backquote' || e.code === 'KeyJ') && !(layerOpen() && !inDock(e)),
    chordLabel: () => `${isMac ? 'Cmd' : 'Ctrl'}+J`,
    passKey: (e) => mod(e) && e.shiftKey && !e.altKey && (e.code === 'Backquote' || e.code === 'KeyP'),
    tabs: () => ({ builtin: onAndroid() ? ['chat'] : [...OFFERED], own: host.ownTabs?.() ?? [] }),
    classes: { iconButton: 'fc-tt-btn', button: 'fc-btn fc-btn-sm', primaryButton: 'fc-btn fc-btn-sm fc-btn-primary', input: 'fc-input', select: 'fc-input', note: 'fc-note' },
    t: (_key, english) => t(english.replace(/\{(app|noun|start)\}/g, (_m, name: 'app' | 'noun' | 'start') => words[name])),
    onTheme: (handler) => { document.addEventListener(SETTINGS_EVENT, handler); },
    keyHeaders: (): Record<string, string> => (windowKey() ? { [WINDOW_KEY_HEADER]: windowKey() } : {}),
    errors: {
      message: (err) => (err instanceof DockError ? err.message : null),
      kind: (err) => {
        if (err instanceof TypeError) return 'unreachable';
        if (!(err instanceof DockError)) return null;
        if (err.status === 403) return 'refused';
        if (err.status === 409) return 'notInstalled';
        if (err.status === 404 || err.status === 405) return 'oldEngine';
        return err.status === 502 || err.status === 503 || err.status === 504 ? 'unreachable' : null;
      },
    },
    firstRun: () => host.firstRun?.() ?? !layerOpen(),
    terminal: {
      list: async () => (await call<{ terminals: EngineTerminal[] }>('/api/terminal')).terminals.map(record),
      open: async (kind, o) => {
        const size = { cols: o.cols, rows: o.rows };
        if (kind === 'shell') return record(await call<EngineTerminal>('/api/terminal', 'POST', size));
        if (kind !== 'claude') return record(await call<EngineTerminal>(`/api/agent/${kind}/open`, 'POST', size));
        const extra = o.prompt ? host.context?.() ?? '' : '';
        const prompt = o.prompt && extra ? `${o.prompt} (${extra})` : o.prompt;
        return record(await call<EngineTerminal>('/api/agent/claude/open', 'POST', { ...size, ...(prompt ? { prompt } : {}), ...(o.resume ? { resume: o.resume } : {}) }));
      },
      restart: async (id) => { await call<EngineTerminal>(`/api/terminal/${encodeURIComponent(id)}/restart`, 'POST', {}); },
      close: async (id) => { await call<{ ok: boolean }>(`/api/terminal/${encodeURIComponent(id)}`, 'DELETE'); },
      channel: async (id) => {
        const ticket = await streamTicket();
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        return socketChannel(new WebSocket(`${proto}//${location.host}/api/terminal/${encodeURIComponent(id)}/stream?ticket=${encodeURIComponent(ticket)}`));
      },
    },
    agentStatus: async () => {
      let said: Partial<Record<DockProgram | OwnKind, { installed?: unknown; version?: unknown; install?: unknown; signedIn?: unknown; said?: unknown }>>;
      try { said = await call('/api/agent/status'); } catch { return null; }
      const out: DockAgentStatus<OwnKind> = {};
      for (const kind of ['claude', 'codex', 'opencode', 'grok', 'cursor', 'antigravity', 'ollama'] as const) {
        const s = said[kind];
        if (s) out[kind] = { installed: s.installed === true, version: text(s.version) || null, install: text(s.install), signedIn: typeof s.signedIn === 'boolean' ? s.signedIn : null, ...(LABELS[kind] ? { label: LABELS[kind] } : {}), ...(s.installed !== true && text(s.said) ? { note: text(s.said) } : {}) };
      }
      return out;
    },
    install: async (kind, o) => record(await call<EngineTerminal>('/api/agents/install', 'POST', { kind, cols: o.cols, rows: o.rows })),
    chat: { pane: (node) => (host.chatPane ?? defaultChatPane)(node, hooks), ask: 'line' },
    consent: { subscribe: (add, withdraw) => outsideAgents.subscribe(add, withdraw), answer: (id, choice) => outsideAgents.answer(id, choice) },
    storedChoice: {
      get: async (): Promise<StoredChoiceState> => {
        try {
          const s = await call<{ agentsAllowed?: unknown; agentsBlocked?: unknown; sealBroken?: unknown }>('/api/settings');
          storedAllowed = s.agentsAllowed === true;
          return { value: s.agentsBlocked === true ? 'blocked' : s.agentsAllowed === true || allowed() ? 'allowed' : 'ask', changedOutside: s.sealBroken === true };
        } catch { return { value: allowed() ? 'allowed' : 'ask', changedOutside: false }; }
      },
      set: (value) => { choose(value); return Promise.resolve(); },
    },
    openSettings: () => host.openSettings?.(),
  };
}
