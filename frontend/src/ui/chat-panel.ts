import { t } from '../i18n';
import { el, patchList, setClass, setHidden, setText } from './dom';
import { icon } from './icons';
import { toast } from './toast';
import { signedUrl } from '../io/signed-url';

const REOPEN_MS = 2000;

type Role = 'user' | 'assistant' | 'tool' | 'note';
type Mode = 'connected' | 'claudecode' | 'anthropic' | 'openai' | 'ollama';

interface Msg { id: string; role: Role; text: string; state?: string; ok?: boolean; result?: string; level?: string; by?: string; at: number }
interface Cfg {
  provider: Mode;
  claudecode: { model: string };
  anthropic: { model: string; baseUrl: string };
  openai: { model: string; baseUrl: string };
  ollama: { model: string; url: string };
  hasKey: { anthropic: boolean; openai: boolean };
}
interface Status { busy: boolean; listening: number; lastPoll: number }
interface ClaudeSession { id: string; title: string; modified: number; messages: number }

export interface ChatHooks { copyPrompt?: () => void; mcpCommand?: () => Promise<string>; openClaude?: (resume?: string) => void; fill?: (text: string) => boolean }

const MODES: { id: Mode; label: string }[] = [
  { id: 'connected', label: 'Connected agent (no key)' },
  { id: 'claudecode', label: 'Claude Code (your sign-in)' },
  { id: 'anthropic', label: 'Anthropic API key' },
  { id: 'openai', label: 'OpenAI-compatible API key' },
  { id: 'ollama', label: 'Local model (Ollama)' },
];
const PROVIDER_NAME: Record<Mode, string> = { connected: 'Connected agent', claudecode: 'Claude Code', anthropic: 'Anthropic API', openai: 'OpenAI-compatible API', ollama: 'Local model (Ollama)' };
const PROMPT = 'FormChem is open on this computer and has an MCP server at {0}. It needs the agent token: send the header Authorization: Bearer followed by the token that ./formchem agents token prints in the FormChem folder (or connect with ./formchem mcp, which sends it itself). Connect to it, call get_context, then check the FormChem chat with chat_inbox and answer the person there with chat_reply. Keep listening until they say they are done.';

async function call<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) {
    let detail = '';
    try { detail = ((await r.json()) as { detail?: string }).detail ?? ''; } catch { detail = ''; }
    throw new Error(detail || t(`The engine answered ${r.status}.`));
  }
  return (await r.json()) as T;
}

