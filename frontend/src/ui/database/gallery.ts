import type { Info, Row } from '../../engine/database-api';
import { t } from '../../i18n';
import { el, escapeHtml, q, setAttr, setClass, setHidden, setStyleVar, setText, setValue } from '../dom';
import { builtinKeys, builtinLabel, builtinValue, fieldLabel, fieldText } from './columns';
import type { BuiltinPane, DbInternal } from './internal';
import type { SourceEvent } from './record-source';
import { setData } from './internal';
import { onThumbTheme, setThumb, thumbBox, thumbSrc } from './thumbs';

const TILE_W = 184;
const TILE_H = 212;
const GAP = 12;
const PAD = 16;
const OVERSCAN = 2;
const THUMB_PX = 256;

interface Tile { node: HTMLElement; key: string; index: number; row: Row | null; caps: string; thumb: HTMLElement; c1: HTMLElement; c2: HTMLElement }

const captionKey = (info: Info): string => `formchem.db.captions:${info.path || info.db}`;

export class GalleryView implements BuiltinPane {
  readonly root: HTMLElement;
  private readonly scroller: HTMLElement;
  private readonly body: HTMLElement;
  private readonly note: HTMLElement;
  private readonly cap1: HTMLSelectElement;
  private readonly cap2: HTMLSelectElement;
  private info: Info | null = null;
  private captions: [string, string] = ['number', 'formula'];
  private readonly active = new Map<string, Tile>();
  private readonly spare: Tile[] = [];
  private cols = 1;
  private left = PAD;
  private frame = 0;
  private shown = false;
  private pending: { i: number; extend: boolean } | null = null;

  constructor(host: HTMLElement, private readonly ctx: DbInternal) {
    const label = (s: string): string => escapeHtml(t(s));
    this.root = el(`<div class="fc-db-gallery" role="grid" tabindex="0" aria-label="${label('Records')}">
<div class="fc-db-gallery-bar"><label class="fc-db-cap">${label('First caption')}<select class="fc-input" data-cap="0"></select></label><label class="fc-db-cap">${label('Second caption')}<select class="fc-input" data-cap="1"></select></label></div>
<div class="fc-db-gallery-scroll"><div class="fc-db-gallery-body"></div></div>
<p class="fc-db-table-note" hidden></p>
</div>`);
    host.appendChild(this.root);
    this.scroller = q(this.root, '.fc-db-gallery-scroll');
    this.body = q(this.root, '.fc-db-gallery-body');
    this.note = q(this.root, '.fc-db-table-note');
    this.cap1 = q<HTMLSelectElement>(this.root, '[data-cap="0"]');
    this.cap2 = q<HTMLSelectElement>(this.root, '[data-cap="1"]');
    for (const s of [this.cap1, this.cap2]) s.addEventListener('change', () => this.setCaptions([this.cap1.value, this.cap2.value]));
    this.scroller.addEventListener('scroll', () => this.schedule(), { passive: true });
    new ResizeObserver(() => this.schedule()).observe(this.scroller);
    ctx.source.onChange((e) => this.sourceChanged(e));
    ctx.sel.onChange((changed) => { for (const uid of changed) { const tile = this.active.get(uid); if (tile) this.mark(tile); } });
    onThumbTheme(() => { for (const tile of this.active.values()) tile.row = null; this.paint(); });
    this.body.addEventListener('pointerdown', (e) => this.pointer(e));
    this.body.addEventListener('dblclick', (e) => { const uid = this.uidAt(e.target); if (uid) ctx.openRecord(uid); });
  }

  show(): void { this.shown = true; this.schedule(); }
  hide(): void { this.shown = false; }

  setDb(info: Info | null): void {
    const switched = info?.db !== this.info?.db;
    this.info = info;
    if (info && switched) {
      this.scroller.scrollTop = 0;
      try {
        const saved = JSON.parse(localStorage.getItem(captionKey(info)) ?? 'null') as [string, string] | null;
        this.captions = Array.isArray(saved) && saved.length === 2 ? saved : ['number', 'formula'];
      } catch {
        this.captions = ['number', 'formula'];
      }
    }
    this.fillCaptionChoices();
    for (const tile of this.active.values()) tile.caps = '';
    this.schedule();
  }

  setHitlist(): void { this.scroller.scrollTop = 0; this.schedule(); }

