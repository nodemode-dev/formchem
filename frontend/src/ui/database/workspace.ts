import '../../styles/database.css';
import { commands } from '../../commands/registry';
import { databaseApi, type DatabaseChange, type FieldValue, type HitList, type Info, type Query, type Row } from '../../engine/database-api';
import { t } from '../../i18n';
import { ApiError, api } from '../../io/api';
import { live } from '../../io/live';
import { shownPath } from '../android';
import { confirmAction } from '../dialogs';
import { el, escapeHtml, patchList, q, qa, setAttr, setClass, setDisabled, setHidden, setText, setTitle } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { setEngineVersion } from './columns';
import { FormView } from './form-view';
import { GalleryView } from './gallery';
import { errText, type BuiltinPane, type DbInternal } from './internal';
import { openRecordDialog } from './record-dialog';
import { RecordSource } from './record-source';
import { DbSelection } from './selection';
import { TableView } from './table';
import type { DatabaseWorkspace, DbContext, DbPane, DbSidebarSpec, DbToolbarSpec, DbViewSpec } from './workspace-types';

const VIEW_KEY = 'formchem.db.view';
const NAV_KEY = 'formchem.db.nav';
const NAV_MIN = 180;
const NAV_MAX = 420;

interface Mounted<S> { spec: S; node: HTMLElement; pane: DbPane | null }

export interface DbWorkspaceHandle extends DatabaseWorkspace {
  setView(id: string): void;
  view(): string;
  views(): string[];
  internal(): DbInternal;
  refreshList(): Promise<void>;
  openRecordHook(fn: ((uid: string) => void) | null): void;
}

const x = (s: string): string => escapeHtml(t(s));

function markup(): string {
  const btn = (cmd: string, ico: string, label: string, primary = false): string =>
    `<button class="fc-btn fc-btn-sm${primary ? ' fc-btn-primary' : ''}" type="button" data-run="${cmd}">${icon(ico, 14)}<span>${x(label)}</span></button>`;
  return `<section class="fc-db" aria-label="${x('Databases')}" hidden>
<nav class="fc-db-nav" aria-label="${x('Databases')}">
<div class="fc-db-nav-head"><span class="fc-db-nav-mark">${icon('database', 18)}</span><span class="fc-db-nav-name">${x('Databases')}</span></div>
<button class="fc-db-nav-item" type="button" data-run="home">${icon('home', 16)}<span>${x('Home')}</span></button>
<button class="fc-db-nav-item" type="button" data-a="drawing">${icon('molecule', 16)}<span>${x('Back to the drawing')}</span></button>
<div class="fc-db-nav-title">${x('Open databases')}</div>
<div class="fc-db-open" role="list"></div>
<p class="fc-db-open-empty">${x('No database is open.')}</p>
<div class="fc-db-sections"></div>
<div class="fc-db-nav-foot">
<button class="fc-db-nav-item" type="button" data-run="new-database">${icon('plus', 16)}<span>${x('New Database...')}</span></button>
<button class="fc-db-nav-item" type="button" data-run="open-database">${icon('folderOpen', 16)}<span>${x('Open Database...')}</span></button>
</div>
</nav>
<div class="fc-db-resizer" role="separator" tabindex="0" aria-orientation="vertical" aria-label="${x('Resize the side panel')}"></div>
<div class="fc-db-main">
<header class="fc-db-bar">
<div class="fc-db-id"><h1 class="fc-db-title"></h1><span class="fc-badge fc-db-count"></span><span class="fc-badge fc-db-ro" hidden>${x('Read-only')}</span></div>
<div class="fc-db-tools"></div>
<div class="fc-db-views-seg" role="tablist" aria-label="${x('View')}"></div>
<div class="fc-db-actions">
${btn('add-to-database', 'plus', 'Add Structure', true)}
${btn('db-import', 'upload', 'Import')}
${btn('db-export', 'download', 'Export')}
<button class="fc-icon-btn fc-db-more" type="button" data-a="more" title="${x('Database settings and fields')}" aria-label="${x('Database settings and fields')}">${icon('settings', 16)}</button>
</div>
</header>
<div class="fc-db-sub">
<span class="fc-db-scope"></span>
<button class="fc-btn fc-btn-ghost fc-btn-sm fc-db-all" type="button" data-a="all" hidden>${x('Show all records')}</button>
<span class="fc-db-picked"></span>
</div>
<div class="fc-db-panes"></div>
<div class="fc-db-blank" hidden>
<div class="fc-db-blank-card">
<span class="fc-db-blank-icon">${icon('database', 28)}</span>
<h2 class="fc-db-blank-title">${x('No database open')}</h2>
<p class="fc-db-blank-text">${x('Create a database for your compounds, or open one from this computer.')}</p>
<div class="fc-db-blank-actions">${btn('new-database', 'plus', 'New Database...', true)}${btn('open-database', 'folderOpen', 'Open Database...')}</div>
</div>
</div>
</div>
</section>`;
}