function hostOf(url: string): string {
  try { return new URL(url).hostname; } catch { return url; }
}
function isLocalHost(h: string): boolean {
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

export class ChatPanel {
  readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly stopBtn: HTMLButtonElement;
  private readonly settings: HTMLElement;
  private readonly provName: HTMLElement;
  private readonly where: HTMLElement;
  private readonly dot: HTMLElement;
  private cfg: Cfg | null = null;
  private msgs: Msg[] = [];
  private nodes = new Map<string, HTMLElement>();
  private cid = '';
  private source: EventSource | null = null;
  private dropped = false;
  private status: Status = { busy: false, listening: 0, lastPoll: 0 };
  private stick = true;
  private auto = false;
  private raf = 0;
  private timer = 0;
  private open = new Set<string>();
  private testing = false;

  constructor(host: HTMLElement, private readonly docId: () => string | null, private readonly hooks: ChatHooks = {}) {
    this.root = el(`<div class="fc-chat">
<div class="fc-chat-head"><span class="fc-chat-dot" aria-hidden="true"></span><div class="fc-chat-prov"><span class="fc-chat-prov-name">${t('Connected agent')}</span><span class="fc-chat-where"></span></div>
<button class="fc-icon-btn fc-chat-stop" type="button" data-a="stop" title="${t('Stop')}" aria-label="${t('Stop')}" hidden>${icon('stop', 14)}</button>
<button class="fc-icon-btn" type="button" data-a="clear" title="${t('Clear conversation')}" aria-label="${t('Clear conversation')}">${icon('delete', 14)}</button>
<button class="fc-icon-btn" type="button" data-a="settings" title="${t('Chat settings')}" aria-label="${t('Chat settings')}" aria-expanded="false">${icon('settings', 14)}</button></div>
<div class="fc-chat-main">
<div class="fc-chat-list" role="log" aria-live="polite" aria-label="${t('Chat')}"></div>
<div class="fc-chat-empty"></div>
<div class="fc-chat-settings" hidden></div></div></div>`);
    this.list = this.root.querySelector('.fc-chat-list') as HTMLElement;
    this.empty = this.root.querySelector('.fc-chat-empty') as HTMLElement;
    this.stopBtn = this.root.querySelector('[data-a="stop"]') as HTMLButtonElement;
    this.settings = this.root.querySelector('.fc-chat-settings') as HTMLElement;
    this.provName = this.root.querySelector('.fc-chat-prov-name') as HTMLElement;
    this.where = this.root.querySelector('.fc-chat-where') as HTMLElement;
    this.dot = this.root.querySelector('.fc-chat-dot') as HTMLElement;
    this.buildSettings();
    this.buildEmpty();
    this.wire();
    host.appendChild(this.root);
    void this.loadConfig();
    this.timer = window.setInterval(() => this.tick(), 1500);
    this.tick();
  }

  sync(): void { this.tick(); }

  rest(): void { this.close(); }

  isBusy(): boolean { return this.status.busy; }

  async ask(text: string): Promise<boolean> {
    const said = text.trim();
    if (!this.cid) this.tick();
    if (!said || this.status.busy || !this.cid) return false;
    this.stick = true;
    try { await call(`/api/chat/${encodeURIComponent(this.cid)}/send`, 'POST', { text: said }); return true; } catch (err) {
      toast((err as Error).message, 'error');
      return false;
    }
  }

  dispose(): void {
    window.clearInterval(this.timer);
    this.close();
    cancelAnimationFrame(this.raf);
    this.root.remove();
  }

  private wire(): void {
    this.root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const hit = target.closest<HTMLElement>('[data-a]');
      const a = hit?.dataset.a;
      if (a === 'stop') void this.stop();
      else if (a === 'clear') void this.clear();
      else if (a === 'settings') this.toggleSettings();
      else if (a === 'copy-prompt') void this.copyPrompt();
      else if (a === 'copy-cmd') void this.copyCommand();
      else if (a === 'claude-terminal') void this.toTerminal();
      else if (a === 'claude-list') void this.listSessions();
      else if (a === 'claude-adopt') void this.adopt();
      else if (a === 'save-key') void this.saveKey(hit?.dataset.p as 'anthropic' | 'openai');
      else if (a === 'remove-key') void this.removeKey(hit?.dataset.p as 'anthropic' | 'openai');
      else if (a === 'test') void this.test();
      else if (a === 'tool') this.toggleTool(target.closest<HTMLElement>('.fc-chat-tool'));
      else if (a === 'hint') { const hint = hit?.dataset.t ?? ''; if (!this.hooks.fill?.(hint)) void this.ask(hint); }
    });
    this.list.addEventListener('scroll', () => {
      if (this.auto) { this.auto = false; return; }
      this.stick = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 48;
    }, { passive: true });
    this.settings.addEventListener('change', (e) => this.onField(e.target as HTMLElement));
  }

  private tick(): void {
    const visible = this.root.offsetParent !== null;
    const want = visible ? this.docId() ?? 'general' : '';
    if (!want) { if (this.source) this.close(); return; }
    if (want !== this.cid || !this.source) this.connect(want);
    if (this.cfg?.provider === 'connected') this.paintHead();
  }

  private close(): void {
    this.source?.close();
    this.source = null;
    this.dropped = false;
  }

  private connect(cid: string): void {
    this.close();
    if (cid !== this.cid) {
      this.cid = cid;
      this.msgs = [];
      this.reconcile();
    }
    const src = new EventSource(signedUrl(`/api/chat/${encodeURIComponent(cid)}/events`));
    this.source = src;
    src.onmessage = (e) => { try { this.onEvent(JSON.parse(e.data as string) as Record<string, unknown>); } catch { return; } };
    src.onerror = () => {
      if (this.source !== src) return;
      src.close();
      this.source = null;
      this.dropped = true;
      window.setTimeout(() => { if (this.dropped && this.source === null && this.cid === cid) this.connect(cid); }, REOPEN_MS);
    };
  }

  private onEvent(ev: Record<string, unknown>): void {
    const kind = ev.t as string;
    if (kind === 'state') {
      this.msgs = (ev.messages as Msg[]) ?? [];
      this.setStatus(ev as unknown as Status);
      if (this.cfg && typeof ev.mode === 'string' && this.cfg.provider !== ev.mode) { this.cfg.provider = ev.mode as Mode; this.paintSettings(); }
      this.reconcile();
    } else if (kind === 'msg') {
      const m = ev.m as Msg;
      if (!this.msgs.some((x) => x.id === m.id)) { this.msgs.push(m); this.reconcile(); }
    } else if (kind === 'patch') {
      const m = this.msgs.find((x) => x.id === ev.id);
      if (!m) return;
      Object.assign(m, ev.f as object);
      const node = this.nodes.get(m.id);
      if (node) this.paint(node, m);
      this.afterChange();
    } else if (kind === 'delta') {
      const m = this.msgs.find((x) => x.id === ev.id);
      if (!m) return;
      m.text += ev.text as string;
      const node = this.nodes.get(m.id);
      const body = node?.querySelector('.fc-chat-text');
      const tn = body?.firstChild as Text | null | undefined;
      if (tn) tn.appendData(ev.text as string);
      else if (body) body.textContent = m.text;
      this.afterChange();
    } else if (kind === 'clear') {
      this.msgs = [];
      this.reconcile();
    } else if (kind === 'status') {
      this.setStatus(ev as unknown as Status);
    }
  }

  private setStatus(s: Status): void {
    this.status = { busy: !!s.busy, listening: s.listening ?? 0, lastPoll: s.lastPoll ?? 0 };
    setHidden(this.stopBtn, !this.status.busy);
    this.paintHead();
    this.paintEmpty();
  }

  private reconcile(): void {
    patchList(this.list, this.msgs, {
      key: (m) => m.id,
      create: (m) => { const n = this.build(m); this.nodes.set(m.id, n); this.paint(n, m); return n; },
      update: (n, m) => this.paint(n, m),
    });
    for (const k of Array.from(this.nodes.keys())) if (!this.msgs.some((m) => m.id === k)) this.nodes.delete(k);
    this.paintEmpty();
    this.afterChange();
  }

  private afterChange(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (!this.stick) return;
      const end = this.list.scrollHeight - this.list.clientHeight;
      if (Math.abs(this.list.scrollTop - end) > 1) { this.auto = true; this.list.scrollTop = end; }
    });
  }

  private build(m: Msg): HTMLElement {
    if (m.role === 'user') return el('<div class="fc-chat-msg is-user"><div class="fc-chat-bubble"></div><div class="fc-chat-meta"></div></div>');
    if (m.role === 'assistant') return el('<div class="fc-chat-msg is-assistant"><div class="fc-chat-who"></div><div class="fc-chat-text"></div></div>');
    if (m.role === 'tool') return el(`<div class="fc-chat-tool"><button class="fc-chat-tool-row" type="button" data-a="tool" aria-expanded="false"><span class="fc-chat-tool-ico">${icon('agent', 12)}</span><span class="fc-chat-tool-text"></span><span class="fc-chat-tool-state"></span></button><pre class="fc-chat-tool-detail" hidden></pre></div>`);
    return el('<div class="fc-chat-note"></div>');
  }

  private paint(n: HTMLElement, m: Msg): void {
    if (m.role === 'user') {
      setText(n.querySelector('.fc-chat-bubble'), m.text);
      const meta = m.state === 'queued' ? t('Waiting for your agent to pick this up') : m.state === 'seen' ? t('Your agent has read this') : '';
      setText(n.querySelector('.fc-chat-meta'), meta);
    } else if (m.role === 'assistant') {
      setText(n.querySelector('.fc-chat-who'), m.by ?? '');
      setText(n.querySelector('.fc-chat-text'), m.text);
      setClass(n, 'is-streaming', m.state === 'streaming');
      setClass(n, 'has-who', !!m.by);
    } else if (m.role === 'tool') {
      setText(n.querySelector('.fc-chat-tool-text'), m.text);
      const st = m.state === 'running' ? 'running' : m.ok === false ? 'failed' : 'done';
      const s = n.querySelector('.fc-chat-tool-state') as HTMLElement;
      if (s.dataset.s !== st) {
        s.dataset.s = st;
        s.innerHTML = st === 'running' ? icon('loading', 12) : st === 'failed' ? icon('error', 12) : icon('check', 12);
      }
      setClass(n, 'is-failed', st === 'failed');
      const d = n.querySelector('.fc-chat-tool-detail') as HTMLElement;
      setText(d, m.result ?? '');
      setHidden(d, !this.open.has(m.id) || !m.result);
    } else {
      setText(n, m.text);
      setClass(n, 'is-error', m.level === 'error');
    }
    if (n.dataset.id !== m.id) n.dataset.id = m.id;
  }

  private toggleTool(n: HTMLElement | null): void {
    if (!n?.dataset.id) return;
    const id = n.dataset.id;
    if (this.open.has(id)) this.open.delete(id); else this.open.add(id);
    const d = n.querySelector('.fc-chat-tool-detail') as HTMLElement;
    const m = this.msgs.find((x) => x.id === id);
    setHidden(d, !this.open.has(id) || !m?.result);
    n.querySelector('.fc-chat-tool-row')?.setAttribute('aria-expanded', String(this.open.has(id)));
  }

  private async stop(): Promise<void> {
    try { await call(`/api/chat/${encodeURIComponent(this.cid)}/stop`, 'POST', {}); } catch (err) { toast((err as Error).message, 'error'); }
  }

  private async clear(): Promise<void> {
    if (!this.msgs.length || !this.cid) return;
    try { await call(`/api/chat/${encodeURIComponent(this.cid)}`, 'DELETE'); } catch (err) { toast((err as Error).message, 'error'); }
  }

  private paintHead(): void {
    const c = this.cfg;
    if (!c) return;
    const mode = c.provider;
    const model = mode === 'connected' ? '' : c[mode].model;
    setText(this.provName, t(PROVIDER_NAME[mode]) + (model ? ` · ${model}` : ''));
    let where = t('Handled by your own agent session');
    let dot = 'is-off';
    if (mode === 'connected') {
      const ago = this.status.lastPoll ? Math.max(0, Math.round(Date.now() / 1000 - this.status.lastPoll)) : -1;
      if (this.status.listening > 0) { where += ` · ${t('listening')}`; dot = 'is-on'; }
      else if (ago >= 0 && ago < 300) { where += ` · ${ago < 60 ? t(`last seen ${ago}s ago`) : t(`last seen ${Math.round(ago / 60)} min ago`)}`; dot = 'is-idle'; }
      else where += ` · ${t('no agent seen yet')}`;
    } else if (mode === 'claudecode') {
      where = t('Your Claude Code sign-in, run on this computer');
      dot = 'is-on';
    } else {
      const url = mode === 'ollama' ? c.ollama.url : c[mode].baseUrl;
      const h = hostOf(url);
      where = isLocalHost(h) ? t('Stays on this computer') : t(`Sends your messages to ${h}`);
      dot = mode === 'ollama' || c.hasKey[mode] ? 'is-on' : 'is-off';
    }
    setText(this.where, where);
    const cls = `fc-chat-dot ${dot}`;
    if (this.dot.className !== cls) this.dot.className = cls;
  }

  private buildEmpty(): void {
    this.empty.innerHTML = `<div class="fc-chat-empty-in"><div class="fc-chat-empty-title">${icon('agent', 16)}<span>${t('Chat with an assistant about this drawing')}</span></div>
<p class="fc-chat-empty-lead"></p>
<ol class="fc-chat-steps"><li>${t('Connect your agent once: paste the prompt below into Claude Code, Codex, Cursor, Antigravity or Grok, or add FormChem as an MCP server.')}</li><li>${t('Ask it to check the FormChem chat. It reads your messages and answers here, and its edits can be undone.')}</li></ol>
<div class="fc-chat-empty-acts"><button class="fc-btn fc-btn-sm" type="button" data-a="copy-prompt">${icon('agent', 14)}${t('Copy a prompt for your agent')}</button><button class="fc-btn fc-btn-sm" type="button" data-a="copy-cmd">${icon('link', 14)}${t('Copy MCP command')}</button></div>
<div class="fc-chat-hints"><button class="fc-chat-hint" type="button" data-a="hint" data-t="${t('Draw caffeine and tidy its layout.')}">${t('Draw caffeine')}</button><button class="fc-chat-hint" type="button" data-a="hint" data-t="${t('Explain what is on the canvas.')}">${t('Explain the drawing')}</button></div></div>`;
  }

  private paintEmpty(): void {
    const show = this.msgs.length === 0;
    setHidden(this.empty, !show);
    if (!show || !this.cfg) return;
    const connected = this.cfg.provider === 'connected';
    setHidden(this.empty.querySelector('.fc-chat-steps') as HTMLElement, !connected);
    setHidden(this.empty.querySelector('.fc-chat-empty-acts') as HTMLElement, !connected);
    setHidden(this.empty.querySelector('.fc-chat-hints') as HTMLElement, connected);
    setText(this.empty.querySelector('.fc-chat-empty-lead'), connected
      ? t('No key needed. Your own Claude Code, Codex, Cursor, Antigravity or Grok session answers here over MCP; FormChem sends nothing anywhere.')
      : t(`Using ${PROVIDER_NAME[this.cfg.provider]}. Ask for edits in plain words; every edit can be undone and follows the Agents setting.`));
  }

  private async toTerminal(): Promise<void> {
    let session = '';
    try { session = (await call<{ claudeSession?: string }>(`/api/chat/${encodeURIComponent(this.cid)}`)).claudeSession ?? ''; } catch { session = ''; }
    this.hooks.openClaude?.(session || undefined);
  }

  private async listSessions(): Promise<void> {
    const sel = this.settings.querySelector<HTMLSelectElement>('[data-f="claude.session"]');
    const row = this.settings.querySelector<HTMLElement>('.fc-chat-adopt');
    if (!sel || !row) return;
    try {
      const r = await call<{ sessions: ClaudeSession[] }>('/api/chat/claude/sessions');
      if (!r.sessions.length) { toast(t('No Claude Code conversation in FormChem yet. Open one in the terminal dock first.'), 'error'); return; }
      const when = (s: number): string => new Date(s * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      sel.replaceChildren(...r.sessions.map((s) => new Option(`${s.title || t('Untitled')} · ${when(s.modified)} · ${s.messages}`, s.id)));
      setHidden(row, false);
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
  }

  private async adopt(): Promise<void> {
    const sel = this.settings.querySelector<HTMLSelectElement>('[data-f="claude.session"]');
    const got = sel?.value ?? '';
    if (!got) return;
    try {
      await call(`/api/chat/${encodeURIComponent(this.cid)}/adopt`, 'POST', { session: got });
      setHidden(this.settings.querySelector('.fc-chat-adopt') as HTMLElement, true);
      if (this.cfg && this.cfg.provider !== 'claudecode') toast(t('Switch Assistant to Claude Code (your sign-in) to continue it here.'));
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
  }

  private async engineUrl(): Promise<string> {
    const caps = await call<{ port?: number }>('/api/capabilities');
    return `http://127.0.0.1:${caps.port ?? 8220}/mcp`;
  }

  private async copyPrompt(): Promise<void> {
    if (this.hooks.copyPrompt) { this.hooks.copyPrompt(); return; }
    try {
      const url = await this.engineUrl();
      await navigator.clipboard.writeText(t(PROMPT).replace('{0}', url));
      toast(t('Copied a prompt for your agent.'));
    } catch { toast(t('Could not copy.'), 'error'); }
  }

  private async copyCommand(): Promise<void> {
    try {
      const cmd = this.hooks.mcpCommand ? await this.hooks.mcpCommand() : `claude mcp add --transport http formchem ${await this.engineUrl()}`;
      await navigator.clipboard.writeText(cmd);
      toast(t('Copied the MCP command.'));
    } catch { toast(t('Could not copy.'), 'error'); }
  }

  private buildSettings(): void {
    const keyBlock = (p: 'anthropic' | 'openai', base: string): string => `<div class="fc-chat-sec" data-p="${p}" hidden>
<label class="fc-chat-lab">${t('Model')}</label><input class="fc-input" data-f="${p}.model" list="fc-chat-models-${p}" spellcheck="false" autocomplete="off"><datalist id="fc-chat-models-${p}"></datalist>
<label class="fc-chat-lab">${t('Base URL')}</label><input class="fc-input" data-f="${p}.baseUrl" placeholder="${base}" spellcheck="false" autocomplete="off">
<label class="fc-chat-lab">${t('API key')}</label><div class="fc-chat-keyrow"><input class="fc-input" type="password" data-key="${p}" autocomplete="new-password" spellcheck="false" placeholder="${t('Paste a key')}"><button class="fc-btn fc-btn-sm" type="button" data-a="save-key" data-p="${p}">${t('Save')}</button><button class="fc-btn fc-btn-sm" type="button" data-a="remove-key" data-p="${p}">${t('Remove')}</button></div>
<div class="fc-note fc-chat-keynote" data-keynote="${p}"></div></div>`;
    this.settings.innerHTML = `<div class="fc-chat-set-in"><label class="fc-chat-lab">${t('Assistant')}</label><select class="fc-input" data-f="provider" aria-label="${t('Assistant')}">${MODES.map((m) => `<option value="${m.id}">${t(m.label)}</option>`).join('')}</select>
<div class="fc-chat-sec" data-p="connected"><div class="fc-note">${t('Your Claude Code, Codex, Cursor, Antigravity or Grok session connects over MCP and answers in this panel. No key, nothing sent by FormChem.')}</div>
<div class="fc-chat-empty-acts"><button class="fc-btn fc-btn-sm" type="button" data-a="copy-prompt">${icon('agent', 14)}${t('Copy a prompt')}</button><button class="fc-btn fc-btn-sm" type="button" data-a="copy-cmd">${icon('link', 14)}${t('Copy MCP command')}</button></div></div>
<div class="fc-chat-sec" data-p="claudecode" hidden><div class="fc-note">${t('FormChem runs your own Claude Code (claude -p) with FormChem\'s tools only. It uses your Claude sign-in; no key is stored here. Run claude once in a terminal to sign in.')}</div>
<label class="fc-chat-lab">${t('Model')}</label><select class="fc-input" data-f="claudecode.model" aria-label="${t('Claude Code model')}"><option value="">${t('Claude Code default')}</option><option value="sonnet">Sonnet</option><option value="opus">Opus</option><option value="haiku">Haiku</option></select>
<div class="fc-chat-empty-acts"><button class="fc-btn fc-btn-sm" type="button" data-a="claude-terminal">${icon('terminal', 14)}${t('Continue in the terminal')}</button><button class="fc-btn fc-btn-sm" type="button" data-a="claude-list" title="${t('Bring a conversation you had in a Claude Code tab into this chat')}">${t('From Claude Code...')}</button></div>
<div class="fc-chat-adopt" hidden><select class="fc-input" data-f="claude.session" aria-label="${t('Claude Code conversation')}"></select><button class="fc-btn fc-btn-sm fc-btn-primary" type="button" data-a="claude-adopt">${t('Continue')}</button></div></div>
${keyBlock('anthropic', 'https://api.anthropic.com')}${keyBlock('openai', 'https://api.openai.com/v1')}
<div class="fc-chat-sec" data-p="ollama" hidden><label class="fc-chat-lab">${t('Ollama address')}</label><input class="fc-input" data-f="ollama.url" placeholder="http://127.0.0.1:11434" spellcheck="false" autocomplete="off">
<label class="fc-chat-lab">${t('Model')}</label><select class="fc-input" data-f="ollama.model" aria-label="${t('Ollama model')}"><option value="">${t('Test the connection to list models')}</option></select>
<div class="fc-note">${t('Runs on this computer. Models without tool support can chat but cannot edit the drawing.')}</div></div>
<div class="fc-chat-testrow"><button class="fc-btn fc-btn-sm" type="button" data-a="test">${t('Test connection')}</button><span class="fc-note fc-chat-testmsg" role="status"></span></div></div>`;
  }

  private toggleSettings(): void {
    const open = this.settings.hidden;
    setHidden(this.settings, !open);
    this.root.querySelector('[data-a="settings"]')?.setAttribute('aria-expanded', String(open));
    if (open) this.paintSettings();
  }

  private async loadConfig(): Promise<void> {
    try {
      this.cfg = await call<Cfg>('/api/chat/config');
      this.paintHead();
      this.paintSettings();
      this.paintEmpty();
    } catch { return; }
  }

  private field(path: string): HTMLInputElement | HTMLSelectElement | null {
    return this.settings.querySelector(`[data-f="${path}"]`);
  }

  private paintSettings(): void {
    const c = this.cfg;
    if (!c) return;
    const set = (path: string, v: string): void => { const f = this.field(path); if (f && f.value !== v && document.activeElement !== f) f.value = v; };
    set('provider', c.provider);
    set('claudecode.model', c.claudecode?.model ?? '');
    set('anthropic.model', c.anthropic.model);
    set('anthropic.baseUrl', c.anthropic.baseUrl);
    set('openai.model', c.openai.model);
    set('openai.baseUrl', c.openai.baseUrl);
    set('ollama.url', c.ollama.url);
    const sel = this.field('ollama.model') as HTMLSelectElement;
    if (c.ollama.model && !Array.from(sel.options).some((o) => o.value === c.ollama.model)) sel.add(new Option(c.ollama.model, c.ollama.model));
    set('ollama.model', c.ollama.model);
    this.settings.querySelectorAll<HTMLElement>('.fc-chat-sec').forEach((s) => setHidden(s, s.dataset.p !== c.provider));
    setHidden(this.settings.querySelector('.fc-chat-testrow') as HTMLElement, c.provider === 'connected');
    for (const p of ['anthropic', 'openai'] as const) {
      setText(this.settings.querySelector(`[data-keynote="${p}"]`), c.hasKey[p] ? t('A key is saved on this computer. It is never shown again or sent anywhere except this provider.') : p === 'openai' ? t('Optional for local OpenAI-compatible servers. Stored only on this computer.') : t('Stored only on this computer, in the FormChem data folder.'));
      const rm = this.settings.querySelector<HTMLButtonElement>(`[data-a="remove-key"][data-p="${p}"]`);
      if (rm && rm.disabled !== !c.hasKey[p]) rm.disabled = !c.hasKey[p];
    }
    this.paintHead();
  }

  private onField(target: HTMLElement): void {
    const c = this.cfg;
    const f = (target as HTMLInputElement).dataset.f;
    if (!c || !f || f === 'claude.session') return;
    const v = (target as HTMLInputElement).value.trim();
    if (f === 'provider') c.provider = v as Mode;
    else {
      const [p, k] = f.split('.') as ['claudecode' | 'anthropic' | 'openai' | 'ollama', string];
      c[p] ??= { model: '' } as never;
      (c[p] as Record<string, string>)[k] = v;
    }
    this.paintSettings();
    this.paintEmpty();
    void this.persist().then(() => { if (f === 'provider' || f === 'ollama.url') void this.test(true); });
  }

  private async persist(): Promise<void> {
    const c = this.cfg;
    if (!c) return;
    const chat = { provider: c.provider, claudecode: c.claudecode, anthropic: c.anthropic, openai: c.openai, ollama: c.ollama };
    try { await call('/api/settings', 'POST', { chat }); } catch (err) { toast((err as Error).message, 'error'); }
  }

  private async test(quiet = false): Promise<void> {
    const c = this.cfg;
    const msg = this.settings.querySelector('.fc-chat-testmsg') as HTMLElement;
    if (!c || c.provider === 'connected' || this.testing) { if (c?.provider === 'connected') setText(msg, ''); return; }
    this.testing = true;
    if (!quiet) setText(msg, t('Testing...'));
    try {
      await this.persist();
      const r = await call<{ ok: boolean; message: string; models: string[] }>('/api/chat/test', 'POST', { provider: c.provider });
      setText(msg, r.ok ? r.message : `${t('Failed.')} ${r.message}`);
      setClass(msg, 'is-bad', !r.ok);
      if (r.ok) this.fillModels(c.provider, r.models);
    } catch (err) {
      setText(msg, (err as Error).message);
      setClass(msg, 'is-bad', true);
    } finally {
      this.testing = false;
    }
  }

  private fillModels(p: Mode, models: string[]): void {
    if (p === 'ollama') {
      const sel = this.field('ollama.model') as HTMLSelectElement;
      const cur = this.cfg?.ollama.model ?? '';
      const want = ['', ...models.filter((m) => m !== '')];
      if (cur && !want.includes(cur)) want.push(cur);
      const have = Array.from(sel.options).map((o) => o.value);
      if (have.join('|') !== want.join('|')) {
        sel.replaceChildren(...want.map((m) => new Option(m || (models.length ? t('Choose a model') : t('No models installed')), m)));
        sel.value = cur;
      }
    } else if (p !== 'connected' && p !== 'claudecode') {
      const dl = this.settings.querySelector(`#fc-chat-models-${p}`);
      if (dl) dl.replaceChildren(...models.map((m) => new Option(m, m)));
    }
  }

  private async saveKey(p: 'anthropic' | 'openai'): Promise<void> {
    const input = this.settings.querySelector<HTMLInputElement>(`[data-key="${p}"]`);
    const key = input?.value.trim() ?? '';
    if (!input || !key || !this.cfg) return;
    try {
      this.cfg.hasKey = await call<Cfg['hasKey']>('/api/chat/key', 'PUT', { provider: p, key });
      input.value = '';
      this.paintSettings();
      toast(t('Key saved on this computer.'));
    } catch (err) { toast((err as Error).message, 'error'); }
  }

  private async removeKey(p: 'anthropic' | 'openai'): Promise<void> {
    if (!this.cfg) return;
    try {
      this.cfg.hasKey = await call<Cfg['hasKey']>('/api/chat/key', 'PUT', { provider: p, key: '' });
      this.paintSettings();
    } catch (err) { toast((err as Error).message, 'error'); }
  }
}
