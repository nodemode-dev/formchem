import { t } from '../i18n';
import { get, post } from '../io/api';
import { brandMark, PRODUCT_NAME } from './brand';
import { el, escapeHtml, q, qa, setAttr, setClass, setHidden, setText } from './dom';
import { EMPTY_LIBRARY, homeIcon, patchCards, type Library, type LibraryItem, type ListKind } from './home-cards';
import { icon } from './icons';
import { toast } from './toast';

export type { Library, LibraryItem, ListKind } from './home-cards';

export type HomeView = 'start' | ListKind;

export interface HomeHooks {
  newDocument(): void;
  openFile(): void;
  openFiles(files: File[]): void;
  openRecent(id: string): void;
  preferences(): void;
  agents(): void;
  runCommand(id: string): void;
  moreMenu?(kind: ListKind, item: LibraryItem, at: { x: number; y: number }): void;
  openItem?(kind: ListKind, item: LibraryItem): void;
  onLibrary?(library: Library): void;
  onVisible?(open: boolean): void;
}

const NAV_KEY = 'formchem.homeNav';
const NAV_HIDDEN_KEY = 'formchem.homeNavHidden';
const NAV_MIN = 180;
const NAV_MAX = 420;
const RECENT_ON_START = 8;
const FORMATS = ['FCHEM', 'MOL', 'SDF', 'RXN', 'SMILES', 'CDXML', 'CDX', 'CML', 'CIF', 'PDB', 'JDX'];
const CATEGORIES = ['Rings', 'Amino acids', 'Sugars', 'Nucleotides', 'Reaction schemes', 'Glassware', 'Teaching', 'Journal styles'];
const KINDS: ListKind[] = ['recent', 'templates', 'databases', 'trash'];

export const STRUCTURE_ACCEPT = '.fchem,.mol,.sdf,.sd,.rxn,.rdf,.smi,.smiles,.cdxml,.cdx,.cml,.cif,.pdb,.jdx,.dx';

export function chooseStructureFiles(multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    input.accept = STRUCTURE_ACCEPT;
    input.addEventListener('change', () => resolve(Array.from(input.files ?? [])), { once: true });
    input.addEventListener('cancel', () => resolve([]), { once: true });
    input.click();
  });
}

const hasFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes('Files');

const x = (s: string): string => escapeHtml(t(s));

function navItem(view: HomeView, ico: string, label: string, count = true): string {
  return `<button class="fc-home-nav-item${view === 'start' ? ' is-active' : ''}" type="button" data-v="${view}">${homeIcon(ico, 16)}<span>${x(label)}</span>${count ? `<span class="fc-badge is-count" data-count="${view}">0</span>` : ''}</button>`;
}

function grid(kind: ListKind, limit: number, empty: string): string {
  return `<div class="fc-home-grid" data-list="${kind}"${limit ? ` data-limit="${limit}"` : ''}></div><p class="fc-home-empty is-loading" data-empty="${kind}">${x(empty)}</p>`;
}

function pageHead(title: string, sub: string, actions = ''): string {
  return `<header class="fc-home-head"><div><h1 class="fc-home-title">${x(title)}</h1><p class="fc-home-sub">${x(sub)}</p></div>${actions ? `<div class="fc-home-head-actions">${actions}</div>` : ''}</header>`;
}

function templateTools(): string {
  return `<div class="fc-home-filters" role="group" aria-label="${x('Template categories')}">${CATEGORIES.map((c) => `<button class="fc-chip" type="button" data-cat="${escapeHtml(c)}" aria-pressed="false">${x(c)}</button>`).join('')}</div><label class="fc-home-search">${icon('search', 14)}<input type="search" class="fc-tpl-search" placeholder="${x('Search templates')}" aria-label="${x('Search templates')}"></label>`;
}

const EMPTY_RECENT = 'No drawings yet. New drawings and the files you open appear here.';
const EMPTY_TEMPLATES = 'No templates yet. Template structures arrive with the drawing tools.';
const EMPTY_DATABASES = 'No structure databases yet.';

