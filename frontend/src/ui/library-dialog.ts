import '../styles/library.css';
import type { ClipboardApi } from '../app/clipboard';
import { writeClipboard } from '../app/clip-system';
import { extractFromSvg, sourceText } from '../app/embedded-source';
import {
  libraryChanged,
  liveHtml,
  onLibraryChanged,
  openLiveStructure,
  structuresApi,
  WEB_LIVE_MIME,
  type LibraryItem,
  type LibraryKind,
  type LiveObject,
} from '../app/live-structures';
import { commands } from '../commands/registry';
import { t } from '../i18n';
import { confirmAction, Dialog, segOn, segSet } from './dialogs';
import { el, patchList, q, setAttr, setClass, setDisabled, setHidden, setText, setTitle } from './dom';
import { flashHint } from './status';
import { toast } from './toast';

export interface LibraryDialogDeps {
  clip: ClipboardApi;
  leaveHome?(): void;
}

const TABS: { kind: LibraryKind; label: () => string; empty: () => string }[] = [
  { kind: 'favourite', label: () => t('Favourites'), empty: () => t('Nothing starred yet. Star a structure with Structure > Star Structure.') },
  { kind: 'recent', label: () => t('Recent'), empty: () => t('Structures you copy as live structures or insert from here appear in Recent.') },
  { kind: 'template', label: () => t('Templates'), empty: () => t('No templates yet. Save one with File > Save as Template to Library.') },
  { kind: 'live', label: () => t('Live'), empty: () => t('Live structures you copy into other Form apps appear here.') },
];

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

function matches(item: LibraryItem, query: string): boolean {
  if (!query) return true;
  const hay = `${item.name} ${item.formula} ${item.smiles} ${item.tags.join(' ')}`.toLowerCase();
  return query.split(/\s+/).every((w) => hay.includes(w));
}

export async function copyLiveObject(obj: LiveObject): Promise<boolean> {
  const doc = extractFromSvg(obj.svg)?.doc;
  const native = doc ? sourceText(doc) : undefined;
  const res = await writeClipboard({ text: obj.smiles || undefined, ...(native ? { native } : {}) }, {
    [WEB_LIVE_MIME]: Promise.resolve(JSON.stringify(obj)),
    'image/svg+xml': Promise.resolve(obj.svg),
    'text/html': Promise.resolve(native ? liveHtml(obj, native) : null),
    'chemical/x-mdl-molfile': Promise.resolve(obj.molfile || null),
  });
  return res.ok;
}

class LibraryDialog extends Dialog {
  private readonly seg: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly grid: HTMLElement;
  private readonly status: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly insertBtn: HTMLButtonElement;
  private readonly openBtn: HTMLButtonElement;
  private readonly unstarBtn: HTMLButtonElement;
  private readonly deleteBtn: HTMLButtonElement;
  private readonly copyBtn: HTMLButtonElement;
  private tab: LibraryKind = 'favourite';
  private items: LibraryItem[] = [];
  private selected: string | null = null;
  private loading = 0;
  private busy = false;

  constructor(private readonly deps: LibraryDialogDeps) {
    super(t('Structure Library'), 720);
    this.frame.classList.add('fc-lib-dialog');
    const bar = el(`<div class="fc-lib-bar"><div class="fc-seg fc-lib-tabs" role="tablist"></div><input class="fc-input fc-lib-search" type="search" spellcheck="false"></div>`);
    this.seg = q(bar, '.fc-lib-tabs');
    for (const tab of TABS) {
      const b = el<HTMLButtonElement>(`<button type="button" role="tab" data-v="${tab.kind}"><span class="fc-lib-tab-label"></span><span class="fc-lib-count"></span></button>`);
      setText(q(b, '.fc-lib-tab-label'), tab.label());
      this.seg.appendChild(b);
    }
    this.search = q<HTMLInputElement>(bar, '.fc-lib-search');
    this.search.placeholder = t('Search by name, formula or SMILES');
    setAttr(this.search, 'aria-label', t('Search the structure library'));
    const scroll = el('<div class="fc-lib-scroll"><div class="fc-lib-grid" role="listbox"></div><p class="fc-lib-status" hidden></p></div>');
    this.grid = q(scroll, '.fc-lib-grid');
    setAttr(this.grid, 'aria-label', t('Structures'));
    this.status = q(scroll, '.fc-lib-status');
    this.detail = el('<p class="fc-lib-detail" translate="no"></p>');
    this.body.append(bar, scroll, this.detail);
    this.copyBtn = this.button(t('Copy as Live Structure'), 'ghost', () => void this.copySelected());
    this.deleteBtn = this.button(t('Delete'), 'ghost', () => void this.deleteSelected());
    this.unstarBtn = this.button(t('Unstar'), 'ghost', () => void this.unstarSelected());
    this.openBtn = this.button(t('Open'), '', () => void this.openSelected());
    this.insertBtn = this.button(t('Insert'), 'primary', () => void this.insertSelected());
    segOn(this.seg, (v) => this.showTab(v as LibraryKind));
    this.search.addEventListener('input', () => this.render());
    this.grid.addEventListener('click', (e) => {
      const tile = (e.target as HTMLElement).closest<HTMLElement>('.fc-lib-tile');
      if (tile?.dataset.key) this.select(tile.dataset.key);
    });
    this.grid.addEventListener('dblclick', (e) => {
      const tile = (e.target as HTMLElement).closest<HTMLElement>('.fc-lib-tile');
      if (tile?.dataset.key) { this.select(tile.dataset.key); void this.insertSelected(); }
    });
    this.grid.addEventListener('keydown', (e) => this.onKey(e));
    onLibraryChanged(() => { if (this.isOpen) void this.refresh(); });
  }