class Workspace implements DbWorkspaceHandle {
  readonly root: HTMLElement;
  private readonly openList: HTMLElement;
  private readonly panesHost: HTMLElement;
  private readonly seg: HTMLElement;
  private readonly toolsHost: HTMLElement;
  private readonly sectionsHost: HTMLElement;
  private readonly source = new RecordSource();
  private readonly sel = new DbSelection();
  private readonly ctx: DbInternal;
  private readonly viewSpecs = new Map<string, Mounted<DbViewSpec>>();
  private readonly sections = new Map<string, Mounted<DbSidebarSpec>>();
  private readonly tools = new Map<string, Mounted<DbToolbarSpec>>();
  private readonly listeners = new Set<(info: Info | null) => void>();
  private readonly hitlists = new Map<string, number | null>();
  private opened: Info[] = [];
  private info: Info | null = null;
  private hit: number | null = null;
  private hitName = '';
  private active = '';
  private recordHook: ((uid: string) => void) | null = null;
  private infoSeq = 0;

  constructor(host: HTMLElement) {
    this.root = el(markup());
    host.appendChild(this.root);
    this.openList = q(this.root, '.fc-db-open');
    this.panesHost = q(this.root, '.fc-db-panes');
    this.seg = q(this.root, '.fc-db-views-seg');
    this.toolsHost = q(this.root, '.fc-db-tools');
    this.sectionsHost = q(this.root, '.fc-db-sections');
    this.ctx = this.makeContext();
    try { this.active = localStorage.getItem(VIEW_KEY) ?? ''; } catch { this.active = ''; }
    this.wire();
    this.navWidth();
    this.source.onChange(() => this.patchScope());
    this.sel.onChange(() => this.patchPicked());
    commands.onChange(() => this.patchActions());
    live.on('database', (msg) => this.liveChange(msg as unknown as DatabaseChange));
    live.onReopen(() => {
      const db = this.info?.db;
      if (db) for (const change of ['records', 'hitlists'] as const) this.liveChange({ t: 'database', db, change });
      if (this.visible()) void this.refreshList();
    });
    void api.version().then((v) => setEngineVersion(typeof v.rdkit === 'string' ? v.rdkit : null)).catch(() => undefined);
    this.registerView({ id: 'table', label: t('Table'), icon: 'table', order: 10, mount: (h) => new TableView(h, this.ctx) });
    this.registerView({ id: 'gallery', label: t('Gallery'), icon: 'sorter', order: 20, mount: (h) => new GalleryView(h, this.ctx) });
    this.registerView({ id: 'form', label: t('Form'), icon: 'layout', order: 30, mount: (h) => new FormView(h, this.ctx) });
    this.render();
  }

  private makeContext(): DbInternal {
    const self = this;
    return {
      source: this.source,
      sel: this.sel,
      info: () => self.info,
      current: () => self.info,
      hitlist: () => self.hit,
      selection: () => self.sel.list(),
      showHitlist: (id) => self.showHitlist(id),
      openRecord: (uid) => self.openRecord(uid),
      runQuery: (query, within, name) => self.runQuery(query, within ?? null, name),
      onChange: (fn) => { self.listeners.add(fn); return () => { self.listeners.delete(fn); }; },
      readonly: () => !!self.info?.readonly,
      editValue: (uid, field, value) => self.editValue(uid, field, value),
      selectAll: () => self.selectAll(),
      deleteSelected: () => self.deleteSelected(),
      rowFor: (uid) => self.source.rowOf(uid),
      refreshInfo: () => self.refreshInfo(),
    };
  }