function markup(): string {
  const open = `<button class="fc-btn" type="button" data-a="open">${icon('load', 14)}${x('Open file')}</button>`;
  const fresh = `<button class="fc-btn" type="button" data-a="new">${icon('newFile', 14)}${x('New drawing')}</button>`;
  return `<section class="fc-home" aria-label="${x('Home')}" hidden>
<div class="fc-home-drag" data-tauri-drag-region></div>
<nav class="fc-home-nav" aria-label="${x('Home')}">
<div class="fc-home-traffic" data-tauri-drag-region></div>
<div class="fc-home-brand">${brandMark(26)}<span class="fc-home-brand-text" translate="no"><span class="fc-home-brand-name">${PRODUCT_NAME}</span><span class="fc-home-brand-by">by nodemode.ai</span></span></div>
${navItem('start', 'home', 'Start', false)}
${navItem('recent', 'molecule', 'Recent drawings')}
${navItem('templates', 'template', 'Templates')}
${navItem('databases', 'database', 'Databases')}
${navItem('trash', 'delete', 'Trash')}
<div class="fc-home-nav-sep"></div>
<div class="fc-home-nav-title">${x('Agents')}</div>
<button class="fc-home-nav-item" type="button" data-a="agents" title="${x('Connect Claude Code, Codex, Cursor or Antigravity')}">${icon('agent', 16)}<span translate="no">Claude Code, Codex, Cursor, Antigravity</span></button>
<div class="fc-home-nav-foot">
<button class="fc-home-nav-item" type="button" data-a="local" title="${x('Your drawings stay on this computer')}">${icon('cloudOff', 16)}<span>${x('Local only')}</span></button>
<button class="fc-home-nav-item" type="button" data-a="prefs">${icon('settings', 16)}<span>${x('Preferences')}</span></button>
</div>
</nav>
<div class="fc-home-resizer" role="separator" tabindex="0" aria-orientation="vertical" aria-valuemin="${NAV_MIN}" aria-valuemax="${NAV_MAX}" aria-label="${x('Resize the side panel')}"></div>
<button class="fc-home-nav-hide" type="button" title="${x('Hide the side panel')}" aria-label="${x('Hide the side panel')}">${icon('chevronLeft', 14)}</button>
<button class="fc-home-nav-show" type="button" title="${x('Show the side panel')}" aria-label="${x('Show the side panel')}">${icon('chevronRight', 14)}</button>
<div class="fc-home-main">
<nav class="fc-home-narrow" aria-label="${x('Home')}">${navItem('start', 'home', 'Start', false)}${navItem('recent', 'molecule', 'Recent', false)}${navItem('templates', 'template', 'Templates', false)}${navItem('databases', 'database', 'Databases', false)}${navItem('trash', 'delete', 'Trash', false)}<button class="fc-home-nav-item" type="button" data-a="prefs" title="${x('Preferences')}" aria-label="${x('Preferences')}">${icon('settings', 16)}</button></nav>
<div class="fc-home-page" data-page="start">
<header class="fc-home-head"><div><h1 class="fc-home-title fc-home-greeting"></h1><p class="fc-home-sub">${x('Draw structures and reactions, or open a file to start.')}</p></div><div class="fc-home-head-actions">${open}${fresh}</div></header>
<section class="fc-home-hero" aria-label="${x('Start from a structure')}">
<div class="fc-home-hero-text">
<h2 class="fc-home-hero-title">${x('Start from a structure')}</h2>
<p class="fc-home-hero-sub">${x('Draw a molecule or a reaction on a blank page, or drop a structure file here to open it.')}</p>
<p class="fc-home-formats" translate="no">${FORMATS.map((f) => `<span class="fc-home-format">${f}</span>`).join('')}</p>
</div>
<div class="fc-home-hero-actions">
<button class="fc-btn fc-btn-primary" type="button" data-a="new">${icon('newFile', 14)}${x('New drawing')}</button>
<button class="fc-btn" type="button" data-a="open">${icon('load', 14)}${x('Open file')}</button>
<button class="fc-btn" type="button" data-a="paste" data-run="insert-smiles" disabled title="${x('Arrives with the drawing engine')}">${icon('paste', 14)}${x('Paste SMILES or name')}</button>
<p class="fc-home-drop-say">${x('Drop a structure file here to open it.')}</p>
</div>
</section>
<section class="fc-home-block"><header class="fc-home-block-head"><h2 class="fc-home-block-title">${x('Recent drawings')}</h2><button class="fc-btn fc-btn-ghost fc-btn-sm" type="button" data-v="recent">${x('See all')}</button></header>${grid('recent', RECENT_ON_START, EMPTY_RECENT)}</section>
<section class="fc-home-block"><header class="fc-home-block-head"><h2 class="fc-home-block-title">${x('Demos')}</h2></header><p class="fc-home-empty">${x('Demos arrive with the drawing tools')}</p></section>
<section class="fc-home-block"><header class="fc-home-block-head"><h2 class="fc-home-block-title">${x('Templates')}</h2>${templateTools()}</header>${grid('templates', 0, EMPTY_TEMPLATES)}</section>
<section class="fc-home-block"><header class="fc-home-block-head"><h2 class="fc-home-block-title">${x('Databases')}</h2><button class="fc-btn fc-btn-ghost fc-btn-sm" type="button" data-v="databases">${x('See all')}</button></header>${grid('databases', RECENT_ON_START, EMPTY_DATABASES)}</section>
</div>
<div class="fc-home-page" data-page="recent" hidden>${pageHead('Recent drawings', 'The drawings you opened or saved, newest first.', `${open}${fresh}`)}${grid('recent', 0, EMPTY_RECENT)}</div>
<div class="fc-home-page" data-page="templates" hidden>${pageHead('Templates', 'Rings, building blocks, reaction schemes, glassware and journal styles to start from.')}<header class="fc-home-block-head">${templateTools()}</header>${grid('templates', 0, EMPTY_TEMPLATES)}</div>
<div class="fc-home-page" data-page="databases" hidden>${pageHead('Databases', 'Structure collections on this computer, searchable by structure and name.')}${grid('databases', 0, EMPTY_DATABASES)}</div>
<div class="fc-home-page" data-page="trash" hidden>${pageHead('Trash', 'Deleted drawings wait here until you restore them or delete them permanently.')}${grid('trash', 0, 'Trash is empty.')}</div>
</div>
</section>`;
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? t('Good evening') : h < 12 ? t('Good morning') : h < 18 ? t('Good afternoon') : t('Good evening');
}