  show(tab?: LibraryKind): void {
    if (tab) this.tab = tab;
    segSet(this.seg, this.tab);
    this.open(this.search);
    void this.refresh();
  }

  private showTab(kind: LibraryKind): void {
    if (kind === this.tab) return;
    this.tab = kind;
    this.selected = null;
    this.render();
  }

  async refresh(): Promise<void> {
    const n = ++this.loading;
    try {
      const index = await structuresApi.list();
      if (n !== this.loading) return;
      this.items = Array.isArray(index.items) ? index.items : [];
      this.render();
    } catch (e) {
      if (n !== this.loading) return;
      setHidden(this.status, false);
      setText(this.status, t(`Could not read the structure library: ${errText(e)}`));
    }
  }

  private visible(): LibraryItem[] {
    const query = this.search.value.trim().toLowerCase();
    const shown = this.items.filter((it) => it.kinds.includes(this.tab) && matches(it, query));
    if (this.tab !== 'recent' && this.tab !== 'live') return shown.sort((a, b) => a.name.localeCompare(b.name));
    const stamp = (it: LibraryItem): string => it.used ?? it.modified ?? '';
    return shown.sort((a, b) => stamp(b).localeCompare(stamp(a)));
  }

  private render(): void {
    for (const tab of TABS) {
      const b = this.seg.querySelector<HTMLElement>(`button[data-v="${tab.kind}"] .fc-lib-count`);
      if (b) setText(b, String(this.items.filter((it) => it.kinds.includes(tab.kind)).length));
    }
    const shown = this.visible();
    if (this.selected && !shown.some((it) => it.id === this.selected)) this.selected = null;
    patchList(this.grid, shown, {
      key: (it) => it.id,
      create: (it) => {
        const tile = el(`<div class="fc-lib-tile" role="option" tabindex="-1" translate="no"><span class="fc-lib-thumb"><img alt="" draggable="false" decoding="async"></span><span class="fc-lib-name"></span><span class="fc-lib-sub"></span></div>`);
        this.patchTile(tile, it);
        return tile;
      },
      update: (node, it) => this.patchTile(node, it),
    });
    const empty = !shown.length;
    setHidden(this.status, !empty);
    if (empty) setText(this.status, this.search.value.trim() ? t('No structure in this list matches the search.') : TABS.find((x) => x.kind === this.tab)!.empty());
    this.syncSelection();
  }

  private patchTile(tile: HTMLElement, it: LibraryItem): void {
    const img = q<HTMLImageElement>(tile, 'img');
    const src = structuresApi.pictureUrl(it);
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    setText(q(tile, '.fc-lib-name'), it.name);
    setText(q(tile, '.fc-lib-sub'), it.formula || (it.kind === 'reaction' ? t('Reaction') : ''));
    setTitle(tile, it.smiles ? `${it.name}\n${it.smiles}` : it.name);
    setClass(tile, 'is-live', it.kinds.includes('live'));
    setClass(tile, 'is-favourite', it.kinds.includes('favourite'));
  }

  private select(id: string): void {
    this.selected = id;
    this.syncSelection();
    this.grid.querySelector<HTMLElement>(`.fc-lib-tile[data-key="${id}"]`)?.focus({ preventScroll: false });
  }

  private current(): LibraryItem | null {
    return this.items.find((it) => it.id === this.selected) ?? null;
  }

  private syncSelection(): void {
    for (const tile of Array.from(this.grid.children) as HTMLElement[]) {
      const on = tile.dataset.key === this.selected;
      setClass(tile, 'is-selected', on);
      setAttr(tile, 'aria-selected', String(on));
      setAttr(tile, 'tabindex', on || (!this.selected && tile === this.grid.firstElementChild) ? '0' : '-1');
    }
    const it = this.current();
    const off = !it || this.busy;
    for (const b of [this.insertBtn, this.openBtn, this.deleteBtn, this.copyBtn]) setDisabled(b, off);
    setDisabled(this.unstarBtn, off || !it?.kinds.includes('favourite'));
    if (!it) { setText(this.detail, t('Pick a structure to insert it, open it for editing or copy it as a live structure.')); return; }
    const mw = typeof it.mw === 'number' ? t(`${it.mw.toFixed(3)} g/mol (average mass by ${it.method ?? 'FormChem'})`) : '';
    setText(this.detail, [it.name, it.formula, mw, t(`revision ${it.rev}`), it.id].filter(Boolean).join(' · '));
  }