  open(info: Info): void {
    const i = this.opened.findIndex((o) => o.db === info.db);
    if (i >= 0) this.opened[i] = info;
    else this.opened.push(info);
    this.setCurrent(info);
    this.show();
  }

  close(): void {
    const info = this.info;
    if (!info) return;
    void databaseApi.close(info.db).catch((e) => toast(t(`Could not close ${info.title}: ${errText(e)}`), 'error')).finally(() => {
      this.opened = this.opened.filter((o) => o.db !== info.db);
      this.hitlists.delete(info.db);
      if (this.info?.db === info.db) this.setCurrent(this.opened[this.opened.length - 1] ?? null);
      else this.render();
    });
  }

  show(): void {
    const was = this.visible();
    setHidden(this.root, false);
    document.body.classList.add('fc-db-open', 'fc-home-open');
    if (!was) {
      void this.refreshList();
      this.activePane()?.show();
      this.focusPane();
    }
  }

  hide(): void {
    if (!this.visible()) return;
    setHidden(this.root, true);
    document.body.classList.remove('fc-db-open');
    if (!document.querySelector('.fc-home:not([hidden])')) document.body.classList.remove('fc-home-open');
    this.activePane()?.hide();
  }

  visible(): boolean { return !this.root.hidden; }
  current(): Info | null { return this.info; }
  context(): DbContext { return this.ctx; }
  internal(): DbInternal { return this.ctx; }
  view(): string { return this.active; }
  views(): string[] { return [...this.viewSpecs.values()].sort((a, b) => a.spec.order - b.spec.order).map((m) => m.spec.id); }
  openRecordHook(fn: ((uid: string) => void) | null): void { this.recordHook = fn; }

  registerView(spec: DbViewSpec): void {
    if (this.viewSpecs.has(spec.id)) throw new Error(`database view already registered: ${spec.id}`);
    const node = el(`<div class="fc-db-pane" data-view="${escapeHtml(spec.id)}" hidden></div>`);
    this.panesHost.appendChild(node);
    this.viewSpecs.set(spec.id, { spec, node, pane: null });
    patchList(this.seg, [...this.viewSpecs.values()].sort((a, b) => a.spec.order - b.spec.order).map((m) => m.spec), {
      key: (s) => s.id,
      create: (s) => el(`<button class="fc-db-seg-btn" type="button" role="tab" data-view="${escapeHtml(s.id)}" title="${escapeHtml(s.label)}">${icon(s.icon, 15)}<span>${escapeHtml(s.label)}</span></button>`),
      update: () => undefined,
    });
    if (!this.active || this.active === spec.id || !this.viewSpecs.has(this.active)) this.render();
  }

  registerSidebar(spec: DbSidebarSpec): void {
    if (this.sections.has(spec.id)) throw new Error(`database sidebar section already registered: ${spec.id}`);
    const node = el(`<section class="fc-db-section" data-section="${escapeHtml(spec.id)}"><div class="fc-db-nav-title"></div><div class="fc-db-section-body"></div></section>`);
    setText(q(node, '.fc-db-nav-title'), spec.label);
    const m: Mounted<DbSidebarSpec> = { spec, node, pane: null };
    this.sections.set(spec.id, m);
    this.place(this.sectionsHost, this.sections);
    m.pane = spec.mount(q(node, '.fc-db-section-body'), this.ctx);
    m.pane.setDb(this.info);
    if (this.visible()) m.pane.show();
  }

  registerToolbar(spec: DbToolbarSpec): void {
    if (this.tools.has(spec.id)) throw new Error(`database toolbar item already registered: ${spec.id}`);
    const node = el(`<div class="fc-db-tool" data-tool="${escapeHtml(spec.id)}"></div>`);
    const m: Mounted<DbToolbarSpec> = { spec, node, pane: null };
    this.tools.set(spec.id, m);
    this.place(this.toolsHost, this.tools);
    m.pane = spec.mount(node, this.ctx);
    m.pane.setDb(this.info);
    m.pane.show();
  }