  private options(): Array<[string, string]> {
    const out: Array<[string, string]> = [['', t('None')]];
    for (const k of builtinKeys()) if (k !== 'structure') out.push([k, builtinLabel(k)]);
    for (const f of [...(this.info?.fields ?? [])].sort((a, b) => a.position - b.position)) out.push([`f:${f.name}`, fieldLabel(f)]);
    return out;
  }

  private fillCaptionChoices(): void {
    const opts = this.options();
    const sig = opts.map((o) => o.join('=')).join('|');
    for (const [i, s] of [this.cap1, this.cap2].entries()) {
      if (s.dataset.sig !== sig) {
        s.dataset.sig = sig;
        s.replaceChildren(...opts.map(([v, l]) => new Option(l, v)));
      }
      setValue(s, opts.some(([v]) => v === this.captions[i]) ? this.captions[i] : '');
    }
  }

  private setCaptions(next: [string, string]): void {
    this.captions = next;
    if (this.info) try { localStorage.setItem(captionKey(this.info), JSON.stringify(next)); } catch { void 0; }
    for (const tile of this.active.values()) tile.caps = '';
    this.paint();
  }

  private caption(row: Row, key: string): string {
    if (!key) return '';
    if (!key.startsWith('f:')) return builtinValue(row, key);
    const f = this.info?.fields.find((x) => `f:${x.name}` === key);
    return f ? fieldText(f, row.values?.[f.name]) : '';
  }

  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.paint(); });
  }

  private sourceChanged(e: SourceEvent): void {
    if (e.reset) { this.scroller.scrollTop = 0; this.pending = null; }
    const p = this.pending;
    if (p && this.ctx.source.uidAt(p.i)) this.moveTo(p.i, p.extend);
    this.schedule();
  }

  private paint(): void {
    if (!this.shown || !this.info) return;
    const src = this.ctx.source;
    const w = this.scroller.clientWidth || 800;
    const cols = Math.max(1, Math.floor((w - PAD * 2 + GAP) / (TILE_W + GAP)));
    const left = Math.max(PAD, Math.floor((w - cols * (TILE_W + GAP) + GAP) / 2));
    const moved = cols !== this.cols || left !== this.left;
    this.cols = cols;
    this.left = left;
    const rows = Math.ceil((src.ready ? src.total : 0) / cols);
    setStyleVar(this.body, 'height', `${rows ? PAD * 2 + rows * (TILE_H + GAP) - GAP : 0}px`);
    const text = src.error ? t(`The records could not be read: ${src.error}`) : src.ready && src.total === 0 ? t('No records to show.') : '';
    setText(this.note, text);
    setHidden(this.note, !text);
    const top = this.scroller.scrollTop, h = this.scroller.clientHeight || 600;
    const r0 = Math.max(0, Math.floor((top - PAD) / (TILE_H + GAP)) - OVERSCAN);
    const r1 = Math.ceil((top + h) / (TILE_H + GAP)) + OVERSCAN;
    const from = r0 * cols;
    const to = Math.min(src.ready ? src.total : cols * 3, r1 * cols);
    src.ensure(from, to);
    const want = new Map<string, { i: number; row: Row | null }>();
    for (let i = from; i < to; i++) {
      const row = src.rowAt(i) ?? null;
      const key = row && !want.has(row.uid) ? row.uid : `~${i}`;
      want.set(key, { i, row: key.startsWith('~') ? null : row });
    }
    const free: Tile[] = [];
    for (const [k, tile] of this.active) if (!want.has(k)) { free.push(tile); this.active.delete(k); }
    const caps = this.captions.join('|');
    for (const [k, w2] of want) {
      let tile = this.active.get(k);
      if (!tile) {
        tile = free.pop() ?? this.spare.pop() ?? this.makeTile();
        tile.key = k;
        tile.node.dataset.key = k;
        this.active.set(k, tile);
      }
      setHidden(tile.node, false);
      if (tile.index !== w2.i || moved) {
        tile.index = w2.i;
        const x = left + (w2.i % cols) * (TILE_W + GAP), y = PAD + Math.floor(w2.i / cols) * (TILE_H + GAP);
        tile.node.style.transform = `translate(${x}px, ${y}px)`;
      }
      setClass(tile.node, 'is-loading', !w2.row);
      if (w2.row !== tile.row || tile.caps !== caps) {
        tile.row = w2.row;
        tile.caps = caps;
        const db = this.info.db;
        setThumb(tile.thumb, w2.row ? thumbSrc(db, w2.row.uid, THUMB_PX, w2.row.modified) : null);
        setData(tile.c1, w2.row ? this.caption(w2.row, this.captions[0]) : '');
        setData(tile.c2, w2.row ? this.caption(w2.row, this.captions[1]) : '');
        setAttr(tile.node, 'aria-label', w2.row ? t(`Record ${w2.row.number}`) : t('Loading'));
      }
      this.mark(tile);
    }
    for (const tile of free) { setHidden(tile.node, true); tile.index = -1; this.spare.push(tile); }
  }

  private makeTile(): Tile {
    const node = el('<div class="fc-db-tile" role="gridcell" hidden><span class="fc-db-tile-cap is-first" translate="no"></span><span class="fc-db-tile-cap is-second" translate="no"></span></div>');
    const thumb = thumbBox('is-tile');
    node.prepend(thumb);
    this.body.appendChild(node);
    return { node, key: '', index: -1, row: null, caps: '', thumb, c1: q(node, '.is-first'), c2: q(node, '.is-second') };
  }

  private mark(tile: Tile): void {
    const uid = tile.row?.uid ?? '';
    setClass(tile.node, 'is-selected', !!uid && this.ctx.sel.has(uid));
    setClass(tile.node, 'is-focus', !!uid && this.ctx.sel.focus === uid);
    setAttr(tile.node, 'aria-selected', uid && this.ctx.sel.has(uid) ? 'true' : 'false');
  }

  private uidAt(target: EventTarget | null): string | null {
    const key = (target as HTMLElement | null)?.closest<HTMLElement>('.fc-db-tile')?.dataset.key ?? '';
    return key && !key.startsWith('~') ? key : null;
  }

  private pointer(e: PointerEvent): void {
    if (e.button !== 0) return;
    const uid = this.uidAt(e.target);
    if (!uid) return;
    const sel = this.ctx.sel;
    const additive = e.metaKey || e.ctrlKey;
    if (e.shiftKey && sel.anchor) this.selectRange(sel.anchor, uid, additive);
    else if (additive) sel.toggle(uid);
    else sel.only(uid);
    this.root.focus({ preventScroll: true });
  }

  private selectRange(fromUid: string, toUid: string, additive: boolean): void {
    const src = this.ctx.source;
    const a = src.indexOf(fromUid), b = src.indexOf(toUid);
    if (a < 0 || b < 0) { this.ctx.sel.only(toUid); return; }
    const uids: string[] = [];
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) { const u = src.uidAt(i); if (u) uids.push(u); }
    this.ctx.sel.range(uids, toUid, additive);
  }

  key(e: KeyboardEvent): boolean {
    if (e.altKey || e.metaKey || e.ctrlKey) return false;
    const src = this.ctx.source;
    if (!src.ready || !src.total) return false;
    const at = this.ctx.sel.focus ? src.indexOf(this.ctx.sel.focus) : -1;
    const pageRows = Math.max(1, Math.floor(this.scroller.clientHeight / (TILE_H + GAP)));
    let next: number;
    switch (e.key) {
      case 'ArrowRight': next = at + 1; break;
      case 'ArrowLeft': next = at - 1; break;
      case 'ArrowDown': next = at < 0 ? 0 : at + this.cols; break;
      case 'ArrowUp': next = at < 0 ? 0 : at - this.cols; break;
      case 'PageDown': next = at + this.cols * pageRows; break;
      case 'PageUp': next = at - this.cols * pageRows; break;
      case 'Home': next = 0; break;
      case 'End': next = src.total - 1; break;
      default: return false;
    }
    this.moveTo(Math.max(0, Math.min(src.total - 1, next)), e.shiftKey);
    return true;
  }

  private moveTo(i: number, extend: boolean): void {
    this.revealIndex(i);
    const uid = this.ctx.source.uidAt(i);
    if (!uid) { this.pending = { i, extend }; this.schedule(); return; }
    this.pending = null;
    const sel = this.ctx.sel;
    if (extend && sel.anchor) this.selectRange(sel.anchor, uid, false);
    else sel.only(uid);
  }

  private revealIndex(i: number): void {
    const y = PAD + Math.floor(i / this.cols) * (TILE_H + GAP);
    const h = this.scroller.clientHeight, cur = this.scroller.scrollTop;
    if (y < cur) this.scroller.scrollTop = y - PAD;
    else if (y + TILE_H > cur + h) this.scroller.scrollTop = y + TILE_H + PAD - h;
  }

  reveal(uid: string): void {
    const i = this.ctx.source.indexOf(uid);
    if (i >= 0) this.revealIndex(i);
  }
}
