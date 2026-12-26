import { commands as registry, type CatalogueEntry, type CommandDef as AppCommand, type CommandParam, type CommandRegistry } from '../commands/registry';
import type { DocumentClient } from '../engine/client-api';
import type { Op } from '../engine/ops';
import { saveBlobToDevice } from '../app/save-file';
import { get, post } from '../io/api';
import { t } from '../i18n';
import { onAndroid } from '../ui/android';
import { el, inTauri, overlayRoot, patchList, q, setClass, setDisabled, setHidden, setStyleVar, setText, setTitle } from '../ui/dom';
import { icon } from '../ui/icons';
import { SETTINGS_EVENT } from '../ui/themes';
import { toast } from '../ui/toast';
import { VERSION } from '../version';
import { ERR, ExtensionHost, HostError, PERMISSION_WORDS, type CommandDef, type ExtensionRecord, type Frame, type PanelDef, type Permission, type Theme } from './host-bridge';

export interface ToolResult { content: Array<{ type: 'text'; text: string }>; structuredContent?: Record<string, unknown>; isError?: boolean }
export type ExtEventName = 'document.changed' | 'selection.changed' | 'document.opened';
export const AGENT_TOOLS = ['extensions_list', 'extension_command'] as const;

export interface ExtensionsWiring {
  host: HTMLElement;
  commands?: CommandRegistry;
  changed?: () => void;
  step?: (label: string, run: () => Promise<unknown>) => Promise<unknown>;
  document?: () => DocumentClient | null;
}

const OP_COMMANDS = new Set(['set', 'ins', 'del', 'move']);

interface Listing { stamp: number[]; manage: string; root: string; extensions: Array<Omit<ExtensionRecord, 'path'> & { path: string | null; kind?: string }> }
interface OpenPanel { key: string; ext: ExtensionRecord; panel: PanelDef; frame: Frame; view: HTMLElement | null; title: string; dialog: Modal | null }

const PRODUCT = 'formchem';
const POLL_MS = 2000;
const EVENT_MS = 120;
const FILES_CAP = 200 * 1024 * 1024;
const BASE_IDS = ['ext-panel', 'ext-reload', 'ext-manage'];
const BLOCKED = /^(ext:|ext-)/;
const SOURCE: Record<string, string> = { catalogue: 'Catalogue', sideload: 'File', development: 'Development' };
const CHIP: Record<string, string> = { document: 'Document', 'files-read': 'Open files', 'files-write': 'Save files', network: 'Internet', models: 'Local models', 'native-code': 'Native code' };
const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const refused = (m: string): HostError => new HostError(ERR.REFUSED, m);
const ok = (text: string, data?: Record<string, unknown>): ToolResult => ({ content: [{ type: 'text', text }], ...(data ? { structuredContent: data } : {}) });
const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });
const safeName = (name: string): string => name.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120);

class Modal {
  readonly scrim: HTMLElement;
  readonly body: HTMLElement;
  private readonly box: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly foot: HTMLElement;
  private last: HTMLElement | null = null;
  onClose: (() => void) | null = null;

  constructor(title: string, width: number) {
    this.scrim = el(`<div class="fc-ext-scrim" hidden><div class="fc-ext-modal" role="dialog" aria-modal="true"><div class="fc-ext-modal-head"><h2 class="fc-ext-modal-title"></h2><button class="fc-icon-btn is-sm" type="button" data-modal-close>${icon('close', 14)}</button></div><div class="fc-ext-modal-body"></div><div class="fc-ext-modal-foot"></div></div></div>`);
    this.box = q(this.scrim, '.fc-ext-modal');
    this.heading = q(this.scrim, '.fc-ext-modal-title');
    this.body = q(this.scrim, '.fc-ext-modal-body');
    this.foot = q(this.scrim, '.fc-ext-modal-foot');
    const x = q<HTMLButtonElement>(this.scrim, '[data-modal-close]');
    x.setAttribute('aria-label', t('Close'));
    x.title = t('Close');
    x.addEventListener('click', () => this.close());
    setStyleVar(this.box, '--fc-ext-modal-w', `${width}px`);
    this.setTitle(title);
    this.scrim.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); } });
    overlayRoot().appendChild(this.scrim);
  }

  get isOpen(): boolean { return !this.scrim.hidden; }

  setTitle(title: string): void {
    setText(this.heading, title);
    if (this.box.getAttribute('aria-label') !== title) this.box.setAttribute('aria-label', title);
  }

  button(label: string, kind: 'primary' | 'ghost', run: () => void): HTMLButtonElement {
    const b = el<HTMLButtonElement>(`<button class="fc-btn fc-btn-sm fc-btn-${kind}" type="button"></button>`);
    b.textContent = label;
    b.addEventListener('click', run);
    this.foot.append(b);
    return b;
  }

  open(focus?: HTMLElement): void {
    if (!this.isOpen) {
      this.last = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setHidden(this.scrim, false);
    }
    (focus ?? this.box.querySelector<HTMLElement>('input, button'))?.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    setHidden(this.scrim, true);
    this.last?.focus();
    this.last = null;
    this.onClose?.();
  }

  destroy(): void {
    this.onClose = null;
    setHidden(this.scrim, true);
    this.scrim.remove();
  }
}