  setView(id: string): void {
    if (!this.viewSpecs.has(id) || id === this.active) return;
    this.activePane()?.hide();
    this.active = id;
    try { localStorage.setItem(VIEW_KEY, id); } catch { void 0; }
    this.render();
    this.focusPane();
  }

  showView(id: string): void {
    this.show();
    this.setView(id);
  }

  private place<S extends { order: number }>(host: HTMLElement, map: Map<string, Mounted<S>>): void {
    const sorted = [...map.values()].sort((a, b) => a.spec.order - b.spec.order);
    let cursor: Element | null = host.firstElementChild;
    for (const m of sorted) {
      if (m.node !== cursor) host.insertBefore(m.node, cursor);
      else cursor = cursor.nextElementSibling;
    }
  }

  private activePane(): BuiltinPane | null {
    return (this.viewSpecs.get(this.active)?.pane as BuiltinPane | null) ?? null;
  }

  private focusPane(): void {
    const m = this.viewSpecs.get(this.active);
    const target = m?.node.querySelector<HTMLElement>('[tabindex="0"]');
    target?.focus({ preventScroll: true });
  }

  private setCurrent(info: Info | null): void {
    const switched = info?.db !== this.info?.db;
    if (switched && this.info) this.hitlists.set(this.info.db, this.hit);
    this.info = info;
    if (switched) {
      this.sel.clear();
      this.hit = info ? this.hitlists.get(info.db) ?? null : null;
      this.hitName = '';
      this.source.set({ db: info?.db ?? null, hitlist: this.hit, sort: null, desc: false });
      if (this.hit !== null) void this.nameHitlist();
    }
    this.render();
    for (const m of [...this.viewSpecs.values(), ...this.sections.values(), ...this.tools.values()]) m.pane?.setDb(info);
    if (switched) for (const m of this.viewSpecs.values()) m.pane?.setHitlist?.(this.hit);
    for (const fn of this.listeners) fn(info);
  }

  private render(): void {
    const info = this.info;
    if (!this.viewSpecs.has(this.active)) this.active = this.views()[0] ?? '';
    setText(q(this.root, '.fc-db-title'), info?.title ?? t('Databases'));
    setTitle(q(this.root, '.fc-db-title'), shownPath(info?.path ?? ''));
    setHidden(q(this.root, '.fc-db-count'), !info);
    setText(q(this.root, '.fc-db-count'), info ? t(`${info.count.toLocaleString()} records`) : '');
    const ro = q(this.root, '.fc-db-ro');
    setHidden(ro, !info?.readonly);
    setTitle(ro, info?.readonly_reason ? t(info.readonly_reason) : t('Another FormChem has this database open for writing.'));
    setHidden(q(this.root, '.fc-db-blank'), !!info);
    setHidden(this.panesHost, !info);
    setHidden(q(this.root, '.fc-db-sub'), !info);
    for (const b of qa(this.seg, '.fc-db-seg-btn')) {
      const on = b.dataset.view === this.active;
      setClass(b, 'is-on', on);
      setAttr(b, 'aria-selected', String(on));
      setDisabled(b as HTMLButtonElement, !info);
    }
    for (const m of this.viewSpecs.values()) {
      const on = m.spec.id === this.active && !!info;
      if (on && !m.pane) {
        m.pane = m.spec.mount(m.node, this.ctx);
        m.pane.setDb(info);
        m.pane.setHitlist?.(this.hit);
      }
      setHidden(m.node, !on);
      if (on && this.visible()) m.pane?.show();
    }
    const fill = (n: HTMLElement, o: Info): void => {
      setText(n.querySelector('.fc-db-open-name'), o.title);
      setText(n.querySelector('.is-count'), o.count.toLocaleString());
      const b = q(n, '.fc-db-nav-item');
      setClass(b, 'is-active', o.db === info?.db);
      setTitle(b, o.readonly ? t(`${shownPath(o.path)} (read-only)`) : shownPath(o.path));
    };
    patchList(this.openList, this.opened, {
      key: (o) => o.db,
      create: (o) => {
        const n = el(`<div class="fc-db-open-item" role="listitem"><button class="fc-db-nav-item" type="button" data-db="${escapeHtml(o.db)}">${icon('database', 16)}<span class="fc-db-open-name"></span><span class="fc-badge is-count"></span></button><button class="fc-db-open-close" type="button" data-close-db="${escapeHtml(o.db)}" title="${x('Close this database')}" aria-label="${x('Close this database')}">${icon('close', 12)}</button></div>`);
        fill(n, o);
        return n;
      },
      update: fill,
    });
    setHidden(q(this.root, '.fc-db-open-empty'), this.opened.length > 0);
    this.patchScope();
    this.patchPicked();
    this.patchActions();
  }

