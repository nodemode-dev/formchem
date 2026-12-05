import { databaseApi, type EntryRow, type EntryStatus } from '../../engine/database-api';
import { locale, t } from '../../i18n';
import { el, q, setAttr, setClass, setHidden, setText } from '../dom';
import { icon } from '../icons';

export const ROW_H = 56;
const CHUNK = 200;
const OVERSCAN = 6;
const DEBOUNCE = 250;

export type SearchMode = 'text' | 'substructure';

export interface EntryListHost {
  select(uid: string): void;
  failed(message: string): void;
}

interface Slot { node: HTMLElement; index: number; uid: string; key: string }

export function statusLabel(s: EntryStatus): string {
  return s === 'signed' ? t('Signed') : s === 'modified' ? t('Modified after signing') : t('Open');
}

export function dayText(seconds: number | null): string {
  if (!seconds) return '';
  return new Intl.DateTimeFormat(locale(), { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(seconds * 1000));
}

export class EntryList {
  readonly root: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly mode: HTMLSelectElement;
  private readonly count: HTMLElement;
  private readonly scroller: HTMLElement;
  private readonly space: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly slots: Slot[] = [];
  private readonly rows = new Map<number, EntryRow>();
  private readonly loading = new Set<number>();
  private db: string | null = null;
  private total = 0;
  private gen = 0;
  private shownGen = 0;
  private selected: string | null = null;
  private timer = 0;
  private method = '';

  constructor(private readonly host: EntryListHost) {
    this.root = el(`<div class="fc-nb-list">
<div class="fc-nb-list-head">
  <label class="fc-nb-search">${icon('search', 14)}<input class="fc-nb-search-in" type="search" spellcheck="false" autocomplete="off"></label>
  <select class="fc-nb-search-mode"><option value="text"></option><option value="substructure"></option></select>
</div>
<div class="fc-nb-list-count" aria-live="polite"></div>
<div class="fc-nb-list-scroll" role="listbox" tabindex="0"><div class="fc-nb-list-space"></div></div>
<p class="fc-nb-list-empty" hidden></p>
</div>`);
    this.input = q<HTMLInputElement>(this.root, '.fc-nb-search-in');
    this.mode = q<HTMLSelectElement>(this.root, '.fc-nb-search-mode');
    this.count = q(this.root, '.fc-nb-list-count');
    this.scroller = q(this.root, '.fc-nb-list-scroll');
    this.space = q(this.root, '.fc-nb-list-space');
    this.empty = q(this.root, '.fc-nb-list-empty');
    this.input.placeholder = t('Search entries');
    setAttr(this.input, 'aria-label', t('Search entries'));
    setAttr(this.mode, 'aria-label', t('Search by'));
    setAttr(this.scroller, 'aria-label', t('Notebook entries'));
    this.mode.options[0].textContent = t('Text');
    this.mode.options[1].textContent = t('Substructure (SMILES)');
    this.input.addEventListener('input', () => this.queue());
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.reload(); } });
    this.mode.addEventListener('change', () => { this.input.placeholder = this.mode.value === 'text' ? t('Search entries') : t('Substructure as SMILES, for example NC=O'); this.reload(); });
    this.scroller.addEventListener('scroll', () => this.paint(), { passive: true });
    this.scroller.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('.fc-nb-row');
      if (row?.dataset.uid) this.host.select(row.dataset.uid);
    });
    this.scroller.addEventListener('keydown', (e) => this.key(e));
    new ResizeObserver(() => this.paint()).observe(this.scroller);
  }

  setDb(db: string | null): void {
    if (db === this.db) return;
    this.db = db;
    this.input.value = '';
    this.scroller.scrollTop = 0;
    this.reload();
  }

  setSelected(uid: string | null): void {
    this.selected = uid;
    for (const s of this.slots) setClass(s.node, 'is-selected', !!uid && s.uid === uid);
    for (const s of this.slots) setAttr(s.node, 'aria-selected', String(!!uid && s.uid === uid));
  }

  firstUid(): string | null { return this.rows.get(0)?.uid ?? null; }

  search(text: string, mode: SearchMode): void {
    this.input.value = text;
    this.mode.value = mode;
    this.reload();
  }

  focusSearch(): void { this.input.focus(); this.input.select(); }

  refresh(): void {
    const keep = [...new Set([...this.rows.keys()].map((i) => Math.floor(i / CHUNK)))];
    if (!keep.length) keep.push(0);
    for (const c of keep) void this.fetch(c, this.gen);
  }

  private queue(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.reload(), DEBOUNCE);
  }

  private reload(): void {
    window.clearTimeout(this.timer);
    this.gen += 1;
    this.loading.clear();
    if (!this.db) { this.rows.clear(); this.total = 0; this.method = ''; this.layout(); return; }
    void this.fetch(0, this.gen);
  }

  private params(offset: number): { q?: string; substructure?: string; offset: number; limit: number } {
    const text = this.input.value.trim();
    const p: { q?: string; substructure?: string; offset: number; limit: number } = { offset, limit: CHUNK };
    if (text && this.mode.value === 'substructure') p.substructure = text;
    else if (text) p.q = text;
    return p;
  }

  private async fetch(chunk: number, gen: number): Promise<void> {
    const db = this.db;
    if (!db || this.loading.has(chunk)) return;
    this.loading.add(chunk);
    try {
      const out = await databaseApi.entries(db, this.params(chunk * CHUNK)) as { total: number; rows: EntryRow[]; method?: string };
      if (gen !== this.gen || db !== this.db) return;
      if (this.shownGen !== gen) { this.rows.clear(); this.shownGen = gen; }
      this.total = out.total;
      this.method = out.method ?? '';
      for (let i = chunk * CHUNK; i < (chunk + 1) * CHUNK; i++) this.rows.delete(i);
      out.rows.forEach((r, i) => this.rows.set(chunk * CHUNK + i, r));
      for (const i of [...this.rows.keys()]) if (i >= out.total) this.rows.delete(i);
      this.layout();
    } catch (e) {
      if (gen === this.gen) this.host.failed(e instanceof Error ? e.message : String(e));
    } finally {
      this.loading.delete(chunk);
    }
  }

  private layout(): void {
    this.space.style.height = `${this.total * ROW_H}px`;
    const text = this.input.value.trim();
    const n = this.total;
    setText(this.count, text ? t(`${n} matching entries`) : t(`${n} entries`));
    setAttr(this.count, 'title', this.method || null);
    setHidden(this.empty, n > 0);
    if (!n) setText(this.empty, text ? t('No entry matches this search.') : t('No entries yet. Start one with New Entry.'));
    this.paint();
  }

  private paint(): void {
    const top = this.scroller.scrollTop;
    const height = this.scroller.clientHeight || ROW_H * 10;
    const first = Math.max(0, Math.floor(top / ROW_H) - OVERSCAN);
    const last = Math.min(this.total - 1, Math.ceil((top + height) / ROW_H) + OVERSCAN);
    const need = Math.max(0, last - first + 1);
    while (this.slots.length < need) this.slots.push(this.makeSlot());
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      const index = first + i;
      if (index > last) { setHidden(s.node, true); s.index = -1; continue; }
      setHidden(s.node, false);
      this.fill(s, index);
    }
    for (let i = first; i <= last; i++) if (!this.rows.has(i)) { void this.fetch(Math.floor(i / CHUNK), this.gen); i = (Math.floor(i / CHUNK) + 1) * CHUNK - 1; }
  }

  private makeSlot(): Slot {
    const node = el(`<div class="fc-nb-row" role="option" aria-selected="false"><span class="fc-nb-row-num"></span><span class="fc-nb-row-title"></span><span class="fc-nb-row-meta"><span class="fc-nb-row-date"></span><span class="fc-nb-badge"></span></span></div>`);
    this.scroller.appendChild(node);
    return { node, index: -1, uid: '', key: '' };
  }

  private fill(s: Slot, index: number): void {
    const r = this.rows.get(index);
    const key = r ? `${r.uid}|${r.modified}|${r.status}|${r.title}|${r.date}` : `pending|${index}`;
    if (s.index !== index) { s.index = index; s.node.style.transform = `translateY(${index * ROW_H}px)`; }
    if (s.key === key) return;
    s.key = key;
    s.uid = r?.uid ?? '';
    s.node.dataset.uid = s.uid;
    setClass(s.node, 'is-pending', !r);
    setText(q(s.node, '.fc-nb-row-num'), r ? String(r.number) : '');
    setText(q(s.node, '.fc-nb-row-title'), r?.title ?? '');
    setText(q(s.node, '.fc-nb-row-date'), r ? dayText(r.date) : '');
    const badge = q(s.node, '.fc-nb-badge');
    setText(badge, r ? statusLabel(r.status) : '');
    badge.dataset.status = r?.status ?? '';
    setClass(s.node, 'is-selected', !!r && r.uid === this.selected);
    setAttr(s.node, 'aria-selected', String(!!r && r.uid === this.selected));
  }

  private key(e: KeyboardEvent): void {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    let at = -1;
    for (const [i, r] of this.rows) if (r.uid === this.selected) { at = i; break; }
    const next = Math.max(0, Math.min(this.total - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
    const r = this.rows.get(next);
    if (!r) return;
    const top = next * ROW_H;
    if (top < this.scroller.scrollTop) this.scroller.scrollTop = top;
    else if (top + ROW_H > this.scroller.scrollTop + this.scroller.clientHeight) this.scroller.scrollTop = top + ROW_H - this.scroller.clientHeight;
    this.host.select(r.uid);
  }
}