class Consent extends Modal {
  private readonly lead = el('<p class="fc-ext-note"></p>');
  private readonly list = el('<ul class="fc-ext-consent"></ul>');
  private readonly allow: HTMLButtonElement;
  private resolve: ((v: boolean) => void) | null = null;

  constructor() {
    super(t('Allow this extension?'), 460);
    const asks = el('<p class="fc-ext-lead"></p>');
    asks.textContent = t('It asks to:');
    const after = el('<p class="fc-ext-note"></p>');
    after.textContent = t('It runs in a sandbox and talks to FormChem only through these permissions. You are asked again when a new version asks for more.');
    this.body.append(this.lead, asks, this.list, after);
    this.button(t('Not Now'), 'ghost', () => this.finish(false));
    this.allow = this.button(t('Allow'), 'primary', () => this.finish(true));
    this.onClose = () => this.finish(false);
  }

  ask(ext: ExtensionRecord): Promise<boolean> {
    this.setTitle(t(`Allow ${ext.name}?`));
    setText(this.lead, t(`${ext.name} ${ext.version} (${t(SOURCE[ext.source] ?? ext.source)}) is an extension for FormChem.`));
    this.list.textContent = '';
    for (const p of ext.permissions) {
      const li = el(`<li><span class="fc-ext-consent-pic" aria-hidden="true">${icon('check', 14)}</span><span></span></li>`);
      setText(li.lastElementChild, t(PERMISSION_WORDS[p] ?? p));
      this.list.append(li);
    }
    this.open(this.allow);
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: boolean): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

class NamePrompt extends Modal {
  private readonly input = el<HTMLInputElement>('<input class="fc-ext-input" type="text" spellcheck="false">');
  private resolve: ((v: string | null) => void) | null = null;