  private patchScope(): void {
    const info = this.info;
    const scope = q(this.root, '.fc-db-scope');
    const total = this.source.ready ? this.source.total : null;
    let text = '';
    if (info && this.hit !== null && this.hitName) text = total === null ? t(`Hit list ${this.hitName}`) : t(`Hit list ${this.hitName}: ${total.toLocaleString()} of ${info.count.toLocaleString()} records`);
    else if (info && this.hit !== null) text = total === null ? t('Hit list') : t(`Hit list: ${total.toLocaleString()} of ${info.count.toLocaleString()} records`);
    else if (info) text = t(`All records: ${(total ?? info.count).toLocaleString()}`);
    setText(scope, text);
    setHidden(q(this.root, '.fc-db-all'), this.hit === null);
  }

  private patchPicked(): void {
    const n = this.sel.size;
    setText(q(this.root, '.fc-db-picked'), n ? t(`${n.toLocaleString()} selected`) : '');
  }

  private patchActions(): void {
    for (const b of qa<HTMLButtonElement>(this.root, '[data-run]')) {
      const id = b.dataset.run ?? '';
      const needDb = id === 'add-to-database' || id === 'db-import' || id === 'db-export';
      setDisabled(b, !commands.has(id) || (needDb && (!this.info || (id !== 'db-export' && this.info.readonly))));
    }
    setDisabled(q<HTMLButtonElement>(this.root, '.fc-db-more'), !this.info);
  }