function normalise(raw: Partial<Library> | null | undefined): Library {
  const lists = {} as Record<ListKind, LibraryItem[]>;
  for (const k of KINDS) lists[k] = Array.isArray(raw?.[k]) ? (raw[k] as LibraryItem[]).filter((i) => i && typeof i.id === 'string') : [];
  const counts = {} as Record<ListKind, number>;
  for (const k of KINDS) counts[k] = typeof raw?.counts?.[k] === 'number' ? raw.counts[k] : lists[k].length;
  return { ...lists, counts };
}

export class Home {
  readonly root: HTMLElement;
  private view: HomeView = 'start';
  private lib: Library = EMPTY_LIBRARY;
  private loaded = false;
  private seq = 0;
  private category: string | null = null;
  private query = '';

  constructor(host: HTMLElement, private readonly hooks: HomeHooks) {
    this.root = el(markup());
    host.appendChild(this.root);
    this.sidePanel();
    this.wire();
    this.dropZone();
  }

  private dropZone(): void {
    const hero = q(this.root, '.fc-home-hero');
    let depth = 0;
    const over = (on: boolean): void => {
      if (hero.hasAttribute('data-drop-over') !== on) setAttr(hero, 'data-drop-over', on ? '' : null);
    };
    hero.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      over(true);
    });
    hero.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    hero.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      if (!depth) over(false);
    });
    hero.addEventListener('drop', (e) => {
      depth = 0;
      over(false);
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) this.hooks.openFiles(files);
    });
    this.root.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    this.root.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });
  }

  isOpen(): boolean { return !this.root.hidden; }

  library(): Library { return this.lib; }

  open(view?: HomeView): void {
    const was = this.isOpen();
    if (view) this.show(view);
    setText(this.root.querySelector('.fc-home-greeting'), greeting());
    setHidden(this.root, false);
    document.body.classList.add('fc-home-open');
    document.title = PRODUCT_NAME;
    void this.refresh();
    if (!was) this.hooks.onVisible?.(true);
  }

  close(): void {
    if (!this.isOpen()) return;
    setHidden(this.root, true);
    document.body.classList.remove('fc-home-open');
    this.hooks.onVisible?.(false);
  }

  show(view: HomeView): void {
    this.view = view;
    for (const page of qa(this.root, '[data-page]')) setHidden(page, page.dataset.page !== view);
    for (const b of qa(this.root, '.fc-home-nav-item[data-v]')) {
      setClass(b, 'is-active', b.dataset.v === view);
      setAttr(b, 'aria-current', b.dataset.v === view ? 'page' : null);
    }
    q(this.root, '.fc-home-main').scrollTop = 0;
  }

  current(): HomeView { return this.view; }

  async refresh(): Promise<void> {
    const n = ++this.seq;
    try {
      const raw = await get<Partial<Library>>('/api/library');
      if (n === this.seq) this.setLibrary(raw);
    } catch {
      if (n === this.seq && !this.loaded) this.setLibrary(this.lib);
    }
  }

  setLibrary(raw: Partial<Library>): void {
    this.lib = normalise(raw);
    this.loaded = true;
    for (const k of KINDS) setText(this.root.querySelector(`[data-count="${k}"]`), String(this.lib.counts[k]));
    for (const k of KINDS) if (k !== 'templates') this.renderList(k);
    this.filterTemplates(this.category, this.query);
    this.hooks.onLibrary?.(this.lib);
  }

  async forget(ids: string[]): Promise<void> {
    if (!ids.length) return;
    try {
      this.setLibrary(await post<Partial<Library>>('/api/library/forget', { ids }));
    } catch (e) {
      toast(`${t('Could not update the list:')} ${e instanceof Error ? e.message : String(e)}`, 'error');
    }
  }

  setPasteEnabled(on: boolean): void {
    for (const b of qa<HTMLButtonElement>(this.root, '[data-a="paste"]')) {
      if (b.disabled === on) b.disabled = !on;
      setAttr(b, 'title', on ? null : t('Arrives with the drawing engine'));
    }
  }

  private items(kind: ListKind): LibraryItem[] {
    const all = this.lib[kind];
    if (kind !== 'templates' || (!this.category && !this.query)) return all;
    const q = this.query;
    return all.filter((i) => (!this.category || i.category === this.category) && (!q || `${i.name} ${i.category ?? ''} ${i.description ?? ''}`.toLowerCase().includes(q)));
  }

  private filterTemplates(category: string | null, query: string): void {
    this.category = category;
    this.query = query;
    for (const chip of qa(this.root, '.fc-chip[data-cat]')) setAttr(chip, 'aria-pressed', chip.dataset.cat === category ? 'true' : 'false');
    for (const input of qa<HTMLInputElement>(this.root, '.fc-tpl-search')) if (document.activeElement !== input && input.value.trim().toLowerCase() !== query) input.value = query;
    const filtered = this.lib.templates.length > 0 && this.items('templates').length === 0;
    for (const e of qa(this.root, '.fc-home-empty[data-empty="templates"]')) setText(e, filtered ? t('No templates match this filter.') : t(EMPTY_TEMPLATES));
    this.renderList('templates');
  }

  private renderList(kind: ListKind): void {
    const items = this.items(kind);
    for (const g of qa(this.root, `.fc-home-grid[data-list="${kind}"]`)) {
      const limit = Number(g.dataset.limit) || 0;
      patchCards(g, kind, limit ? items.slice(0, limit) : items);
    }
    for (const e of qa(this.root, `.fc-home-empty[data-empty="${kind}"]`)) {
      setClass(e, 'is-loading', !this.loaded);
      setHidden(e, this.loaded && items.length > 0);
    }
  }

  private find(kind: ListKind, id: string): LibraryItem | undefined {
    return this.lib[kind].find((i) => i.id === id);
  }

  private activate(card: HTMLElement): void {
    const kind = card.dataset.kind as ListKind;
    const item = this.find(kind, card.dataset.id ?? '');
    if (!item) return;
    if (kind === 'recent') this.hooks.openRecent(item.id);
    else this.hooks.openItem?.(kind, item);
  }

  private more(card: HTMLElement, at: { x: number; y: number }): void {
    const kind = card.dataset.kind as ListKind;
    const item = this.find(kind, card.dataset.id ?? '');
    if (item) this.hooks.moreMenu?.(kind, item, at);
  }

  private wire(): void {
    this.root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const v = target.closest<HTMLElement>('[data-v]')?.dataset.v as HomeView | undefined;
      if (v) { this.show(v); return; }
      const moreBtn = target.closest<HTMLElement>('.fc-card-more');
      const card = target.closest<HTMLElement>('.fc-card');
      if (moreBtn && card) {
        e.stopPropagation();
        const r = moreBtn.getBoundingClientRect();
        this.more(card, { x: r.left, y: r.bottom + 4 });
        return;
      }
      if (card) { this.activate(card); return; }
      const cat = target.closest<HTMLElement>('.fc-chip[data-cat]')?.dataset.cat;
      if (cat) { this.filterTemplates(cat === this.category ? null : cat, this.query); return; }
      const btn = target.closest<HTMLButtonElement>('[data-a]');
      if (!btn || btn.disabled) return;
      const a = btn.dataset.a;
      if (a === 'new') this.hooks.newDocument();
      else if (a === 'open') this.hooks.openFile();
      else if (a === 'paste' && btn.dataset.run) this.hooks.runCommand(btn.dataset.run);
      else if (a === 'prefs') this.hooks.preferences();
      else if (a === 'agents') this.hooks.agents();
      else if (a === 'local') toast(t('Your drawings, templates and databases stay in your FormChem folder on this computer.'));
    });
    this.root.addEventListener('input', (e) => {
      const input = e.target as HTMLElement;
      if (input instanceof HTMLInputElement && input.classList.contains('fc-tpl-search')) this.filterTemplates(this.category, input.value.trim().toLowerCase());
    });
    this.root.addEventListener('contextmenu', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('.fc-card');
      if (!card || !this.hooks.moreMenu) return;
      e.preventDefault();
      this.more(card, { x: e.clientX, y: e.clientY });
    });
  }

  private sidePanel(): void {
    const root = this.root;
    const bar = q(root, '.fc-home-resizer');
    const nav = q(root, '.fc-home-nav');
    const width = (): number => Math.round(nav.getBoundingClientRect().width) || 232;
    const setWidth = (px: number): void => {
      const w = Math.round(Math.max(NAV_MIN, Math.min(NAV_MAX, px)));
      root.style.setProperty('--fc-home-nav-w', `${w}px`);
      bar.setAttribute('aria-valuenow', String(w));
    };
    const save = (): void => {
      try {
        const w = root.style.getPropertyValue('--fc-home-nav-w');
        if (w) localStorage.setItem(NAV_KEY, w);
        localStorage.setItem(NAV_HIDDEN_KEY, root.classList.contains('is-nav-hidden') ? '1' : '0');
      } catch { return; }
    };
    const hide = (on: boolean): void => { setClass(root, 'is-nav-hidden', on); save(); };
    try {
      const w = parseInt(localStorage.getItem(NAV_KEY) ?? '', 10);
      if (Number.isFinite(w)) setWidth(w);
      if (localStorage.getItem(NAV_HIDDEN_KEY) === '1') root.classList.add('is-nav-hidden');
    } catch { void 0; }
    q(root, '.fc-home-nav-hide').addEventListener('click', () => hide(true));
    q(root, '.fc-home-nav-show').addEventListener('click', () => hide(false));
    bar.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 48 : 16;
      if (e.key === 'ArrowLeft') setWidth(width() - step);
      else if (e.key === 'ArrowRight') setWidth(width() + step);
      else if (e.key === 'Home') setWidth(NAV_MIN);
      else if (e.key === 'End') setWidth(NAV_MAX);
      else return;
      e.preventDefault();
      save();
    });
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const x0 = e.clientX;
      const start = width();
      bar.classList.add('is-dragging');
      const move = (ev: PointerEvent): void => {
        const raw = start + ev.clientX - x0;
        const collapse = raw < 120;
        if (root.classList.contains('is-nav-hidden') !== collapse) setClass(root, 'is-nav-hidden', collapse);
        if (!collapse) setWidth(raw);
      };
      const up = (): void => {
        bar.classList.remove('is-dragging');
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