  constructor() {
    super(t('Save to your Downloads folder'), 420);
    this.input.setAttribute('aria-label', t('File name'));
    this.body.append(this.input);
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.button(t('Save'), 'primary', () => this.finish(this.input.value));
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.finish(this.input.value); } });
    this.onClose = () => this.finish(null);
  }

  ask(value: string): Promise<string | null> {
    this.input.value = value;
    this.open(this.input);
    this.input.select();
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: string | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

function base64Of(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => { const s = String(fr.result); resolve(s.slice(s.indexOf(',') + 1)); };
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}

function bytesOf(data: string): Uint8Array<ArrayBuffer> {
  const bin = atob(data);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function engine<T>(path: string, body: unknown): Promise<T> {
  try {
    return await post<T>(path, body);
  } catch (e) {
    throw refused(errText(e));
  }
}

function typeOk(p: CommandParam, v: unknown): boolean {
  switch (p.type) {
    case 'string': return typeof v === 'string';
    case 'number': return typeof v === 'number' && Number.isFinite(v);
    case 'integer': return Number.isInteger(v);
    case 'boolean': return typeof v === 'boolean';
    case 'array': return Array.isArray(v);
    case 'object': return !!v && typeof v === 'object' && !Array.isArray(v);
  }
  return false;
}

function argsProblem(params: Record<string, CommandParam> | undefined, args: Record<string, unknown>): string {
  const spec = params ?? {};
  for (const k of Object.keys(args)) if (!(k in spec)) return `it takes no ${k}`;
  for (const [k, p] of Object.entries(spec)) {
    const v = args[k];
    if (v === undefined || v === null) { if (p.required) return `${k} is required`; continue; }
    if (!typeOk(p, v)) return `${k} must be ${p.type === 'integer' ? 'a whole number' : `a ${p.type}`}`;
    if (p.enum && !p.enum.includes(v as string | number)) return `${k} must be one of ${p.enum.join(', ')}`;
    if (typeof v === 'number' && ((p.min !== undefined && v < p.min) || (p.max !== undefined && v > p.max))) return `${k} must be between ${p.min ?? '-'} and ${p.max ?? '-'}`;
  }
  return '';
}

export class FormchemExtensions {
  private readonly host: ExtensionHost;
  private readonly cmds: CommandRegistry;
  private readonly pane: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly hiddenBox: HTMLElement;
  private records: ExtensionRecord[] = [];
  private manageUrl = `formai://extensions?product=${PRODUCT}`;
  private sig = '';
  private cmdSig = '';
  private stampSig = '';
  private readonly registered = new Set<string>();
  private readonly open = new Map<string, OpenPanel>();
  private readonly asking = new Map<string, Promise<boolean>>();
  private readonly opening = new Map<string, Promise<OpenPanel | null>>();
  private consentDlg: Consent | null = null;
  private nameDlg: NamePrompt | null = null;
  private tab = 'list';
  private loaded = false;
  private busy = false;
  private readonly timers = new Map<ExtEventName, number>();

  constructor(private readonly w: ExtensionsWiring) {
    this.cmds = w.commands ?? registry;
    this.pane = this.build();
    this.tabs = q(this.pane, '.fc-ext-tabs');
    this.bodyEl = q(this.pane, '.fc-ext-body');
    this.rows = q(this.pane, '.fc-ext-rows');
    this.empty = q(this.pane, '.fc-ext-empty');
    this.hiddenBox = el('<div class="fc-ext-hidden" aria-hidden="true"></div>');
    document.body.appendChild(this.hiddenBox);
    w.host.appendChild(this.pane);
    this.host = new ExtensionHost({
      product: PRODUCT, app: PRODUCT, appVersion: VERSION,
      theme: () => this.theme(),
      notify: (ext, message, level) => toast(`${ext.name}: ${message}`, level === 'error' || level === 'warning' ? 'error' : 'info'),
      setTitle: (ext, frame, title) => this.retitle(frame, title ? `${ext.name}: ${title}` : ''),
      readDocument: (_ext, p) => this.read(p.what),
      applyDocument: (_ext, label, ops) => this.applyDocument(label, ops),
      commands: () => this.catalogue(),
      run: (ext, command, args) => this.runOne(ext.name, command, args),
      openFiles: (_ext, accept, multiple) => this.openFiles(accept, multiple),
      saveFile: (_ext, name, type, data) => this.saveFile(name, type, data),
      fetch: (_ext, req) => engine('/api/extensions/fetch', req),
      consent: (ext) => (this.consentDlg ??= new Consent()).ask(ext),
    });
    this.renderTabs();
    this.pane.addEventListener('click', (e) => this.onClick(e));
    this.tabs.addEventListener('keydown', (e) => this.onTabKey(e));
    document.addEventListener(SETTINGS_EVENT, () => this.host.setTheme(this.theme()));
    void this.refresh(false);
    window.setInterval(() => { if (document.hasFocus() && !document.hidden) void this.poll(); }, POLL_MS);
  }

  baseCommands(): AppCommand[] {
    return [
      { id: 'ext-panel', label: () => t('Extensions Panel'), icon: 'addins', group: 'Extensions', checked: () => this.panelOpen(), mutates: false, description: t('Shows the Form extensions FormChem found, with their permissions and state.'), when: t('Use when you want to see, allow or open the Form extensions installed for FormChem.'), run: () => this.togglePanel() },
      { id: 'ext-reload', label: () => t('Reload Extensions'), icon: 'refresh', group: 'Extensions', mutates: false, description: t('Reads the installed and development extensions again.'), when: t('Use when an extension was installed, changed or run from a folder and FormChem should pick it up now.'), run: () => this.reload() },
      { id: 'ext-manage', label: () => t('Manage in FormPortal'), icon: 'addins', group: 'Extensions', mutates: false, description: t('Opens FormPortal on the extensions for FormChem.'), when: t('Use when you want to install, update or remove Form extensions.'), run: () => this.manage() },
    ];
  }

  menuItems(): string[] {
    const ids = this.records.flatMap((x) => x.state === 'ready' ? x.commands.map((c) => this.cmdId(x, c)) : []).filter((id) => this.registered.has(id));
    return [...ids, ...(ids.length ? ['-'] : []), ...BASE_IDS];
  }

  panelOpen(): boolean { return !this.pane.hidden && this.tab === 'list'; }

  togglePanel(): void {
    if (this.panelOpen()) this.hidePane();
    else this.showTab('list');
  }

  async reload(): Promise<void> {
    await this.refresh(true);
    toast(t('Extensions reloaded.'));
  }

  async manage(): Promise<void> {
    const hint = t(`Open FormPortal and choose Extensions (${this.manageUrl}).`);
    try {
      const r = await post<{ opened: boolean }>('/api/extensions/manage', {});
      if (!r.opened) toast(hint);
    } catch {
      toast(hint);
    }
  }

  emit(name: ExtEventName, data: unknown): void {
    if (name === 'document.opened') { this.host.broadcast(name, data); return; }
    window.clearTimeout(this.timers.get(name));
    this.timers.set(name, window.setTimeout(() => this.host.broadcast(name, data), EVENT_MS));
  }

  async agent(name: string, args: Record<string, unknown>): Promise<ToolResult> {
    if (!this.loaded) await this.refresh(false);
    if (name === 'extensions_list') {
      const rows = this.records.map((x) => ({ id: x.id, name: x.name, version: x.version, source: x.source, state: this.state(x), reason: x.reason ?? '', permissions: x.permissions, panels: x.panels, commands: x.commands }));
      return ok(`${rows.length} extensions.`, { extensions: rows });
    }
    if (name !== 'extension_command') return fail(`FormChem has no tool ${name}.`);
    const ext = this.records.find((x) => x.id === String(args.id ?? ''));
    if (!ext) return fail(`FormChem has no extension ${String(args.id ?? '')}. extensions_list shows them.`);
    if (ext.state !== 'ready') return fail(`${ext.name} is refused: ${ext.reason}.`);
    const cmd = ext.commands.find((c) => c.id === String(args.command ?? ''));
    if (!cmd) return fail(`${ext.name} has no command ${String(args.command ?? '')}. It has ${ext.commands.map((c) => c.id).join(', ') || 'none'}.`);
    try {
      const result = await this.runContributed(ext, cmd, args.args && typeof args.args === 'object' ? args.args : {});
      return ok(`${ext.name}: ${cmd.title} ran in the window.${typeof result === 'string' && result ? ` ${result}` : ''}`, { result: result ?? null });
    } catch (e) {
      return fail(`${ext.name}: ${cmd.title} did not finish: ${errText(e)}`);
    }
  }

  private build(): HTMLElement {
    const pane = el(`<aside class="fc-ext-pane" hidden><div class="fc-ext-head"><div class="fc-ext-tabs" role="tablist"></div><button class="fc-icon-btn is-sm" type="button" data-ext-close>${icon('close', 14)}</button></div><div class="fc-ext-body"><section class="fc-ext-view fc-ext-list is-on" data-view="list" role="tabpanel"><div class="fc-ext-rows" role="list"></div><div class="fc-ext-empty" hidden><p></p><button class="fc-btn fc-btn-sm fc-btn-primary" type="button" data-ext-manage></button></div><div class="fc-ext-foot"><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-ext-reload></button><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-ext-manage></button></div></section></div></aside>`);
    pane.setAttribute('aria-label', t('Extensions'));
    q(pane, '.fc-ext-tabs').setAttribute('aria-label', t('Extensions'));
    const x = q(pane, '[data-ext-close]');
    x.setAttribute('aria-label', t('Close the extensions panel'));
    x.title = t('Close the extensions panel');
    q(pane, '.fc-ext-empty p').textContent = t('No extensions yet. Find them in FormPortal or make one with form.ext.');
    for (const b of Array.from(pane.querySelectorAll('[data-ext-manage]'))) b.textContent = t('Manage in FormPortal');
    q(pane, '[data-ext-reload]').textContent = t('Reload Extensions');
    q(pane, '.fc-ext-rows').setAttribute('aria-label', t('Installed extensions'));
    return pane;
  }

  private theme(): Theme {
    const cs = getComputedStyle(document.documentElement);
    const v = (n: string, d: string): string => cs.getPropertyValue(n).trim() || d;
    return {
      mode: document.body.classList.contains('theme-light') ? 'light' : 'dark',
      tokens: { '--bg': v('--bg-primary', '#111111'), '--panel': v('--bg-node', '#191919'), '--field': v('--bg-tertiary', '#222127'), '--text': v('--text-primary', '#f7f7f7'), '--muted': v('--text-secondary', '#a4a4a4'), '--accent': v('--accent-color', '#f97316'), '--border': v('--border-color', '#2a2a2a'), '--radius': v('--radius', '6px') },
    };
  }

  private state(x: ExtensionRecord): 'ready' | 'needs-permission' | 'refused' {
    return x.state === 'refused' ? 'refused' : this.host.isGranted(x) ? 'ready' : 'needs-permission';
  }

  private cmdId(x: ExtensionRecord, c: CommandDef): string { return `ext:${x.id}:${c.id}`; }

  private async poll(): Promise<void> {
    if (this.busy) return;
    try {
      const r = await get<{ stamp: number[] }>('/api/extensions/stamp');
      const sig = JSON.stringify(r.stamp);
      if (sig !== this.stampSig) await this.refresh(false);
    } catch {
      return;
    }
  }

  private async refresh(force: boolean): Promise<void> {
    if (this.busy && !force) return;
    this.busy = true;
    try {
      const data = await get<Listing>(`/api/extensions${force ? '?reload=true' : ''}`);
      this.manageUrl = data.manage || this.manageUrl;
      this.stampSig = JSON.stringify(data.stamp);
      const sig = JSON.stringify(data.extensions);
      if (sig !== this.sig || force) this.adopt(data, force);
      this.sig = sig;
    } catch {
      return;
    } finally {
      this.busy = false;
      this.loaded = true;
    }
  }

  private adopt(data: Listing, force: boolean): void {
    const next: ExtensionRecord[] = data.extensions.map((x) => ({ ...x, permissions: x.permissions as Permission[], path: x.path ?? undefined }));
    const before = new Map(this.records.map((x) => [x.id, x]));
    this.records = next;
    for (const p of [...this.open.values()]) {
      const now = next.find((x) => x.id === p.ext.id);
      const same = now && now.state === 'ready' && now.version === p.ext.version && now.base === p.ext.base && now.entryUi === p.ext.entryUi && now.panels.some((x) => x.id === p.panel.id);
      if (!same) this.closePanel(p.key);
      else if (force && now.source === 'development') { this.closePanel(p.key); void this.openPanel(now, now.panels.find((x) => x.id === p.panel.id) as PanelDef, true); }
      else p.ext = now;
    }
    for (const [id, old] of before) if (!next.some((x) => x.id === id && x.version === old.version)) this.host.disposeExtension(id);
    this.syncCommands();
    this.renderRows();
    this.renderTabs();
    this.w.changed?.();
  }

  private syncCommands(): void {
    const ready = this.records.filter((x) => x.state === 'ready');
    const sig = JSON.stringify(ready.map((x) => [x.id, x.name, x.commands]));
    if (sig === this.cmdSig) return;
    this.cmdSig = sig;
    for (const id of this.registered) this.cmds.unregister(id);
    this.registered.clear();
    for (const x of ready) {
      for (const c of x.commands) {
        const id = this.cmdId(x, c);
        if (this.cmds.has(id)) continue;
        this.cmds.register({ id, label: `${x.name}: ${c.title}`, icon: 'addins', group: 'Extensions', mutates: true, description: t(`${c.title}, from the ${x.name} extension.`), when: t(`Use when you want the ${x.name} extension to run ${c.title}.`), run: () => this.runFromMenu(x.id, c.id) });
        this.registered.add(id);
      }
    }
  }

  private async runFromMenu(id: string, commandId: string): Promise<void> {
    const ext = this.records.find((x) => x.id === id);
    const cmd = ext?.commands.find((c) => c.id === commandId);
    if (!ext || !cmd) return;
    try {
      const result = await this.runContributed(ext, cmd, {});
      if (typeof result === 'string' && result) toast(`${ext.name}: ${result}`);
    } catch (e) {
      const code = (e as { code?: number }).code;
      if (code !== ERR.CANCELLED) toast(`${ext.name}: ${errText(e)}`, 'error');
    }
  }

  private consent(ext: ExtensionRecord): Promise<boolean> {
    const key = `${ext.id}@${ext.version}`;
    let pending = this.asking.get(key);
    if (!pending) {
      pending = this.host.ensureConsent(ext).finally(() => { this.asking.delete(key); this.renderRows(); });
      this.asking.set(key, pending);
    }
    return pending;
  }

  private async runContributed(ext: ExtensionRecord, cmd: CommandDef, args: unknown): Promise<unknown> {
    if (cmd.panel) {
      const panel = ext.panels.find((p) => p.id === cmd.panel);
      if (!panel) throw refused(`${ext.name} names a panel it does not contribute`);
      const p = await this.openPanel(ext, panel, false);
      if (!p) throw new HostError(ERR.PERMISSION, `${ext.name} was not allowed to run`);
      return p.frame.activate({ reason: 'command', panel: panel.id, command: cmd.id, args });
    }
    if (!(await this.consent(ext))) throw new HostError(ERR.PERMISSION, `${ext.name} was not allowed to run`);
    return this.host.runCommand(ext, cmd.id, args, this.hiddenBox);
  }

  private openPanel(ext: ExtensionRecord, panel: PanelDef, activate: boolean): Promise<OpenPanel | null> {
    const key = `${ext.id}/${panel.id}`;
    const existing = this.open.get(key);
    if (existing) {
      if (existing.dialog) existing.dialog.open();
      else this.showTab(key);
      return Promise.resolve(existing);
    }
    let pending = this.opening.get(key);
    if (!pending) {
      pending = this.mountPanel(ext, panel, key, activate).finally(() => this.opening.delete(key));
      this.opening.set(key, pending);
    }
    return pending;
  }

  private async mountPanel(ext: ExtensionRecord, panel: PanelDef, key: string, activate: boolean): Promise<OpenPanel | null> {
    if (!(await this.consent(ext))) return null;
    const title = `${ext.name}: ${panel.title}`;
    let view: HTMLElement | null = null;
    let dialog: Modal | null = null;
    let container: HTMLElement;
    if (panel.location === 'dialog') {
      dialog = new Modal(title, 560);
      dialog.button(t('Close'), 'ghost', () => dialog?.close());
      container = el('<div class="fc-ext-dlg"></div>');
      dialog.body.append(container);
    } else {
      view = el('<section class="fc-ext-view" role="tabpanel"></section>');
      view.dataset.view = key;
      view.setAttribute('aria-label', title);
      this.bodyEl.appendChild(view);
      container = view;
    }
    const box = container;
    const frame = await this.host.open(ext, box, { onResize: (h) => { if (dialog) setStyleVar(box, '--fc-ext-h', `${Math.max(160, Math.min(h, 640))}px`); } });
    if (!frame) { view?.remove(); dialog?.destroy(); return null; }
    const entry: OpenPanel = { key, ext, panel, frame, view, title, dialog };
    this.open.set(key, entry);
    if (dialog) {
      dialog.onClose = () => this.closePanel(key);
      dialog.open();
    } else {
      this.showTab(key);
    }
    if (activate) frame.activate({ reason: 'panel', panel: panel.id }).catch((e) => toast(`${ext.name}: ${errText(e)}`, 'error'));
    return entry;
  }

  private closePanel(key: string): void {
    const p = this.open.get(key);
    if (!p) return;
    this.open.delete(key);
    p.frame.dispose();
    p.view?.remove();
    p.dialog?.destroy();
    if (this.tab === key) this.tab = 'list';
    this.renderTabs();
  }

  private retitle(frame: HTMLIFrameElement, title: string): void {
    for (const p of this.open.values()) {
      if (p.frame.frame !== frame) continue;
      p.title = title || `${p.ext.name}: ${p.panel.title}`;
      p.dialog?.setTitle(p.title);
    }
    this.renderTabs();
  }

  private showTab(key: string): void {
    if (key !== 'list' && !this.open.has(key)) key = 'list';
    this.tab = key;
    if (this.pane.hidden) {
      setHidden(this.pane, false);
      this.w.host.classList.add('has-ext-pane');
    }
    this.renderTabs();
    this.w.changed?.();
  }

  private hidePane(): void {
    if (this.pane.hidden) return;
    setHidden(this.pane, true);
    this.w.host.classList.remove('has-ext-pane');
    this.w.changed?.();
  }

  private renderTabs(): void {
    const items = [{ key: 'list', title: t('Extensions'), closable: false }, ...[...this.open.values()].filter((p) => !p.dialog).map((p) => ({ key: p.key, title: p.title, closable: true }))];
    patchList(this.tabs, items, {
      key: (x) => x.key,
      create: (x) => {
        const node = el('<div class="fc-ext-tab"><button class="fc-ext-tab-t" type="button" role="tab"></button></div>');
        if (x.closable) {
          const b = el(`<button class="fc-ext-tab-x" type="button" data-ext-tabclose>${icon('close', 10)}</button>`);
          b.setAttribute('aria-label', t('Close panel'));
          b.title = t('Close panel');
          node.append(b);
        }
        this.fillTab(node, x);
        return node;
      },
      update: (node, x) => this.fillTab(node, x),
    });
    for (const v of Array.from(this.bodyEl.children) as HTMLElement[]) setClass(v, 'is-on', v.dataset.view === this.tab);
  }

  private fillTab(node: HTMLElement, x: { key: string; title: string }): void {
    const b = q<HTMLButtonElement>(node, '.fc-ext-tab-t');
    setText(b, x.title);
    setTitle(b, x.title);
    b.dataset.tab = x.key;
    const on = x.key === this.tab;
    setClass(node, 'is-on', on);
    if (b.getAttribute('aria-selected') !== String(on)) b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  }

  private onTabKey(e: KeyboardEvent): void {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const keys = Array.from(this.tabs.querySelectorAll<HTMLElement>('.fc-ext-tab-t')).map((b) => b.dataset.tab as string);
    const i = keys.indexOf(this.tab);
    const next = keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length];
    e.preventDefault();
    this.showTab(next);
    this.tabs.querySelector<HTMLElement>(`[data-tab="${CSS.escape(next)}"]`)?.focus();
  }

  private renderRows(): void {
    patchList(this.rows, this.records, {
      key: (x) => x.id,
      create: (x) => {
        const node = el('<div class="fc-ext-row" role="listitem"><div class="fc-ext-r1"><span class="fc-ext-name"></span><span class="fc-ext-ver"></span><span class="fc-ext-src"></span><span class="fc-ext-state"></span></div><p class="fc-ext-desc"></p><ul class="fc-ext-perms"></ul><p class="fc-ext-reason"></p><code class="fc-ext-path"></code><div class="fc-ext-acts"></div></div>');
        q(node, '.fc-ext-perms').setAttribute('aria-label', t('Permissions'));
        this.fillRow(node, x);
        return node;
      },
      update: (node, x) => this.fillRow(node, x),
    });
    setHidden(this.empty, this.records.length > 0);
  }

  private fillRow(node: HTMLElement, x: ExtensionRecord): void {
    const state = this.state(x);
    setText(q(node, '.fc-ext-name'), x.name);
    setText(q(node, '.fc-ext-ver'), x.version);
    setText(q(node, '.fc-ext-src'), t(SOURCE[x.source] ?? x.source));
    const st = q(node, '.fc-ext-state');
    setText(st, state === 'ready' ? t('Ready') : state === 'refused' ? t('Refused') : t('Needs Permission'));
    if (st.dataset.state !== state) st.dataset.state = state;
    const desc = q(node, '.fc-ext-desc');
    setText(desc, x.description ?? '');
    setHidden(desc, !x.description);
    const perms = q(node, '.fc-ext-perms');
    const pk = x.permissions.join(',');
    if (perms.dataset.key !== pk) {
      perms.dataset.key = pk;
      perms.textContent = '';
      for (const p of x.permissions) { const li = el('<li></li>'); li.textContent = t(CHIP[p] ?? p); li.title = t(PERMISSION_WORDS[p] ?? p); perms.append(li); }
    }
    setHidden(perms, x.permissions.length === 0);
    const reason = q(node, '.fc-ext-reason');
    setText(reason, state === 'refused' ? t(`Refused: ${x.reason ?? ''}`) : '');
    setHidden(reason, state !== 'refused');
    const path = q(node, '.fc-ext-path');
    const dev = x.source === 'development' ? x.path ?? '' : '';
    setText(path, dev);
    setTitle(path, dev);
    setHidden(path, !dev);
    const acts = q(node, '.fc-ext-acts');
    const want = [...(state === 'needs-permission' ? [{ key: 'allow', label: t('Allow...'), primary: true }] : []), ...x.panels.map((p) => ({ key: `open:${p.id}`, label: x.panels.length > 1 ? t(`Open ${p.title}`) : t('Open'), primary: false }))];
    patchList(acts, want, {
      key: (a) => a.key,
      create: (a) => { const b = el<HTMLButtonElement>('<button class="fc-btn fc-btn-sm" type="button"></button>'); b.dataset.act = a.key; return this.fillAct(b, a, x); },
      update: (b, a) => { this.fillAct(b as HTMLButtonElement, a, x); },
    });
    setHidden(acts, want.length === 0);
    if (node.dataset.id !== x.id) node.dataset.id = x.id;
  }

  private fillAct(b: HTMLButtonElement, a: { key: string; label: string; primary: boolean }, x: ExtensionRecord): HTMLButtonElement {
    setText(b, a.label);
    setClass(b, 'fc-btn-primary', a.primary);
    setDisabled(b, x.state !== 'ready');
    const label = `${a.label.replace(/\.\.\.$/, '')} ${x.name}`;
    if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
    return b;
  }

  private onClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    if (target.closest('[data-ext-close]')) { this.hidePane(); return; }
    if (target.closest('[data-ext-reload]')) { void this.reload(); return; }
    if (target.closest('[data-ext-manage]')) { void this.manage(); return; }
    const x = target.closest<HTMLElement>('[data-ext-tabclose]');
    if (x) { const key = x.parentElement?.querySelector<HTMLElement>('[data-tab]')?.dataset.tab; if (key) this.closePanel(key); return; }
    const tab = target.closest<HTMLElement>('.fc-ext-tab-t');
    if (tab?.dataset.tab) { this.showTab(tab.dataset.tab); return; }
    const act = target.closest<HTMLButtonElement>('[data-act]');
    const id = act?.closest<HTMLElement>('.fc-ext-row')?.dataset.id;
    const ext = id ? this.records.find((r) => r.id === id) : undefined;
    if (!act || !ext || act.disabled) return;
    if (act.dataset.act === 'allow') void this.consent(ext);
    else if (act.dataset.act?.startsWith('open:')) {
      const panel = ext.panels.find((p) => p.id === act.dataset.act?.slice(5));
      if (panel && ext.state === 'ready') void this.openPanel(ext, panel, true);
    }
  }

  private read(what: unknown): unknown {
    const w = what === undefined || what === null || what === '' ? 'all' : String(what);
    const client = this.w.document?.() ?? null;
    if (!client) return { product: PRODUCT, page: null, writable: false, mode: 'view', what: w };
    const doc = client.doc;
    const page = doc.pages[0] ?? null;
    const head = { product: PRODUCT, id: doc.id, title: doc.title, rev: client.rev, dirty: client.dirty, path: client.path, page: page?.id ?? null, writable: true, mode: 'edit', what: w, format: doc.format, format_version: doc.format_version };
    const derived = client.derived && client.derived.rev === client.rev ? client.derived : null;
    switch (w) {
      case 'all': return { ...head, document: doc, ...(derived ? { derived } : {}) };
      case 'json': return { ...head, json: JSON.stringify(doc) };
      case 'page': {
        const ids = new Set<string>();
        const walk = (list: readonly string[]): void => {
          for (const id of list) {
            if (ids.has(id)) continue;
            ids.add(id);
            const o = doc.objects[id];
            if (o?.kind === 'group') walk(o.children);
          }
        };
        walk(page?.order ?? []);
        const objects = Object.fromEntries([...ids].filter((id) => doc.objects[id]).map((id) => [id, doc.objects[id]]));
        const fragments = derived ? Object.fromEntries(Object.entries(derived.fragments).filter(([id]) => ids.has(id))) : null;
        return { ...head, pages: page ? [page] : [], objects, ...(fragments ? { derived: { ...derived, fragments } } : {}) };
      }
      case 'selection': return { ...head, selection: { objects: [], atoms: [], bonds: [] } };
      default: throw new HostError(ERR.INVALID, `what must be all, page, selection or json, not ${w}`);
    }
  }

  private async applyDocument(label: string, list: { command: string; args?: unknown }[]): Promise<{ applied: number; results: unknown[] }> {
    const client = this.w.document?.() ?? null;
    if (!client) throw refused('the document is not writable: no drawing is open in FormChem');
    const ops: Op[] = list.map((item, i) => {
      const args = item.args && typeof item.args === 'object' && !Array.isArray(item.args) ? item.args as Record<string, unknown> : null;
      if (item.command === 'op' && args && OP_COMMANDS.has(String(args.op))) return args as unknown as Op;
      if (OP_COMMANDS.has(item.command) && args) return { ...args, op: item.command } as unknown as Op;
      throw new HostError(ERR.INVALID, `op ${i + 1}: command must be set, ins, del, move or op with the op's fields in args`);
    });
    if (!ops.length) return { applied: 0, results: [] };
    let errors: string[] = [];
    const off = client.on((e) => { if (e.type === 'rejected') errors = e.errors; });
    const tx = client.commit((label || 'Extension').slice(0, 80), ops);
    off();
    if (!tx) throw refused(`the drawing refused the change:${errors[0] ?? 'it does not apply'}`);
    return { applied: ops.length, results: [{ tx: tx.id, ops: tx.ops.length }] };
  }

  private catalogue(): unknown[] {
    return this.cmds.catalogue()
      .filter((c: CatalogueEntry) => !BLOCKED.test(c.id) && !c.risky)
      .map((c) => ({ id: c.id, title: c.label, group: c.group, mutates: c.mutates, ...(c.description ? { description: c.description } : {}), ...(c.params ? { args: c.params } : {}) }));
  }

  private async runOne(label: string, id: string, raw: unknown): Promise<unknown> {
    const args = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    const cmd = BLOCKED.test(id) ? undefined : this.cmds.get(id);
    if (!cmd) throw refused(`FormChem has no command ${id} for extensions. app.commands lists them.`);
    const name = this.cmds.label(cmd).replace(/(\.\.\.|…)$/, '');
    if (cmd.risky) throw refused(`${name} cannot be undone, so extensions may not run it.`);
    if (!this.cmds.enabled(cmd)) throw refused(`${name} is not available right now.`);
    const problem = argsProblem(cmd.params, args);
    if (problem) throw new HostError(ERR.INVALID, `${name}: ${problem}`);
    const call = async (): Promise<unknown> => {
      const r = await this.cmds.call(id, cmd.params ? args : undefined);
      if (!r.ran) throw refused(`${name} did not run.`);
      return typeof r.result === 'string' && r.result ? r.result : 'done';
    };
    const step = label.slice(0, 80) || 'Extension';
    return this.w.step && cmd.mutates ? this.w.step(step, call) : call();
  }

  private openFiles(accept: string[], multiple: boolean): Promise<{ name: string; type: string; size: number; data: string }[]> {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = multiple;
      input.accept = accept.filter((a) => /^(\.[a-z0-9]{1,10}|[a-z]+\/[a-z0-9.+*-]+)$/i.test(a)).join(',');
      input.hidden = true;
      const done = (): void => input.remove();
      input.addEventListener('cancel', () => { done(); reject(new HostError(ERR.CANCELLED, 'no file was chosen')); });
      input.addEventListener('change', () => {
        const files = Array.from(input.files ?? []);
        done();
        if (!files.length) { reject(new HostError(ERR.CANCELLED, 'no file was chosen')); return; }
        if (files.reduce((n, f) => n + f.size, 0) > FILES_CAP) { reject(refused('The files are larger than 200 MB together.')); return; }
        void Promise.all(files.map(async (f) => ({ name: f.name, type: f.type || 'application/octet-stream', size: f.size, data: await base64Of(f) }))).then(resolve, reject);
      });
      document.body.appendChild(input);
      input.click();
    });
  }

  private async saveFile(name: string, type: string, data: string): Promise<{ saved: boolean; name: string }> {
    const safe = safeName(name) || 'file';
    if (inTauri()) {
      const { invoke } = await import('@tauri-apps/api/core');
      const path = await invoke<string | null>('plugin:dialog|save', { options: { defaultPath: safe } });
      if (!path) throw new HostError(ERR.CANCELLED, 'no place was chosen');
      return engine('/api/extensions/save', { path, data });
    }
    const blob = new Blob([bytesOf(data)], { type });
    if (onAndroid()) {
      const label = await saveBlobToDevice(blob, safe);
      if (!label) throw new HostError(ERR.CANCELLED, 'no place was chosen');
      return { saved: true, name: label };
    }
    const picker = (window as unknown as { showSaveFilePicker?: (o: { suggestedName: string }) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
    if (picker) {
      try {
        const handle = await picker({ suggestedName: safe });
        const out = await handle.createWritable();
        await out.write(blob);
        await out.close();
        return { saved: true, name: handle.name };
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') throw new HostError(ERR.CANCELLED, 'no place was chosen');
      }
    }
    const chosen = safeName((await (this.nameDlg ??= new NamePrompt()).ask(safe)) ?? '');
    if (!chosen) throw new HostError(ERR.CANCELLED, 'the save was cancelled');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = chosen;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    return { saved: true, name: chosen };
  }
}

let instance: FormchemExtensions | null = null;

export function mountExtensions(wiring: ExtensionsWiring): FormchemExtensions {
  instance ??= new FormchemExtensions(wiring);
  return instance;
}

export function extensions(): FormchemExtensions | null {
  return instance;
}