  async refreshList(): Promise<void> {
    try {
      const all = await databaseApi.list();
      this.opened = all.open;
      const cur = this.info ? all.open.find((o) => o.db === this.info!.db) ?? null : all.open[0] ?? null;
      if (cur && this.info?.db === cur.db) this.applyInfo(cur);
      else this.setCurrent(cur);
      this.render();
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) toast(t(`Could not list the databases: ${errText(e)}`), 'error');
    }
  }

  async refreshInfo(): Promise<void> {
    const info = this.info;
    if (!info) return;
    const n = ++this.infoSeq;
    try {
      const next = await databaseApi.info(info.db);
      if (n !== this.infoSeq || this.info?.db !== next.db) return;
      this.applyInfo(next);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        this.opened = this.opened.filter((o) => o.db !== info.db);
        this.setCurrent(this.opened[0] ?? null);
      }
    }
  }

  private applyInfo(next: Info): void {
    const i = this.opened.findIndex((o) => o.db === next.db);
    if (i >= 0) this.opened[i] = next;
    this.info = next;
    this.render();
    for (const m of [...this.viewSpecs.values(), ...this.sections.values(), ...this.tools.values()]) m.pane?.setDb(next);
    for (const fn of this.listeners) fn(next);
  }

  private liveChange(msg: DatabaseChange): void {
    if (!this.opened.some((o) => o.db === msg.db)) {
      if (msg.change === 'info' || msg.change === 'records') void this.refreshList();
      return;
    }
    if (msg.db !== this.info?.db) {
      if (msg.change === 'records' || msg.change === 'info') void this.refreshList();
      return;
    }
    if (msg.change === 'records') {
      const known = (msg.uids ?? []).every((u) => this.source.indexOf(u) >= 0);
      this.source.refresh(msg.uids);
      if (!known || !msg.uids?.length) void this.refreshInfo();
      if (msg.uids?.length) {
        const gone = msg.uids.filter((u) => this.sel.has(u) && this.source.indexOf(u) < 0);
        if (gone.length) this.sel.forget(gone);
      }
    } else if (msg.change === 'fields' || msg.change === 'info' || msg.change === 'forms') {
      void this.refreshInfo();
      if (msg.change === 'fields') this.source.refresh();
    } else if (msg.change === 'hitlists' && this.hit !== null) {
      void this.nameHitlist();
    }
  }

  showHitlist(id: number | null): void {
    if (id === this.hit) { this.source.refresh(); return; }
    this.hit = id;
    this.hitName = '';
    this.sel.clear();
    this.source.set({ hitlist: id });
    for (const m of this.viewSpecs.values()) m.pane?.setHitlist?.(id);
    for (const m of [...this.sections.values(), ...this.tools.values()]) m.pane?.setHitlist?.(id);
    this.patchScope();
    if (id !== null) void this.nameHitlist();
  }

  private async nameHitlist(): Promise<void> {
    const info = this.info, id = this.hit;
    if (!info || id === null) return;
    try {
      const list: HitList[] = await databaseApi.hitlists(info.db);
      const hit = list.find((h) => h.id === id);
      if (this.hit === id && hit) { this.hitName = hit.name; this.patchScope(); }
    } catch { return; }
  }

  private async runQuery(query: Query, within: number | null, name?: string): Promise<HitList | null> {
    const info = this.info;
    if (!info) return null;
    try {
      const r = await databaseApi.search(info.db, query, within ?? undefined, name);
      this.showHitlist(r.id);
      this.hitName = r.name;
      this.patchScope();
      return r;
    } catch (e) {
      toast(t(`The search failed: ${errText(e)}`), 'error');
      return null;
    }
  }

  private openRecord(uid: string): void {
    if (this.recordHook) { this.recordHook(uid); return; }
    openRecordDialog(uid, { info: () => this.info, opened: () => this.hide() });
  }

  private async editValue(uid: string, field: string, value: FieldValue): Promise<boolean> {
    const info = this.info;
    if (!info) return false;
    if (info.readonly) { toast(t('This database is open read-only.'), 'error'); return false; }
    try {
      const rec = await databaseApi.updateRecord(info.db, uid, { values: { [field]: value } });
      this.source.patchRow(rec as Row);
      return true;
    } catch (e) {
      toast(e instanceof ApiError && e.status === 423 ? t('This database is open read-only.') : t(`The value was not saved: ${errText(e)}`), 'error');
      return false;
    }
  }

  private async selectAll(): Promise<void> {
    const total = this.source.total;
    const slow = total > 2000 ? window.setTimeout(() => toast(t(`Selecting ${total.toLocaleString()} records`)), 600) : 0;
    try {
      const uids = await this.source.allUids();
      this.sel.replace(uids, this.sel.focus ?? uids[0] ?? null);
    } catch (e) {
      toast(t(`Could not select every record: ${errText(e)}`), 'error');
    } finally {
      window.clearTimeout(slow);
    }
  }

  private async deleteSelected(): Promise<void> {
    const info = this.info;
    const uids = this.sel.list();
    if (!info || !uids.length) return;
    if (info.readonly) { toast(t('This database is open read-only.'), 'error'); return; }
    const one = uids.length === 1 ? this.source.rowOf(uids[0]) : undefined;
    const text = one ? t(`Delete record ${one.number} from ${info.title}? This cannot be undone.`) : t(`Delete ${uids.length.toLocaleString()} records from ${info.title}? This cannot be undone.`);
    if (!(await confirmAction(t('Delete Records'), text, t('Delete'), true))) return;
    try {
      const r = await databaseApi.deleteRecords(info.db, uids);
      this.sel.forget(uids);
      this.source.refresh();
      void this.refreshInfo();
      toast(t(`Deleted ${r.deleted.toLocaleString()} records`));
    } catch (e) {
      toast(t(`The records were not deleted: ${errText(e)}`), 'error');
    }
  }

  private more(anchor: HTMLElement): void {
    const cmd = (id: string, label: string, ico: string) => ({ label: t(label), icon: ico, enabled: () => commands.enabled(id), run: () => commands.run(id) });
    void import('./menu').then(({ menuBelow }) => menuBelow(anchor, [
      cmd('db-advanced-search', 'Advanced Search...', 'find'),
      cmd('db-save-query', 'Save Query...', 'save'),
      cmd('db-combine-hitlists', 'Combine Hit Lists...', 'layers'),
      '-',
      cmd('nb-new-entry', 'New Notebook Entry...', 'add'),
      '-',
      { label: t('Database Settings...'), icon: 'settings', enabled: () => commands.has('database-settings'), run: () => commands.run('database-settings') },
      { label: t('Fields...'), icon: 'table', enabled: () => commands.has('database-fields'), run: () => commands.run('database-fields') },
      '-',
      { label: t('Close Database'), icon: 'close', run: () => this.close() },
    ]));
  }

  private wire(): void {
    this.root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const closeDb = target.closest<HTMLElement>('[data-close-db]');
      if (closeDb) {
        const info = this.opened.find((o) => o.db === closeDb.dataset.closeDb);
        if (info) { this.setCurrent(info); this.close(); }
        return;
      }
      const dbBtn = target.closest<HTMLElement>('[data-db]');
      if (dbBtn) {
        const info = this.opened.find((o) => o.db === dbBtn.dataset.db);
        if (info && info.db !== this.info?.db) this.setCurrent(info);
        return;
      }
      const view = target.closest<HTMLElement>('.fc-db-seg-btn');
      if (view?.dataset.view) { this.setView(view.dataset.view); return; }
      const run = target.closest<HTMLButtonElement>('[data-run]');
      if (run && !run.disabled) { commands.run(run.dataset.run ?? ''); return; }
      const a = target.closest<HTMLElement>('[data-a]');
      if (!a) return;
      if (a.dataset.a === 'all') this.showHitlist(null);
      else if (a.dataset.a === 'more') this.more(a);
      else if (a.dataset.a === 'drawing') this.hide();
    });
    this.root.addEventListener('keydown', (e) => this.key(e));
  }

  private key(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (!this.info) return;
    const inPane = !!target.closest('.fc-db-pane');
    if (inPane && this.activePane()?.key?.(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (inPane && mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopPropagation(); void this.selectAll(); return; }
    if (inPane && !mod && (e.key === 'Delete' || e.key === 'Backspace') && this.sel.size) { e.preventDefault(); e.stopPropagation(); void this.deleteSelected(); return; }
    if (inPane && !mod && e.key === 'Enter' && this.sel.focus) { e.preventDefault(); e.stopPropagation(); this.openRecord(this.sel.focus); return; }
    if (inPane && e.key === 'Escape' && this.sel.size) { e.preventDefault(); e.stopPropagation(); this.sel.clear(); return; }
    if (!mod && !e.altKey) e.stopPropagation();
  }

  private navWidth(): void {
    const root = this.root;
    const bar = q(root, '.fc-db-resizer');
    const nav = q(root, '.fc-db-nav');
    const setWidth = (px: number): void => {
      const w = Math.round(Math.max(NAV_MIN, Math.min(NAV_MAX, px)));
      root.style.setProperty('--fc-db-nav-w', `${w}px`);
      bar.setAttribute('aria-valuenow', String(w));
    };
    const save = (): void => { try { localStorage.setItem(NAV_KEY, root.style.getPropertyValue('--fc-db-nav-w')); } catch { void 0; } };
    try {
      const w = parseInt(localStorage.getItem(NAV_KEY) ?? '', 10);
      if (Number.isFinite(w)) setWidth(w);
    } catch { void 0; }
    bar.addEventListener('keydown', (e) => {
      const w = nav.getBoundingClientRect().width;
      if (e.key === 'ArrowLeft') setWidth(w - 16);
      else if (e.key === 'ArrowRight') setWidth(w + 16);
      else return;
      e.preventDefault();
      save();
    });
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const x0 = e.clientX, start = nav.getBoundingClientRect().width;
      setClass(bar, 'is-dragging', true);
      const move = (ev: PointerEvent): void => setWidth(start + ev.clientX - x0);
      const up = (): void => {
        setClass(bar, 'is-dragging', false);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        save();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }
}

export function mountDatabaseWorkspace(host: HTMLElement): DbWorkspaceHandle {
  return new Workspace(host);
}
