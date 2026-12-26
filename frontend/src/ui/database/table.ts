import { databaseApi, type Info, type Row } from '../../engine/database-api';
import { t } from '../../i18n';
import { el, escapeHtml, patchList, q, setAttr, setClass, setHidden, setStyleVar, setText, setTitle } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { coarse } from '../touch';
import { columnPicker, type ColumnPicker, type PickItem } from './column-picker';
import { builtinKeys, builtinLabel, cellText, clampWidth, columnsFor, editText, fieldLabel, fieldText, methodOf, parseValue, readPrefs, savePrefs, sortKeyOf, type Column, type ColumnPrefs } from './columns';
import { errText, setData, type BuiltinPane, type DbInternal } from './internal';
import { popMenu } from './menu';
import type { SourceEvent } from './record-source';
import { onThumbTheme, setThumb, thumbBox, thumbSrc } from './thumbs';

export const ROW_H = 64;
const OVERSCAN = 6;
const THUMB_PX = 128;

interface RowEl {
  node: HTMLElement;
  key: string;
  index: number;
  row: Row | null;
  cols: string;
  cells: Map<string, HTMLElement>;
  thumb: HTMLElement | null;
}

const MARKUP = `<div class="fc-db-table" role="grid" tabindex="0">
<div class="fc-db-scroll">
<div class="fc-db-head" role="row"></div>
<div class="fc-db-body"></div>
</div>
<p class="fc-db-table-note" hidden></p>
</div>`;

export class TableView implements BuiltinPane {
  readonly root: HTMLElement;
  protected readonly scroller: HTMLElement;
  protected readonly head: HTMLElement;
  protected readonly body: HTMLElement;
  private readonly note: HTMLElement;
  protected info: Info | null = null;
  protected prefs: ColumnPrefs = { shown: {}, widths: {}, frozen: 2 };
  protected cols: Column[] = [];
  private colSig = '';
  private readonly active = new Map<string, RowEl>();
  private readonly spare: RowEl[] = [];
  private frame = 0;
  private shown = false;
  private readonly offs: Array<() => void> = [];
  private readonly colIds = new Map<string, string>();
  private pending: { i: number; extend: boolean } | null = null;
  private editing: { uid: string; col: Column; cell: HTMLElement; input: HTMLInputElement | HTMLSelectElement; start: string } | null = null;
  private readonly pickBtn: HTMLButtonElement;
  private readonly picker: ColumnPicker;

  constructor(host: HTMLElement, protected readonly ctx: DbInternal) {
    this.root = el(MARKUP);
    host.appendChild(this.root);
    this.scroller = q(this.root, '.fc-db-scroll');
    this.head = q(this.root, '.fc-db-head');
    this.body = q(this.root, '.fc-db-body');
    this.note = q(this.root, '.fc-db-table-note');
    setAttr(this.root, 'aria-label', t('Records'));
    this.scroller.addEventListener('scroll', () => this.schedule(), { passive: true });
    new ResizeObserver(() => this.schedule()).observe(this.scroller);
    this.offs.push(ctx.source.onChange((e) => this.sourceChanged(e)));
    this.offs.push(ctx.sel.onChange((changed) => this.selectionChanged(changed)));
    this.offs.push(onThumbTheme(() => this.repaintThumbs()));
    this.pickBtn = el(`<button class="fc-icon-btn fc-db-colpick" type="button" title="${escapeHtml(t('Columns'))}" aria-label="${escapeHtml(t('Columns'))}">${icon('layers', 15)}</button>`);
    this.root.appendChild(this.pickBtn);
    this.pickBtn.addEventListener('click', () => this.openPicker());
    this.picker = columnPicker((key, on) => void this.showColumn(key, on));
    this.head.addEventListener('contextmenu', (e) => this.headMenu(e));
    this.head.addEventListener('pointerdown', (e) => {
      const handle = (e.target as HTMLElement).closest<HTMLElement>('.fc-db-resize');
      const key = handle?.closest<HTMLElement>('.fc-db-hcell')?.dataset.key;
      if (key) this.resize(e, key);
    });
    this.head.addEventListener('click', (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>('.fc-db-hcell');
      if (cell?.dataset.key && !(e.target as HTMLElement).closest('.fc-db-resize')) this.toggleSort(cell.dataset.key);
    });
    this.body.addEventListener('pointerdown', (e) => this.pointer(e));
    this.body.addEventListener('dblclick', (e) => {
      const uid = this.uidAt(e.target);
      if (!uid || (e.target as HTMLElement).closest('.fc-db-editor')) return;
      const key = (e.target as HTMLElement).closest<HTMLElement>('.fc-db-cell')?.dataset.key ?? '';
      const col = this.cols.find((c) => c.key === key);
      if (col?.editable) this.startEdit(uid, col);
      else this.ctx.openRecord(uid);
    });
    this.scroller.addEventListener('scroll', () => { if (this.editing && !coarse()) this.finishEdit(true); }, { passive: true });
  }

