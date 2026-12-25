import { commands } from '../commands/registry';
import { t } from '../i18n';
import { api } from '../io/api';
import { VERSION } from '../version';
import { onAndroid } from './android';
import { copyButtonHtml, copyText, Dialog, flashCopied, segOn, segSet } from './dialogs';
import { el, escapeHtml, q, setChecked, setClass, setHidden, setText } from './dom';
import { PREFS_EVENT, agentsAllowed, errText, loadSettings, sealBroken, setAgentsAllowed, str } from './prefs/store';
import { toast } from './toast';

const DEFAULT_PORT = '8220';
const WINDOW_PORTS = new Set(['5220', '5221']);

interface Setup { id: string; tab: string; title: string; note: string; text: (url: string, token: string) => string }

const SETUP: Setup[] = [
  { id: 'install', tab: 'All at once', title: 'In the FormChem folder', note: 'Writes the Claude Code, Codex, Cursor and Antigravity configs with the agent token and installs the FormChem skill, so agents know the drawing format and tools.', text: () => './formchem agents install' },
  { id: 'claude', tab: 'Claude Code', title: 'In a terminal', note: 'Run once. Then ask Claude Code to draw or edit a structure.', text: (u, k) => `claude mcp add --transport http formchem ${u} --header "Authorization: Bearer ${k}"` },
  { id: 'codex', tab: 'Codex', title: '~/.codex/config.toml', note: 'Add this table, then restart Codex.', text: (u, k) => `[mcp_servers.formchem]\nurl = "${u}"\nhttp_headers = { "Authorization" = "Bearer ${k}" }` },
  { id: 'cursor', tab: 'Cursor', title: '~/.cursor/mcp.json', note: 'Or .cursor/mcp.json inside a project. Cursor picks it up on the next chat.', text: (u, k) => `{\n  "mcpServers": {\n    "formchem": { "url": "${u}", "headers": { "Authorization": "Bearer ${k}" } }\n  }\n}` },
  { id: 'desktop', tab: 'Claude Desktop', title: 'claude_desktop_config.json', note: 'Claude Desktop starts local servers over stdio: ./formchem mcp runs the same tools and sends the token itself. Use the full path to your FormChem folder.', text: () => '{\n  "mcpServers": {\n    "formchem": { "command": "/path/to/formchem/formchem", "args": ["mcp"] }\n  }\n}' },
];
const TOKEN_HOLDER = '<token>';

const h = (s: string): string => escapeHtml(t(s));

class AgentsDialog extends Dialog {
  private port = location.port && !WINDOW_PORTS.has(location.port) ? location.port : DEFAULT_PORT;
  private tab = 'install';
  private dataDir = '';
  private token = '';
  private readonly allow: HTMLInputElement;
  private readonly badge: HTMLElement;
  private readonly url: HTMLElement;
  private readonly engine: HTMLElement;
  private readonly seal: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly blocks: HTMLElement[] = [];