  private onKey(e: KeyboardEvent): void {
    const tiles = Array.from(this.grid.children) as HTMLElement[];
    if (!tiles.length) return;
    const at = Math.max(0, tiles.findIndex((n) => n.dataset.key === this.selected));
    const cols = Math.max(1, Math.round(this.grid.clientWidth / Math.max(1, tiles[0].offsetWidth)));
    const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols };
    if (e.key in step) {
      e.preventDefault();
      const next = tiles[Math.min(tiles.length - 1, Math.max(0, (this.selected ? at : -1) + step[e.key]))] ?? tiles[0];
      if (next.dataset.key) this.select(next.dataset.key);
    } else if (e.key === 'Enter' && this.selected) {
      e.preventDefault();
      void this.insertSelected();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected) {
      e.preventDefault();
      void this.deleteSelected();
    }
  }

  private async work(fn: (it: LibraryItem) => Promise<void>): Promise<void> {
    const it = this.current();
    if (!it || this.busy) return;
    this.busy = true;
    this.syncSelection();
    try { await fn(it); } finally {
      this.busy = false;
      this.syncSelection();
    }
  }

  private insertSelected(): Promise<void> {
    return this.work(async (it) => {
      try {
        const obj = await structuresApi.object(it.id);
        const doc = extractFromSvg(obj.svg)?.doc;
        if (!doc) { toast(t(`${it.name} has no FormChem drawing inside its picture.`), 'error'); return; }
        this.close();
        this.deps.leaveHome?.();
        const done = await this.deps.clip.insert(doc, { label: t('Insert from Library'), keepStyle: true });
        if (done) {
          await structuresApi.change(it.id, { used: true }).catch(() => undefined);
          libraryChanged();
        }
      } catch (e) {
        toast(t(`Could not insert ${it.name}: ${errText(e)}`), 'error');
      }
    });
  }

  private openSelected(): Promise<void> {
    return this.work(async (it) => {
      this.close();
      this.deps.leaveHome?.();
      await openLiveStructure({ id: it.id });
    });
  }

  private unstarSelected(): Promise<void> {
    return this.work(async (it) => {
      try {
        await structuresApi.change(it.id, { kinds: it.kinds.filter((k) => k !== 'favourite') });
        flashHint(t(`Unstarred ${it.name}`));
        await this.refresh();
      } catch (e) {
        toast(t(`Could not unstar ${it.name}: ${errText(e)}`), 'error');
      }
    });
  }

  private deleteSelected(): Promise<void> {
    return this.work(async (it) => {
      const live = it.kinds.includes('live');
      const ok = await confirmAction(t('Delete from Library'), live
        ? t(`Delete ${it.name} from the structure library? Form apps that hold it as a live structure keep their picture, but can no longer update it from here.`)
        : t(`Delete ${it.name} from the structure library?`), t('Delete'), true);
      if (!ok) return;
      try {
        await structuresApi.remove(it.id);
        this.selected = null;
        await this.refresh();
      } catch (e) {
        toast(t(`Could not delete ${it.name}: ${errText(e)}`), 'error');
      }
    });
  }

  private copySelected(): Promise<void> {
    return this.work(async (it) => {
      try {
        if (!it.kinds.includes('live')) await structuresApi.change(it.id, { kinds: [...it.kinds, 'live'] });
        const ok = await copyLiveObject(await structuresApi.object(it.id));
        if (ok) flashHint(t(`Copied ${it.name} as a live structure`));
        else toast(t('Could not copy to the clipboard'), 'error');
        await this.refresh();
      } catch (e) {
        toast(t(`Could not copy ${it.name}: ${errText(e)}`), 'error');
      }
    });
  }
}

let dialog: LibraryDialog | null = null;

export function openStructureLibrary(deps: LibraryDialogDeps, tab?: LibraryKind): void {
  dialog ??= new LibraryDialog(deps);
  dialog.show(tab);
}

export function registerStructureLibrary(deps: LibraryDialogDeps): () => void {
  return commands.register({
    id: 'structure-library', label: () => t('Structure Library...'), group: 'Insert', icon: 'database',
    params: { tab: { type: 'string', enum: ['favourite', 'recent', 'template', 'live'], description: 'The list to show first' } },
    description: 'Opens the shared structure library that every Form app reads: favourites, recent, templates and live structures, with Insert, Open, Unstar, Delete and Copy as Live Structure.',
    run: (p) => openStructureLibrary(deps, typeof p?.tab === 'string' ? p.tab as LibraryKind : undefined),
  });
}