  show(): void {
    this.shown = true;
    this.schedule();
  }

  hide(): void { this.shown = false; }

  setDb(info: Info | null): void {
    const switched = info?.db !== this.info?.db;
    this.info = info;
    if (info && switched) this.prefs = readPrefs(info);
    if (switched) this.scroller.scrollTop = 0;
    this.columns();
    this.schedule();
  }

  setHitlist(): void { this.scroller.scrollTop = 0; this.schedule(); }

  dispose(): void { for (const off of this.offs) off(); }

  protected colId(key: string): string {
    let id = this.colIds.get(key);
    if (!id) { id = `c${this.colIds.size}`; this.colIds.set(key, id); }
    return id;
  }

  protected columns(): void {
    const info = this.info;
    this.cols = info ? columnsFor(info, this.prefs, this.ctx.source.scored) : [];
    const sig = this.cols.map((c) => `${c.key}|${c.label}|${c.align}|${c.editable}`).join('/') + `#${this.prefs.frozen}`;
    this.layoutWidths();
    if (sig === this.colSig) { this.patchSort(); return; }
    this.colSig = sig;
    patchList(this.head, this.cols, {
      key: (c) => c.key,
      create: (c) => this.headCell(c),
      update: (n, c) => this.patchHead(n, c),
    });
    for (const r of [...this.active.values(), ...this.spare]) r.cols = '';
    this.patchSort();
    this.paint();
  }

  protected layoutWidths(): void {
    let x = 0;
    this.cols.forEach((c, i) => {
      const id = this.colId(c.key);
      setStyleVar(this.root, `--${id}-w`, `${c.width}px`);
      if (i < this.prefs.frozen) setStyleVar(this.root, `--${id}-l`, `${x}px`);
      x += c.width;
    });
    setStyleVar(this.root, '--row-w', `${x}px`);
  }

  protected headCell(c: Column): HTMLElement {
    const n = el(`<div class="fc-db-hcell" role="columnheader"><span class="fc-db-hlabel"></span><span class="fc-db-sort" aria-hidden="true">${icon('chevronUp', 12)}</span><span class="fc-db-resize" aria-hidden="true"></span></div>`);
    this.patchHead(n, c);
    return n;
  }

  private resize(e: PointerEvent, key: string): void {
    const col = this.cols.find((c) => c.key === key);
    if (!col || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.target as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    const x0 = e.clientX, w0 = col.width;
    setClass(this.root, 'is-resizing', true);
    const move = (ev: PointerEvent): void => {
      const w = clampWidth(w0 + ev.clientX - x0);
      if (w === col.width) return;
      col.width = w;
      this.layoutWidths();
    };
    const up = (): void => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      setClass(this.root, 'is-resizing', false);
      if (col.width !== w0) void this.saveWidth(col);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }

  key(e: KeyboardEvent): boolean {
    if (e.altKey) return false;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'F2' && !mod) return this.editFocused();
    const src = this.ctx.source;
    if (!src.ready || !src.total) return false;
    const page = Math.max(1, Math.floor(this.scroller.clientHeight / ROW_H) - 1);
    const at = this.ctx.sel.focus ? src.indexOf(this.ctx.sel.focus) : -1;
    let next: number;
    switch (e.key) {
      case 'ArrowDown': next = at < 0 ? 0 : at + 1; break;
      case 'ArrowUp': next = at < 0 ? 0 : at - 1; break;
      case 'PageDown': next = at + page; break;
      case 'PageUp': next = at - page; break;
      case 'Home': next = 0; break;
      case 'End': next = src.total - 1; break;
      default: return false;
    }
    if (mod && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) next = e.key === 'ArrowDown' ? src.total - 1 : 0;
    this.moveTo(Math.max(0, Math.min(src.total - 1, next)), e.shiftKey);
    return true;
  }