  constructor() {
    super(t('Agents and MCP'), 640);
    const card = el(`<div class="fc-dlg-card">
<div class="fc-dlg-card-row"><label class="fc-check"><input type="checkbox" data-f="allow"><span>${h('Let Claude Code, Codex, OpenCode, Grok Build, Cursor and Antigravity read and edit drawings')}</span></label><span class="fc-badge"></span></div>
<dl class="fc-kv"><dt>${h('MCP server')}</dt><dd class="fc-dlg-mcp-url" translate="no"></dd><dt>${h('Engine')}</dt><dd class="fc-dlg-engine" translate="no"></dd></dl>
<p class="fc-note" data-seal hidden>${h('The saved agent permission was changed outside FormChem, so it is off again.')}</p>
</div>`);
    this.allow = q<HTMLInputElement>(card, '[data-f="allow"]');
    this.badge = q(card, '.fc-badge');
    this.url = q(card, '.fc-dlg-mcp-url');
    this.engine = q(card, '.fc-dlg-engine');
    this.seal = q(card, '[data-seal]');
    this.tabs = el(`<div class="fc-seg fc-dlg-tabs" role="group">${SETUP.map((s) => `<button type="button" data-v="${s.id}"${s.id === 'install' ? '' : ' translate="no"'}>${s.id === 'install' ? h(s.tab) : escapeHtml(s.tab)}</button>`).join('')}</div>`);
    this.tabs.setAttribute('aria-label', t('Set up'));
    for (const s of SETUP) {
      const b = el(`<div class="fc-dlg-code" hidden><div class="fc-dlg-code-head"><span class="fc-dlg-code-title" translate="no"></span>${copyButtonHtml()}</div><pre class="fc-dlg-code-text" translate="no"></pre><p class="fc-note"></p></div>`);
      b.dataset.tab = s.id;
      setText(q(b, '.fc-dlg-code-title'), s.id === 'install' || s.id === 'claude' ? t(s.title) : s.title);
      setText(q(b, '.fc-note'), t(s.note));
      this.blocks.push(b);
    }
    const how = el(`<div class="fc-dlg-section"><div class="fc-dlg-section-title">${h('How agents work here')}</div><ul class="fc-dlg-steps is-bullets">
<li>${h('Agents see the same drawing you do, live, and their edits land as they work.')}</li>
<li>${h('Agents use the same command catalogue as the menus and the command palette.')}</li>
<li>${h('The MCP server listens on 127.0.0.1 only. Nothing leaves this computer unless your agent sends it.')}</li>
<li>${h('HTTP requests must carry the agent token shown above (./formchem agents token prints it). Keep it private like a password.')}</li>
<li>${h('Agent Activity, in the Window menu, lists every call an agent makes, undoes the latest one and stops an agent.')}</li>
<li>${h('Turn access off here or in Preferences > Plugins at any time. Only this window can turn it on.')}</li>
</ul></div>`);
    this.body.append(card, this.tabs, ...this.blocks, how);
    this.button(t('Agent Activity'), 'ghost', () => { this.close(); if (commands.has('agent-activity')) commands.run('agent-activity'); });
    this.button(t('Done'), 'primary', () => this.close());
    this.body.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-copy]');
      const pre = b?.closest('.fc-dlg-code')?.querySelector('.fc-dlg-code-text');
      if (b && pre) void copyText(pre.textContent ?? '').then((ok) => flashCopied(b, ok, () => toast(t('Could not copy. Select the text and copy it yourself.'), 'error')));
    });
    segOn(this.tabs, (v) => { this.tab = v; this.syncTabs(); });
    this.allow.addEventListener('change', () => {
      const on = this.allow.checked;
      this.syncBadge();
      void setAgentsAllowed(on).catch((e) => { toast(`${t('Could not change agent access:')} ${t(errText(e))}`, 'error'); void this.syncAllow(); });
    });
    document.addEventListener(PREFS_EVENT, (e) => {
      const keys = (e as CustomEvent<{ keys?: string[] }>).detail?.keys ?? [];
      if (this.isOpen && keys.includes('agentsAllowed')) void this.syncAllow();
    });
  }

  async show(): Promise<void> {
    this.syncPort();
    this.syncTabs();
    this.open(this.allow);
    void this.syncAllow();
    const caps = await api.capabilities().catch((): Record<string, unknown> => ({}));
    if (typeof caps.port === 'number' || typeof caps.port === 'string') this.port = String(caps.port);
    this.dataDir = onAndroid() ? '' : str(caps.dataDir);
    this.syncPort();
    const said = await api.get<{ token?: unknown }>('/api/agents/token').catch((): { token?: unknown } => ({}));
    this.token = str(said.token);
    this.syncPort();
  }

  private async syncAllow(): Promise<void> {
    await loadSettings(true);
    setChecked(this.allow, await agentsAllowed().catch(() => false));
    setHidden(this.seal, !sealBroken());
    this.syncBadge();
  }

  private syncBadge(): void {
    const on = this.allow.checked;
    setText(this.badge, on ? t('Allowed') : t('Off'));
    setClass(this.badge, 'is-on', on);
    setClass(this.badge, 'is-off', !on);
  }

  private syncPort(): void {
    const url = `http://127.0.0.1:${this.port}/mcp`;
    setText(this.url, url);
    setText(this.engine, `FormChem ${VERSION} ${t('on port')} ${this.port}${this.dataDir ? ` · ${this.dataDir}` : ''}`);
    this.engine.title = this.dataDir;
    SETUP.forEach((s, i) => setText(q(this.blocks[i], '.fc-dlg-code-text'), s.text(url, this.token || TOKEN_HOLDER)));
  }

  private syncTabs(): void {
    segSet(this.tabs, this.tab);
    for (const b of this.blocks) setHidden(b, b.dataset.tab !== this.tab);
  }
}

let agentsDlg: AgentsDialog | null = null;

export function agentsDialog(): void {
  agentsDlg ??= new AgentsDialog();
  void agentsDlg.show();
}