  private moveTo(i: number, extend: boolean): void {
    this.revealIndex(i);
    const uid = this.ctx.source.uidAt(i);
    if (!uid) { this.pending = { i, extend }; return; }
    this.pending = null;
    const sel = this.ctx.sel;
    if (extend && sel.anchor) this.selectRange(sel.anchor, uid, false);
    else sel.only(uid);
  }

  private revealIndex(i: number): void {
    const top = i * ROW_H;
    const h = this.scroller.clientHeight - 34;
    const cur = this.scroller.scrollTop;
    if (top < cur) this.scroller.scrollTop = top;
    else if (top + ROW_H > cur + h) this.scroller.scrollTop = top + ROW_H - h;
  }

  reveal(uid: string): void {
    const i = this.ctx.source.indexOf(uid);
    if (i >= 0) this.revealIndex(i);
  }

  startEdit(uid: string, col: Column): void {
    const f = col.field;
    const r = this.active.get(uid);
    const cell = r?.cells.get(col.key);
    if (!f || !r?.row || !cell || this.ctx.readonly()) return;
    this.finishEdit(true);
    const value = r.row.values?.[f.name];
    if (f.type === 'boolean') {
      void this.ctx.editValue(uid, f.name, !(value === true || value === 1));
      return;
    }
    let input: HTMLInputElement | HTMLSelectElement;
    if (f.type === 'choice') {
      const sel = document.createElement('select');
      sel.appendChild(new Option('', ''));
      for (const c of f.choices ?? []) sel.appendChild(new Option(c, c));
      sel.value = typeof value === 'string' ? value : '';
      input = sel;
    } else {
      const inp = document.createElement('input');
      inp.type = f.type === 'datetime' ? 'datetime-local' : 'text';
      inp.spellcheck = false;
      inp.value = editText(f, value);
      input = inp;
    }
    input.className = 'fc-db-editor';
    setAttr(input, 'aria-label', t(`Edit ${f.label}`));
    cell.appendChild(input);
    setClass(cell, 'is-editing', true);
    this.editing = { uid, col, cell, input, start: input.value };
    (input as HTMLElement).addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); this.finishEdit(true); this.root.focus({ preventScroll: true }); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.finishEdit(false); this.root.focus({ preventScroll: true }); }
      else if (e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); this.nextEdit(e.shiftKey ? -1 : 1); }
      else e.stopPropagation();
    });
    input.addEventListener('blur', () => { if (this.editing?.input === input) this.finishEdit(true); });
    input.focus({ preventScroll: true });
    if (input instanceof HTMLInputElement && input.type === 'text') input.select();
  }

  private nextEdit(step: number): void {
    const ed = this.editing;
    if (!ed) return;
    const editable = this.cols.filter((c) => c.editable && c.field?.type !== 'boolean');
    const next = editable[editable.indexOf(ed.col) + step];
    this.finishEdit(true);
    if (next) this.startEdit(ed.uid, next);
    else this.root.focus({ preventScroll: true });
  }

  finishEdit(commit: boolean): void {
    const ed = this.editing;
    if (!ed) return;
    this.editing = null;
    const text = ed.input.value;
    ed.input.remove();
    setClass(ed.cell, 'is-editing', false);
    const f = ed.col.field!;
    if (!commit || text === ed.start) return;
    const parsed = parseValue(f, text);
    if (!parsed.ok) { toast(parsed.reason, 'error'); return; }
    setData(ed.cell.firstElementChild, fieldText(f, parsed.value));
    void this.ctx.editValue(ed.uid, f.name, parsed.value).then((ok) => {
      if (ok) return;
      const r = this.active.get(ed.uid);
      if (r) { r.row = null; this.paint(); }
    });
  }

  editFocused(): boolean {
    const uid = this.ctx.sel.focus;
    const col = this.cols.find((c) => c.editable);
    if (!uid || !col || !this.active.has(uid)) return false;
    this.startEdit(uid, col);
    return true;
  }

  private pickItems(): PickItem[] {
    const info = this.info;
    if (!info) return [];
    const builtins = builtinKeys().filter((k) => k !== 'score' || this.ctx.source.scored).map((k) => ({
      key: k, label: builtinLabel(k), shown: this.cols.some((c) => c.key === k), group: t('Built in'),
    }));
    const fields = [...info.fields].sort((a, b) => a.position - b.position).map((f) => ({ key: `f:${f.name}`, label: fieldLabel(f), shown: !f.hidden, group: t('Field') }));
    return [...builtins, ...fields];
  }

  private async showColumn(key: string, on: boolean): Promise<void> {
    const info = this.info;
    if (!info) return;
    if (!key.startsWith('f:')) {
      this.prefs.shown[key] = on;
      savePrefs(info, this.prefs);
      this.columns();
      this.picker.update(this.pickItems());
      return;
    }
    const f = info.fields.find((x) => `f:${x.name}` === key);
    if (!f) return;
    if (info.readonly) { toast(t('This database is open read-only.'), 'error'); this.picker.update(this.pickItems()); return; }
    f.hidden = !on;
    this.columns();
    this.picker.update(this.pickItems());
    try {
      await databaseApi.updateField(info.db, f.name, { hidden: !on });
    } catch (e) {
      f.hidden = on;
      this.columns();
      this.picker.update(this.pickItems());
      toast(t(`The column was not changed: ${errText(e)}`), 'error');
    }
  }

  openPicker(): void {
    if (this.picker.isOpen()) { this.picker.close(); return; }
    this.picker.open(this.pickBtn, this.pickItems());
  }

  private headMenu(e: MouseEvent): void {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('.fc-db-hcell');
    const c = this.cols.find((col) => col.key === cell?.dataset.key);
    if (!c || !this.info) return;
    e.preventDefault();
    const i = this.cols.indexOf(c);
    const q = this.ctx.source.query();
    const k = sortKeyOf(c);
    const freeze = (n: number): void => {
      if (!this.info) return;
      this.prefs.frozen = n;
      savePrefs(this.info, this.prefs);
      this.columns();
    };
    popMenu({ x: e.clientX, y: e.clientY }, [
      { label: t('Sort Ascending'), enabled: () => this.sortable(c), checked: () => q.sort === k && !q.desc, run: () => { this.ctx.source.set({ sort: k, desc: false }); this.patchSort(); } },
      { label: t('Sort Descending'), enabled: () => this.sortable(c), checked: () => q.sort === k && q.desc, run: () => { this.ctx.source.set({ sort: k, desc: true }); this.patchSort(); } },
      { label: t('Record Order'), enabled: () => q.sort !== null, run: () => { this.ctx.source.set({ sort: null, desc: false }); this.patchSort(); } },
      '-',
      { label: t('Freeze Columns Up to Here'), checked: () => this.prefs.frozen === i + 1, run: () => freeze(i + 1) },
      { label: t('Unfreeze Columns'), enabled: () => this.prefs.frozen > 0, run: () => freeze(0) },
      '-',
      { label: t('Hide Column'), run: () => void this.showColumn(c.key, false) },
      { label: t('Columns...'), icon: 'layers', run: () => this.openPicker() },
    ]);
  }

  private async saveWidth(col: Column): Promise<void> {
    const info = this.info;
    if (!info) return;
    if (col.kind === 'field' && col.field && !info.readonly) {
      col.field.width = col.width;
      try {
        await databaseApi.updateField(info.db, col.field.name, { width: col.width });
      } catch (e) {
        toast(t(`The column width was not saved: ${errText(e)}`), 'error');
      }
      return;
    }
    this.prefs.widths[col.key] = col.width;
    savePrefs(info, this.prefs);
  }

  protected sortable(c: Column): boolean { return c.key !== 'structure'; }

  protected toggleSort(key: string): void {
    const c = this.cols.find((col) => col.key === key);
    if (!c || !this.sortable(c)) return;
    const q = this.ctx.source.query();
    const k = sortKeyOf(c);
    if (q.sort !== k) this.ctx.source.set({ sort: k, desc: false });
    else if (!q.desc) this.ctx.source.set({ desc: true });
    else this.ctx.source.set({ sort: null, desc: false });
    this.patchSort();
  }

  protected patchSort(): void {
    const q = this.ctx.source.query();
    for (const n of Array.from(this.head.children) as HTMLElement[]) {
      const c = this.cols.find((col) => col.key === n.dataset.key);
      const on = !!c && q.sort === sortKeyOf(c);
      setClass(n, 'is-sorted', on);
      setClass(n, 'is-desc', on && q.desc);
      setClass(n, 'is-sortable', !!c && this.sortable(c));
      setAttr(n, 'aria-sort', on ? (q.desc ? 'descending' : 'ascending') : 'none');
    }
  }

  protected patchHead(n: HTMLElement, c: Column): void {
    const i = this.cols.indexOf(c);
    const id = this.colId(c.key);
    n.style.width = `var(--${id}-w)`;
    n.style.left = i < this.prefs.frozen ? `var(--${id}-l)` : '';
    setClass(n, 'is-frozen', i < this.prefs.frozen);
    setClass(n, 'is-last-frozen', i === this.prefs.frozen - 1);
    setAttr(n, 'data-align', c.align);
    setText(n.querySelector('.fc-db-hlabel'), c.label);
    setTitle(n, methodOf(c) ?? c.label);
  }

  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.paint(); });
  }

  private sourceChanged(e: SourceEvent): void {
    if (e.reset) this.scroller.scrollTop = 0;
    if (this.info && this.cols.some((c) => c.key === 'score') !== this.ctx.source.scored) this.columns();
    if (e.reset) this.pending = null;
    const p = this.pending;
    if (p && this.ctx.source.uidAt(p.i)) this.moveTo(p.i, p.extend);
    this.schedule();
  }

  protected range(): { from: number; to: number } {
    const total = this.ctx.source.total;
    const top = this.scroller.scrollTop;
    const h = this.scroller.clientHeight || 600;
    const from = Math.max(0, Math.floor(top / ROW_H) - OVERSCAN);
    const to = Math.min(this.ctx.source.ready ? total : Math.ceil(h / ROW_H), Math.ceil((top + h) / ROW_H) + OVERSCAN);
    return { from, to: Math.max(from, to) };
  }

  protected paint(): void {
    if (!this.shown || !this.info) return;
    const src = this.ctx.source;
    setStyleVar(this.body, 'height', `${(src.ready ? src.total : 0) * ROW_H}px`);
    this.paintNote();
    const { from, to } = this.range();
    src.ensure(from, to);
    const want = new Map<string, { i: number; row: Row | null }>();
    for (let i = from; i < to; i++) {
      const row = src.rowAt(i) ?? null;
      const key = row && !want.has(row.uid) ? row.uid : `~${i}`;
      want.set(key, { i, row: key.startsWith('~') ? null : row });
    }
    const typed = coarse() && this.editing ? this.active.get(this.editing.uid) : undefined;
    if (typed?.row && !want.has(typed.key) && src.rowAt(typed.index)?.uid === typed.key) want.set(typed.key, { i: typed.index, row: typed.row });
    const free: RowEl[] = [];
    for (const [k, r] of this.active) if (!want.has(k)) { free.push(r); this.active.delete(k); }
    for (const [k, w] of want) {
      let r = this.active.get(k);
      if (!r) {
        r = free.pop() ?? this.spare.pop() ?? this.makeRow();
        r.key = k;
        r.node.dataset.key = k;
        this.active.set(k, r);
      }
      this.bind(r, w.i, w.row);
    }
    for (const r of free) {
      setHidden(r.node, true);
      r.index = -1;
      this.spare.push(r);
    }
  }

  private paintNote(): void {
    const src = this.ctx.source;
    const text = src.error ? t(`The records could not be read: ${src.error}`) : src.ready && src.total === 0
      ? (this.ctx.hitlist() !== null ? t('No records in this hit list.') : t('No records yet. Add a structure from a drawing, or import a file.'))
      : '';
    setText(this.note, text);
    setHidden(this.note, !text);
  }

  private makeRow(): RowEl {
    const node = el('<div class="fc-db-row" role="row" hidden></div>');
    this.body.appendChild(node);
    return { node, key: '', index: -1, row: null, cols: '', cells: new Map(), thumb: null };
  }

  private bind(r: RowEl, i: number, row: Row | null): void {
    setHidden(r.node, false);
    if (r.index !== i) {
      r.index = i;
      r.node.style.transform = `translateY(${i * ROW_H}px)`;
      setAttr(r.node, 'aria-rowindex', String(i + 2));
    }
    if (r.cols !== this.colSig) {
      this.buildCells(r);
      r.cols = this.colSig;
      r.row = null;
    }
    setClass(r.node, 'is-loading', !row);
    setClass(r.node, 'is-stale', !!row && this.ctx.source.isStale(i));
    if (row !== r.row) {
      r.row = row;
      this.fill(r, row);
    }
    this.mark(r);
  }

  private buildCells(r: RowEl): void {
    patchList(r.node, this.cols, {
      key: (c) => c.key,
      create: (c) => {
        const cell = el('<div class="fc-db-cell" role="gridcell" translate="no"></div>');
        if (c.key === 'structure') cell.appendChild(thumbBox('is-row'));
        else cell.appendChild(el('<span class="fc-db-text"></span>'));
        return cell;
      },
      update: () => undefined,
    });
    r.cells.clear();
    r.thumb = null;
    this.cols.forEach((c, i) => {
      const cell = r.node.querySelector<HTMLElement>(`:scope > [data-key="${CSS.escape(c.key)}"]`)!;
      const id = this.colId(c.key);
      cell.style.width = `var(--${id}-w)`;
      cell.style.left = i < this.prefs.frozen ? `var(--${id}-l)` : '';
      setClass(cell, 'is-frozen', i < this.prefs.frozen);
      setClass(cell, 'is-last-frozen', i === this.prefs.frozen - 1);
      setAttr(cell, 'data-align', c.align);
      r.cells.set(c.key, cell);
      if (c.key === 'structure') r.thumb = cell.firstElementChild as HTMLElement;
    });
  }

  private fill(r: RowEl, row: Row | null): void {
    const db = this.info?.db;
    for (const c of this.cols) {
      const cell = r.cells.get(c.key);
      if (!cell) continue;
      if (c.key === 'structure') {
        setThumb(r.thumb!, row && db ? thumbSrc(db, row.uid, THUMB_PX, row.modified) : null);
        continue;
      }
      const text = row ? cellText(row, c) : '';
      setData(cell.firstElementChild, text);
      setAttr(cell, 'title', text.length > 12 ? text : null);
    }
  }

  private repaintThumbs(): void {
    for (const r of this.active.values()) if (r.thumb) r.row = null;
    this.paint();
  }

  protected mark(r: RowEl): void {
    const uid = r.row?.uid ?? '';
    const sel = this.ctx.sel;
    setClass(r.node, 'is-selected', !!uid && sel.has(uid));
    setClass(r.node, 'is-focus', !!uid && sel.focus === uid);
    setAttr(r.node, 'aria-selected', uid && sel.has(uid) ? 'true' : 'false');
  }

  private selectionChanged(changed: ReadonlySet<string>): void {
    for (const uid of changed) {
      const r = this.active.get(uid);
      if (r) this.mark(r);
    }
  }

  protected uidAt(target: EventTarget | null): string | null {
    const node = (target as HTMLElement | null)?.closest<HTMLElement>('.fc-db-row');
    const key = node?.dataset.key ?? '';
    return key && !key.startsWith('~') ? key : null;
  }

  protected rowEl(uid: string): RowEl | undefined { return this.active.get(uid); }

  private pointer(e: PointerEvent): void {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.fc-db-editor')) return;
    const uid = this.uidAt(e.target);
    if (!uid) return;
    const sel = this.ctx.sel;
    const additive = e.metaKey || e.ctrlKey;
    if (e.shiftKey && sel.anchor) this.selectRange(sel.anchor, uid, additive);
    else if (additive) sel.toggle(uid);
    else if (!(sel.has(uid) && sel.size > 1 && e.detail > 1)) sel.only(uid);
    this.root.focus({ preventScroll: true });
  }

  protected selectRange(fromUid: string, toUid: string, additive: boolean): void {
    const src = this.ctx.source;
    const a = src.indexOf(fromUid), b = src.indexOf(toUid);
    if (a < 0 || b < 0) { this.ctx.sel.only(toUid); return; }
    const uids: string[] = [];
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
      const u = src.uidAt(i);
      if (u) uids.push(u);
    }
    this.ctx.sel.range(uids, toUid, additive);
  }
}
