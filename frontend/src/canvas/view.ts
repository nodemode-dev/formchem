import type { SelectionHooks } from '../engine/client';
import type { DocEvent, DocumentClient } from '../engine/client-api';
import { bondBetween, emptyDocument, neighbours, newId, type Atom, type FormChemDocument, type Fragment, type Id, type Page, type Point, type Style } from '../engine/model';
import { atomPath, bondPath, objectPath, pagePath, type Op } from '../engine/ops';
import { t } from '../i18n';
import { contextMenuOpen } from '../ui/context-menu';
import { el, isMac, overlayRoot, q, setClass, setHidden, setText } from '../ui/dom';
import { menuBarOpen, modalOpen } from '../ui/menu';
import { coarse, noteFinger, reach, slop } from '../ui/touch';
import { furnitureOf, FURNITURE_FAMILY, FURNITURE_SIZE } from '../ui/page-furniture';
import { openCanvasMenu } from './context';
import { onGridChange, resolveGrid } from './grid';
import { GridLayer } from './grid-layer';
import { fmt } from './render/geom';
import { hitExists, hitTest, NO_HIT, objectBounds, sameHit, styleFor, visibleOrder, type Box } from './hit';
import { EMPTY_SELECTION, isEmpty, prune, sameSelection, selectAllOnPage } from './selection';
import { TextEditor, type TextEditOptions } from './text-editor';
import { objectHandles } from './tools/handles';
import { scaleHandles } from './tools/scale';
import type { Band, Hit, RenderDisplay, Renderer, Selection, Tool, ToolContext, ToolDef, ToolPointer, Viewport } from './types';

export const PT_PX = 96 / 72;
export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 64;
const ZOOM_STEPS = [5, 10, 25, 33.3, 50, 66.7, 75, 100, 125, 150, 200, 300, 400, 600, 800, 1200, 1600, 2400, 3200, 4800];
const FIT_PAD = 28;
const KEEP_VISIBLE = 48;
const WHEEL_ZOOM = 0.006;
const CLICK_MS = 420;
const CLICK_PX = 5;
const HANDLE_STEM = 24;
const OBJECT_HANDLE_PX = 7;
const TOUCH_HANDLE_PX = 11;
const OBJECT_HANDLE_TOOLS = new Set(['select', 'lasso']);
const REVEAL_PAD = 24;
const READOUT_OFFSET = { x: 16, y: 18 };

export type { Band };

export interface Insets { top: number; right: number; bottom: number; left: number }

export interface Readout { percent?: number; bond?: number | null }

export interface ViewToolContext extends ToolContext {
  readonly view: CanvasView;
  band(b: Band | null): void;
  readout(r: Readout | null, at?: Point): void;
}

export interface ViewPointer extends ToolPointer { clicks: number; pointerType: string }

export interface CanvasViewOptions {
  client?: DocumentClient | null;
  renderer: Renderer;
  tools: readonly ToolDef[];
  defaultTool?: string;
}

export type ViewEvent = 'viewport' | 'tool' | 'selection' | 'hover' | 'client' | 'page';

interface Gesture {
  id: number;
  kind: 'tool' | 'pan';
  button: number;
  sx: number;
  sy: number;
  vx: number;
  vy: number;
}

class HandTool implements Tool {
  readonly id = 'hand';
  readonly cursor = 'grab';
  private start: { sx: number; sy: number; vx: number; vy: number } | null = null;

  down(ctx: ToolContext, p: ToolPointer): void {
    const v = ctx.viewport();
    this.start = { sx: p.screen[0], sy: p.screen[1], vx: v.x, vy: v.y };
    ctx.setCursor('grabbing');
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    if (!s || p.button < 0) return;
    ctx.setViewport({ x: s.vx + p.screen[0] - s.sx, y: s.vy + p.screen[1] - s.sy, zoom: ctx.viewport().zoom });
  }

  up(ctx: ToolContext): void {
    this.start = null;
    ctx.setCursor(this.cursor);
  }

  deactivate(): void { this.start = null; }
}

class ZoomTool implements Tool {
  readonly id = 'zoom';
  readonly cursor = 'zoom-in';
  private start: { doc: Point; sx: number; sy: number } | null = null;
  private dragged = false;

  down(_ctx: ToolContext, p: ToolPointer): void {
    this.start = { doc: p.doc, sx: p.screen[0], sy: p.screen[1] };
    this.dragged = false;
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    if (!s || p.button < 0) {
      ctx.setCursor(p.alt ? 'zoom-out' : 'zoom-in');
      return;
    }
    if (!this.dragged && Math.hypot(p.screen[0] - s.sx, p.screen[1] - s.sy) < CLICK_PX) return;
    this.dragged = true;
    (ctx as ViewToolContext).band({ kind: 'rect', a: s.doc, b: p.doc });
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    this.start = null;
    if (!s) return;
    const view = (ctx as ViewToolContext).view;
    view.setBand(null);
    if (this.dragged) {
      const x = Math.min(s.doc[0], p.doc[0]), y = Math.min(s.doc[1], p.doc[1]);
      const w = Math.abs(p.doc[0] - s.doc[0]), h = Math.abs(p.doc[1] - s.doc[1]);
      if (w > 0 && h > 0) view.zoomFit({ x, y, w, h });
      return;
    }
    const z = ctx.viewport().zoom;
    view.zoomAt(p.alt ? z / 2 : z * 2, p.screen[0], p.screen[1]);
  }

  deactivate(ctx: ToolContext): void {
    this.start = null;
    (ctx as ViewToolContext).band(null);
  }
}

export function viewTools(): ToolDef[] {
  return [
    { id: 'hand', label: 'Hand', icon: 'hand', group: 'hand', keys: ['H'], create: () => new HandTool() },
    { id: 'zoom', label: 'Zoom', icon: 'zoomIn', group: 'zoom', keys: ['Z'], create: () => new ZoomTool() },
  ];
}

const isTyping = (n: EventTarget | null): boolean =>
  n instanceof HTMLInputElement || n instanceof HTMLTextAreaElement || n instanceof HTMLSelectElement || (n instanceof HTMLElement && n.isContentEditable);

const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number.isFinite(z) ? z : 1));

const SVG_NS = 'http://www.w3.org/2000/svg';

type SelectionAware = DocumentClient & { setSelectionHooks?: (h: SelectionHooks | null) => void };

const isSelection = (s: unknown): s is Selection =>
  !!s && typeof s === 'object' && ['atoms', 'bonds', 'objects'].every((k) => (s as Record<string, unknown>)[k] instanceof Set);

const FURNITURE_CSS = 'style="position:absolute;left:0;right:0;text-align:center;line-height:1;white-space:pre;overflow:hidden;pointer-events:none;transform:translateY(-50%)"';

const ARROW_DIRS: Record<string, number> = { ArrowRight: 0, ArrowUp: 90, ArrowLeft: 180, ArrowDown: 270 };

const angleOf = (from: { x: number; y: number }, to: { x: number; y: number }): number =>
  ((Math.atan2(-(to.y - from.y), to.x - from.x) * 180) / Math.PI + 360) % 360;

const angDiff = (a: number, b: number): number => Math.abs((((a - b) % 360) + 540) % 360 - 180);

export class CanvasView {
  readonly root: HTMLElement;
  readonly svg: SVGSVGElement;
  readonly renderer: Renderer;
  readonly editor: TextEditor;
  private readonly paper: HTMLElement;
  private readonly headerEl: HTMLElement;
  private readonly footerEl: HTMLElement;
  private furnished = '';
  private readonly grid: GridLayer;
  private readonly overlay: SVGSVGElement;
  private readonly bandPath: SVGPathElement;
  private readonly cursorPath: SVGPathElement;
  private readonly handlePath: SVGPathElement;
  private readonly framePath: SVGPathElement;
  private readonly readoutEl: HTMLElement;
  private readonly live: HTMLElement;
  private readonly docLayers: SVGGElement[] = [];
  private insets_: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private kcursor: Hit | null = null;
  private growArmed = false;
  private readonly defs = new Map<string, ToolDef>();
  private readonly instances = new Map<string, Tool>();
  private readonly lastInGroup = new Map<string, string>();
  private readonly listeners = new Map<ViewEvent, Set<() => void>>();
  private readonly ctx: ViewToolContext;
  private readonly off: Array<() => void> = [];
  private doc_: DocumentClient | null = null;
  private offClient: (() => void) | null = null;
  private pageId: Id | null = null;
  private drawnPage: Id | null | undefined = undefined;
  private display_: RenderDisplay | undefined = undefined;
  private vp: Viewport = { x: 0, y: 0, zoom: PT_PX };
  private size = { w: 0, h: 0 };
  private fitted = false;
  private sel: Selection = EMPTY_SELECTION;
  private hov: Hit = NO_HIT;
  private toolId = '';
  private tool_: Tool | null = null;
  private activated = false;
  private gesture: Gesture | null = null;
  private spaceHeld = false;
  private inside = false;
  private toolCursor = 'default';
  private shownCursor = '';
  private band_: Band | null = null;
  private raf = 0;
  private renderDirty = true;
  private viewDirty = true;
  private placed = '';
  private blank: FormChemDocument | null = null;
  private lastDown = { t: 0, x: 0, y: 0, n: 0 };
  private readonly touches = new Map<number, Point>();
  private pinch: { d: number; doc: Point; zoom: number } | null = null;
  private typingShift = 0;

  constructor(host: HTMLElement, opts: CanvasViewOptions) {
    this.renderer = opts.renderer;
    this.root = el(`<div class="fc-canvas" tabindex="0" role="application" aria-roledescription="${t('drawing canvas')}" aria-label="${t('Drawing')}"><div class="fc-canvas-paper" aria-hidden="true"></div></div>`);
    this.paper = q(this.root, '.fc-canvas-paper');
    this.grid = new GridLayer(this.paper);
    this.headerEl = el(`<div class="fc-page-header" ${FURNITURE_CSS} hidden></div>`);
    this.footerEl = el(`<div class="fc-page-footer" ${FURNITURE_CSS} hidden></div>`);
    this.paper.append(this.headerEl, this.footerEl);
    this.svg =document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('class', 'fc-canvas-svg');
    this.svg.setAttribute('aria-hidden', 'true');
    this.overlay = document.createElementNS(SVG_NS, 'svg');
    this.overlay.setAttribute('class', 'fc-canvas-overlay');
    this.overlay.setAttribute('aria-hidden', 'true');
    this.bandPath = document.createElementNS(SVG_NS, 'path');
    this.bandPath.setAttribute('class', 'fc-canvas-band');
    this.cursorPath = document.createElementNS(SVG_NS, 'path');
    this.cursorPath.setAttribute('class', 'fc-canvas-keycursor');
    this.handlePath = document.createElementNS(SVG_NS, 'path');
    this.handlePath.setAttribute('class', 'fc-canvas-handle');
    this.framePath = document.createElementNS(SVG_NS, 'path');
    this.framePath.setAttribute('class', 'fc-canvas-frame');
    this.overlay.append(this.cursorPath, this.framePath, this.handlePath, this.bandPath);
    this.readoutEl = el('<div class="fc-scale-readout" aria-hidden="true" hidden><span class="fc-scale-readout-k"></span><span class="fc-scale-readout-bond"></span></div>');
    overlayRoot().appendChild(this.readoutEl);
    this.live = el('<div class="fc-canvas-live" aria-live="polite" aria-atomic="true"></div>');
    this.root.append(this.svg, this.overlay, this.live);
    host.classList.add('has-canvas');
    host.appendChild(this.root);
    this.renderer.mount(this.svg);

    const view = this;
    this.ctx = {
      view,
      get client(): DocumentClient { return view.requireClient(); },
      page: () => view.page()?.id ?? view.requireClient().view.pages[0].id,
      style: () => view.style(),
      hitTest: (p, o) => view.hitTest(p, o),
      selection: () => view.sel,
      setSelection: (s) => view.setSelection(s),
      setHover: (h) => view.setHover(h),
      setCursor: (c) => view.setCursor(c),
      viewport: () => view.viewport(),
      setViewport: (v) => view.setViewport(v),
      labelBox: (f, a) => view.renderer.labelBox(f, a),
      editText: (at, initial, done) => view.editText(at, initial, done),
      setTool: (id) => { view.setTool(id); },
      band: (b) => view.setBand(b),
      readout: (r, at) => view.setReadout(r, at),
    };

    this.editor = new TextEditor({
      toClient: (p) => this.toClient(p),
      zoom: () => this.vp.zoom,
      fontSize: () => this.style().label_font.size,
      fontFamily: () => this.style().label_font.family,
      onViewport: (fn) => this.on('viewport', fn),
      restoreFocus: () => this.root.focus({ preventScroll: true }),
    });

    for (const d of opts.tools) this.defs.set(d.id, d);
    for (const d of viewTools()) if (!this.defs.has(d.id)) this.defs.set(d.id, d);
    this.listen();
    this.setClient(opts.client ?? null);
    const first = opts.defaultTool && this.defs.has(opts.defaultTool) ? opts.defaultTool : opts.tools[0]?.id;
    if (first) this.setTool(first);
  }

  get client(): DocumentClient | null { return this.doc_; }

  get context(): ViewToolContext { return this.ctx; }

  setDisplay(d: RenderDisplay): void {
    const was = this.display_;
    if (was && (Object.keys(d) as Array<keyof RenderDisplay>).every((k) => d[k] === was[k])) return;
    this.display_ = { ...d };
    this.renderDirty = true;
    this.invalidate();
  }

  private requireClient(): DocumentClient {
    if (!this.doc_) throw new Error('canvas: no document is open');
    return this.doc_;
  }

  get doc(): FormChemDocument {
    if (this.doc_) return this.doc_.view;
    return (this.blank ??= emptyDocument());
  }

  setClient(client: DocumentClient | null): void {
    if (client === this.doc_) return;
    this.cancelGesture();
    this.editor.cancel();
    if (this.activated) this.tool_?.deactivate?.(this.ctx);
    this.activated = false;
    this.offClient?.();
    this.offClient = null;
    (this.doc_ as SelectionAware | null)?.setSelectionHooks?.(null);
    this.doc_ = client;
    (client as SelectionAware | null)?.setSelectionHooks?.({
      read: () => this.sel,
      restore: (s) => { if (this.doc_ === client && isSelection(s)) this.setSelection(prune(this.doc, s)); },
    });
    this.pageId = client?.view.pages[0]?.id ?? null;
    this.sel = EMPTY_SELECTION;
    this.hov = NO_HIT;
    this.fitted = false;
    if (client) {
      this.offClient = client.on((e) => this.onDoc(e));
      this.activate();
    }
    this.fitIfReady();
    this.viewDirty = this.renderDirty = true;
    this.invalidate();
    this.emit('client');
    this.emit('selection');
    this.emit('hover');
  }

  private onDoc(e: DocEvent): void {
    if (e.type === 'saved') { this.viewDirty = true; this.invalidate(); return; }
    if (e.type === 'dirty' || e.type === 'rejected') return;
    if (e.type === 'tx' || e.type === 'reset') {
      const doc = this.doc;
      if (!this.pageId || !doc.pages.some((p) => p.id === this.pageId)) {
        this.pageId = doc.pages[0]?.id ?? null;
        this.emit('page');
      }
      const s = prune(doc, this.sel);
      if (s !== this.sel) this.setSelection(s);
      if (this.kcursor && !hitExists(doc, this.kcursor)) this.setKeyCursor(null, false);
      if (!hitExists(doc, this.hov)) this.setHover(this.kcursor ?? NO_HIT);
      if (e.type === 'reset') this.fitted = false;
      this.fitIfReady();
      this.viewDirty = true;
    }
    this.renderDirty = true;
    this.invalidate();
  }

  page(): Page | null {
    const pages = this.doc.pages;
    return pages.find((p) => p.id === this.pageId) ?? pages[0] ?? null;
  }

  setPage(id: Id): void {
    if (id === this.pageId || !this.doc.pages.some((p) => p.id === id)) return;
    this.cancelGesture();
    this.pageId = id;
    this.sel = EMPTY_SELECTION;
    this.hov = NO_HIT;
    this.fitted = false;
    this.fitIfReady();
    this.renderDirty = this.viewDirty = true;
    this.invalidate();
    this.emit('page');
    this.emit('selection');
  }

  pageBox(): Box {
    const p = this.page();
    if (!p) return { x: 0, y: 0, w: 612, h: 792 };
    if (p.size !== 'auto') return { x: 0, y: 0, w: p.size.w, h: p.size.h };
    const margin = p.margins ?? 36;
    let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    for (const id of p.order) {
      const b = objectBounds(this.doc, id);
      if (!b) continue;
      x0 = Math.min(x0, b.x - margin);
      y0 = Math.min(y0, b.y - margin);
      x1 = Math.max(x1, b.x + b.w);
      y1 = Math.max(y1, b.y + b.h);
    }
    return { x: x0, y: y0, w: Math.max(x1 + margin, 4 * margin) - x0, h: Math.max(y1 + margin, 4 * margin) - y0 };
  }

  pageIndex(): number {
    const p = this.page();
    return p ? this.doc.pages.indexOf(p) : -1;
  }

  pageCount(): number { return this.doc_ ? this.doc.pages.length : 0; }

  stepPage(delta: number): boolean {
    const pages = this.doc.pages, at = this.pageIndex();
    const next = pages[at + delta];
    if (!this.doc_ || at < 0 || !next) return false;
    this.setPage(next.id);
    return true;
  }

  style(): Style { return styleFor(this.doc); }

  viewport(): Viewport { return { ...this.vp }; }

  setViewport(v: Viewport): void {
    const zoom = clampZoom(v.zoom);
    const next = this.keepVisible({ x: Number.isFinite(v.x) ? v.x : this.vp.x, y: Number.isFinite(v.y) ? v.y : this.vp.y, zoom });
    if (next.x === this.vp.x && next.y === this.vp.y && next.zoom === this.vp.zoom) return;
    this.vp = next;
    this.fitted = true;
    this.viewDirty = true;
    this.invalidate();
  }

  private keepVisible(v: Viewport): Viewport {
    if (!this.size.w || !this.size.h) return v;
    const b = this.pageBox();
    const left = v.x + b.x * v.zoom, top = v.y + b.y * v.zoom, w = b.w * v.zoom, h = b.h * v.zoom;
    const keepX = Math.min(KEEP_VISIBLE, w), keepY = Math.min(KEEP_VISIBLE, h);
    let x = v.x, y = v.y;
    if (left + w < keepX) x += keepX - (left + w);
    if (left > this.size.w - keepX) x -= left - (this.size.w - keepX);
    if (top + h < keepY) y += keepY - (top + h);
    if (top > this.size.h - keepY) y -= top - (this.size.h - keepY);
    return { x, y, zoom: v.zoom };
  }

  zoomPercent(): number { return (this.vp.zoom / PT_PX) * 100; }

  zoomAt(zoom: number, sx = this.size.w / 2, sy = this.size.h / 2): void {
    const z = clampZoom(zoom);
    const dx = (sx - this.vp.x) / this.vp.zoom, dy = (sy - this.vp.y) / this.vp.zoom;
    this.setViewport({ x: sx - dx * z, y: sy - dy * z, zoom: z });
  }

  zoomIn(): void {
    const now = this.zoomPercent() + 0.01;
    const next = ZOOM_STEPS.find((s) => s > now) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
    this.zoomAt((next / 100) * PT_PX);
  }

  zoomOut(): void {
    const now = this.zoomPercent() - 0.01;
    const prev = [...ZOOM_STEPS].reverse().find((s) => s < now) ?? ZOOM_STEPS[0];
    this.zoomAt((prev / 100) * PT_PX);
  }

  zoom100(): void { this.zoomAt(PT_PX); }

  zoomFit(box: Box = this.pageBox()): void {
    const i = this.insets_;
    const w = this.size.w - i.left - i.right, h = this.size.h - i.top - i.bottom;
    if (w <= 0 || h <= 0 || box.w <= 0 || box.h <= 0) return;
    const z = clampZoom(Math.min((w - 2 * FIT_PAD) / box.w, (h - 2 * FIT_PAD) / box.h, 8 * PT_PX));
    this.setViewport({ x: i.left + (w - box.w * z) / 2 - box.x * z, y: i.top + (h - box.h * z) / 2 - box.y * z, zoom: z });
  }

  screenSize(): { w: number; h: number } { return { ...this.size }; }

  insets(): Insets { return { ...this.insets_ }; }

  setInsets(next: Partial<Insets>): void { this.insets_ = { ...this.insets_, ...next }; }

  reveal(box: Box, avoid: Partial<Insets> = {}): void {
    const i = this.insets_, v = this.vp;
    const left = i.left + (avoid.left ?? 0) + REVEAL_PAD, top = i.top + (avoid.top ?? 0) + REVEAL_PAD;
    const right = this.size.w - i.right - (avoid.right ?? 0) - REVEAL_PAD, bottom = this.size.h - i.bottom - (avoid.bottom ?? 0) - REVEAL_PAD;
    if (right <= left || bottom <= top) return;
    const x0 = box.x * v.zoom + v.x, y0 = box.y * v.zoom + v.y, x1 = x0 + box.w * v.zoom, y1 = y0 + box.h * v.zoom;
    if (x0 >= left && x1 <= right && y0 >= top && y1 <= bottom) return;
    const w = right - left, h = bottom - top;
    const z = box.w * v.zoom > w || box.h * v.zoom > h ? clampZoom(Math.min(w / Math.max(box.w, 1e-3), h / Math.max(box.h, 1e-3))) : v.zoom;
    this.setViewport({ x: left + w / 2 - (box.x + box.w / 2) * z, y: top + h / 2 - (box.y + box.h / 2) * z, zoom: z });
  }

  docLayer(cls: string): SVGGElement {
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', cls);
    this.overlay.insertBefore(g, this.cursorPath);
    this.docLayers.push(g);
    this.placeDocLayer(g);
    return g;
  }

  private placeDocLayer(g: SVGGElement): void {
    const v = this.vp;
    const tf = `translate(${fmt(v.x)} ${fmt(v.y)}) scale(${v.zoom})`;
    if (g.getAttribute('transform') !== tf) g.setAttribute('transform', tf);
  }

  zoomToContent(): void {
    const p = this.page();
    if (!p) return;
    let box: Box | null = null;
    for (const id of p.order) {
      const b = objectBounds(this.doc, id);
      if (!b) continue;
      if (!box) box = { ...b };
      else {
        const x1 = Math.max(box.x + box.w, b.x + b.w), y1 = Math.max(box.y + box.h, b.y + b.h);
        box = { x: Math.min(box.x, b.x), y: Math.min(box.y, b.y), w: 0, h: 0 };
        box.w = x1 - box.x;
        box.h = y1 - box.y;
      }
    }
    if (!box) { this.zoomFit(); return; }
    const pad = this.style().bond_length;
    this.zoomFit({ x: box.x - pad, y: box.y - pad, w: box.w + 2 * pad, h: box.h + 2 * pad });
  }

  panBy(dx: number, dy: number): void { this.setViewport({ x: this.vp.x + dx, y: this.vp.y + dy, zoom: this.vp.zoom }); }

  private fitIfReady(): void {
    if (!this.fitted && this.size.w && this.size.h && this.doc_) {
      this.zoomFit();
      this.fitted = true;
    }
  }

  toDoc(clientX: number, clientY: number): Point {
    const r = this.root.getBoundingClientRect();
    return [(clientX - r.left - this.vp.x) / this.vp.zoom, (clientY - r.top - this.vp.y) / this.vp.zoom];
  }

  toScreen(p: Point): Point { return [p[0] * this.vp.zoom + this.vp.x, p[1] * this.vp.zoom + this.vp.y]; }

  toClient(p: Point): { x: number; y: number } {
    const r = this.root.getBoundingClientRect();
    const [x, y] = this.toScreen(p);
    return { x: r.left + x, y: r.top + y };
  }

  hitTest(p: Point, opts?: { ignoreAtoms?: ReadonlySet<string>; near?: boolean }): Hit {
    const page = this.page();
    if (!page || !this.doc_) return NO_HIT;
    const r = this.renderer as Renderer & { objectBox?: (id: Id) => Box | null };
    return hitTest(this.doc, page, p, {
      zoom: this.vp.zoom,
      ignoreAtoms: opts?.ignoreAtoms,
      labelBox: (f, a) => this.renderer.labelBox(f, a),
      objectBox: r.objectBox ? (id) => r.objectBox!(id) : undefined,
      reach: opts?.near ? reach(0) : 0,
    });
  }

  selection(): Selection { return this.sel; }

  setSelection(s: Selection): void {
    if (sameSelection(s, this.sel)) return;
    this.sel = s;
    this.renderDirty = true;
    this.invalidate();
    this.emit('selection');
  }

  selectAll(): void {
    const p = this.page();
    if (p) this.setSelection(selectAllOnPage(this.doc, p));
  }

  clearSelection(): void { this.setSelection(EMPTY_SELECTION); }

  hover(): Hit { return this.hov; }

  setHover(h: Hit): void {
    if (sameHit(h, this.hov)) {
      this.hov = h;
      return;
    }
    this.hov = h;
    this.renderDirty = true;
    this.invalidate();
    this.emit('hover');
  }

  setCursor(c: string): void {
    this.toolCursor = c || 'default';
    this.syncCursor();
  }

  private syncCursor(): void {
    const panning = this.gesture?.kind === 'pan';
    const c = panning ? 'grabbing' : this.spaceHeld && this.inside ? 'grab' : this.toolCursor;
    if (c === this.shownCursor) return;
    this.shownCursor = c;
    this.root.style.cursor = c;
  }

  setBand(b: Band | null): void {
    this.band_ = b;
    this.placeBand();
  }

  private placeBand(): void {
    const b = this.band_;
    let d = '';
    if (b?.kind === 'rect') {
      const [x0, y0] = this.toScreen(b.a), [x1, y1] = this.toScreen(b.b);
      d = `M${x0.toFixed(1)} ${y0.toFixed(1)}H${x1.toFixed(1)}V${y1.toFixed(1)}H${x0.toFixed(1)}Z`;
    } else if (b?.kind === 'lasso' && b.points.length > 1) {
      d = b.points.map((p, i) => {
        const [x, y] = this.toScreen(p);
        return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
      }).join('') + 'Z';
    }
    if (this.bandPath.getAttribute('d') !== d) this.bandPath.setAttribute('d', d);
    setClass(this.root, 'has-band', !!d);
  }

  editText(at: Point, initial: string, done: (text: string | null) => void, opts?: TextEditOptions): void {
    this.editor.open(at, initial, done, opts);
  }

  tools(): ToolDef[] { return [...this.defs.values()]; }

  toolDef(id: string): ToolDef | undefined { return this.defs.get(id); }

  activeTool(): string { return this.toolId; }

  lastToolIn(group: string): string | undefined { return this.lastInGroup.get(group); }

  setTool(id: string): boolean {
    const def = this.defs.get(id);
    if (!def) return false;
    if (id === this.toolId) return true;
    this.cancelGesture();
    if (this.activated) this.tool_?.deactivate?.(this.ctx);
    this.activated = false;
    let tool = this.instances.get(id);
    if (!tool) {
      tool = def.create();
      this.instances.set(id, tool);
    }
    this.toolId = id;
    this.tool_ = tool;
    this.lastInGroup.set(def.group, id);
    this.root.dataset.tool = id;
    this.setCursor(tool.cursor);
    this.activate();
    this.placeHandle();
    this.emit('tool');
    return true;
  }

  private activate(): void {
    if (this.activated || !this.tool_ || !this.doc_) return;
    this.activated = true;
    this.tool_.activate?.(this.ctx);
  }

  on(ev: ViewEvent, fn: () => void): () => void {
    let set = this.listeners.get(ev);
    if (!set) this.listeners.set(ev, (set = new Set()));
    set.add(fn);
    return () => { set!.delete(fn); };
  }

  private emit(ev: ViewEvent): void {
    const set = this.listeners.get(ev);
    if (set) for (const fn of [...set]) fn();
  }

  invalidate(): void {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.frame());
  }

  private frame(): void {
    this.raf = 0;
    const handle = this.viewDirty || this.renderDirty;
    if (this.viewDirty) {
      this.viewDirty = false;
      this.renderer.setViewport({ ...this.vp });
      for (const g of this.docLayers) this.placeDocLayer(g);
      this.placePaper();
      this.placeBand();
      this.placeKeyCursor();
      this.emit('viewport');
    }
    if (handle) {
      this.placeHandle();
      this.placeGrid();
    }
    if (this.renderDirty) {
      this.renderDirty = false;
      const pid = this.doc_ ? this.page()?.id ?? null : null;
      if (pid !== this.drawnPage) {
        this.drawnPage = pid;
        (this.renderer as Renderer & { setPage?: (id: Id | null) => void }).setPage?.(pid);
      }
      this.renderer.update({ doc: this.doc, rev: this.settledRev(), display: this.display_, derived: this.doc_?.derived ?? null, selection: this.sel, hover: this.hov, preview: null });
    }
  }

  private placeHandle(): void {
    const at = this.doc_ && this.activated && this.tool_?.handle ? this.tool_.handle(this.ctx) : null;
    let d = '';
    if (at) {
      const [x, y] = this.toScreen(at);
      const r = coarse() ? 7 : 4.5;
      d = `M${x.toFixed(1)} ${(y + r).toFixed(1)}V${(y + HANDLE_STEM).toFixed(1)}M${(x + r).toFixed(1)} ${y.toFixed(1)}A${r} ${r} 0 1 0 ${(x - r).toFixed(1)} ${y.toFixed(1)}A${r} ${r} 0 1 0 ${(x + r).toFixed(1)} ${y.toFixed(1)}Z`;
    }
    let frame = '';
    if (this.doc_ && this.activated && OBJECT_HANDLE_TOOLS.has(this.toolId)) {
      const s = (coarse() ? TOUCH_HANDLE_PX : OBJECT_HANDLE_PX) / 2;
      for (const h of objectHandles(this.doc, this.sel)) {
        const [x, y] = this.toScreen(h.at);
        d += h.kind === 'bend'
          ? `M${(x + s).toFixed(1)} ${y.toFixed(1)}A${s} ${s} 0 1 0 ${(x - s).toFixed(1)} ${y.toFixed(1)}A${s} ${s} 0 1 0 ${(x + s).toFixed(1)} ${y.toFixed(1)}Z`
          : `M${(x - s).toFixed(1)} ${(y - s).toFixed(1)}h${2 * s}v${2 * s}h${-2 * s}Z`;
      }
      const corners = at ? scaleHandles(this.doc, this.sel, this.vp.zoom).map((h) => this.toScreen(h.at)) : [];
      for (const [x, y] of corners) d += `M${(x - s).toFixed(1)} ${(y - s).toFixed(1)}h${2 * s}v${2 * s}h${-2 * s}Z`;
      const only = this.sel.objects.size === 1 ? `${[...this.sel.objects][0]}/` : '';
      const boxed = !!only && [...this.sel.atoms, ...this.sel.bonds].every((k) => k.startsWith(only));
      if (corners.length === 4 && !boxed) {
        frame = corners.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('') + 'Z';
      }
    }
    if (this.handlePath.getAttribute('d') !== d) this.handlePath.setAttribute('d', d);
    if (this.framePath.getAttribute('d') !== frame) this.framePath.setAttribute('d', frame);
  }

  setReadout(r: Readout | null, at?: Point): void {
    const box = this.readoutEl;
    if (!r || !at) {
      setHidden(box, true);
      return;
    }
    const k = box.firstElementChild as HTMLElement;
    const bond = box.lastElementChild as HTMLElement;
    setText(k, r.percent === undefined ? '' : `${t('Scale')} ${Math.round(r.percent)}%`);
    setHidden(k, r.percent === undefined);
    setText(bond, r.bond ? `${t('Bond')} ${r.bond.toFixed(1)} pt` : '');
    setHidden(bond, !r.bond);
    const c = this.toClient(at);
    const x = Math.round(c.x + READOUT_OFFSET.x), y = Math.round(c.y + READOUT_OFFSET.y);
    const tr = `translate(${x}px, ${y}px)`;
    if (box.style.transform !== tr) box.style.transform = tr;
    setHidden(box, false);
  }

  private settledRev(): number {
    const c = this.doc_ as (DocumentClient & { unconfirmed?: number; previewing?: unknown }) | null;
    if (!c || (c.unconfirmed ?? 0) > 0 || c.previewing) return -1;
    return c.rev;
  }

  private placePaper(): void {
    const b = this.pageBox(), z = this.vp.zoom;
    const page = this.page();
    const bg = page?.background ?? this.style().background;
    const x = Math.round(this.vp.x + b.x * z), y = Math.round(this.vp.y + b.y * z);
    const w = Math.round(b.w * z), h = Math.round(b.h * z);
    this.placeFurniture(page, z);
    const key = `${x},${y},${w},${h},${bg},${this.doc_ ? 1 : 0}`;
    if (key === this.placed) return;
    this.placed = key;
    this.paper.style.transform = `translate(${x}px, ${y}px)`;
    this.paper.style.width = `${w}px`;
    this.paper.style.height = `${h}px`;
    this.paper.style.backgroundColor = bg;
    this.paper.hidden = !this.doc_;
  }

  private placeFurniture(page: Page | null, z: number): void {
    const f = page && this.doc_ ? furnitureOf(this.doc, page, this.doc_.path) : { header: '', footer: '' };
    const b = this.pageBox();
    const m = page?.margins ?? 36;
    const off = Math.max(FURNITURE_SIZE, m / 2);
    const colour = this.style().foreground;
    const key = `${f.header}\n${f.footer}\n${z}\n${b.h}\n${off}\n${colour}`;
    if (key === this.furnished) return;
    this.furnished = key;
    const put = (node: HTMLElement, text: string, top: number): void => {
      setText(node, text);
      setHidden(node, !text);
      node.style.top = `${Math.round(top * z)}px`;
      node.style.fontSize = `${(FURNITURE_SIZE * z).toFixed(2)}px`;
      node.style.fontFamily = `'${FURNITURE_FAMILY}', Arimo, Arial, sans-serif`;
      node.style.color = colour;
      node.style.padding = `0 ${Math.round(m * z)}px`;
    };
    put(this.headerEl, f.header, off);
    put(this.footerEl, f.footer, b.h - off);
  }

  private placeGrid(): void {
    const z = this.vp.zoom, b = this.pageBox();
    const ox = this.vp.x - Math.round(this.vp.x + b.x * z), oy = this.vp.y - Math.round(this.vp.y + b.y * z);
    this.grid.update(this.doc_ ? resolveGrid(this.doc) : null, z, ox, oy, Math.round(b.w * z), Math.round(b.h * z));
  }

  gridChanged(): void {
    this.viewDirty = true;
    this.invalidate();
  }

  private pointer(e: PointerEvent, button: number, g = this.gesture): ViewPointer {
    const r = this.root.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const doc: Point = [(sx - this.vp.x) / this.vp.zoom, (sy - this.vp.y) / this.vp.zoom];
    return {
      doc,
      screen: [sx, sy],
      hit: this.hitTest(doc, { near: !g || Math.hypot(sx - g.sx, sy - g.sy) <= slop(0) }),
      shift: e.shiftKey,
      alt: e.altKey,
      mod: isMac ? e.metaKey : e.ctrlKey,
      button,
      clicks: this.lastDown.n,
      pointerType: e.pointerType,
    };
  }

  private countClicks(e: PointerEvent): void {
    const now = performance.now(), last = this.lastDown;
    const near = Math.hypot(e.clientX - last.x, e.clientY - last.y) <= reach(CLICK_PX);
    last.n = now - last.t <= CLICK_MS && near ? last.n + 1 : 1;
    last.t = now;
    last.x = e.clientX;
    last.y = e.clientY;
  }

  private touchDown(e: PointerEvent): boolean {
    if (e.pointerType !== 'touch') return false;
    this.touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.touches.size < 2) return false;
    this.cancelGesture();
    for (const id of this.touches.keys()) {
      try { this.root.setPointerCapture(id); } catch { this.touches.delete(id); }
    }
    this.startPinch();
    return true;
  }

  private startPinch(): void {
    const [a, b] = [...this.touches.values()];
    if (!a || !b) { this.pinch = null; return; }
    const r = this.root.getBoundingClientRect();
    const mx = (a[0] + b[0]) / 2 - r.left, my = (a[1] + b[1]) / 2 - r.top;
    this.pinch = {
      d: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])),
      doc: [(mx - this.vp.x) / this.vp.zoom, (my - this.vp.y) / this.vp.zoom],
      zoom: this.vp.zoom,
    };
  }

  private touchMove(e: PointerEvent): boolean {
    if (!this.touches.has(e.pointerId)) return false;
    this.touches.set(e.pointerId, [e.clientX, e.clientY]);
    const p = this.pinch;
    if (!p) return false;
    const [a, b] = [...this.touches.values()];
    const r = this.root.getBoundingClientRect();
    const mx = (a[0] + b[0]) / 2 - r.left, my = (a[1] + b[1]) / 2 - r.top;
    const z = clampZoom(p.zoom * (Math.hypot(a[0] - b[0], a[1] - b[1]) / p.d));
    this.setViewport({ x: mx - p.doc[0] * z, y: my - p.doc[1] * z, zoom: z });
    return true;
  }

  private touchUp(e: PointerEvent): boolean {
    if (!this.touches.delete(e.pointerId)) return false;
    if (!this.pinch) return false;
    if (this.touches.size >= 2) this.startPinch();
    else this.pinch = null;
    return true;
  }

  private onDown(e: PointerEvent): void {
    noteFinger(e);
    if (this.touchDown(e)) return;
    if (this.gesture || this.pinch) return;
    if (document.activeElement !== this.root && !this.editor.isOpen) this.root.focus({ preventScroll: true });
    const panButton = e.button === 1 || (e.button === 0 && this.spaceHeld);
    if (isMac && e.button === 0 && e.ctrlKey && !panButton) return;
    if (!panButton && e.button !== 0) return;
    e.preventDefault();
    this.root.setPointerCapture(e.pointerId);
    const r = this.root.getBoundingClientRect();
    this.gesture = { id: e.pointerId, kind: panButton ? 'pan' : 'tool', button: e.button, sx: e.clientX - r.left, sy: e.clientY - r.top, vx: this.vp.x, vy: this.vp.y };
    if (panButton) { this.syncCursor(); return; }
    this.countClicks(e);
    const p = this.pointer(e, e.button);
    if (!this.doc_ || !this.tool_) return;
    this.setHover(p.hit);
    this.tool_.down?.(this.ctx, p);
  }

  private onMove(e: PointerEvent): void {
    noteFinger(e);
    this.inside = true;
    if (this.touchMove(e) || this.pinch) return;
    if (this.kcursor && (e.movementX || e.movementY)) this.setKeyCursor(null, false);
    const g = this.gesture;
    if (g && g.id !== e.pointerId) return;
    if (g?.kind === 'pan') {
      const r = this.root.getBoundingClientRect();
      this.setViewport({ x: g.vx + (e.clientX - r.left - g.sx), y: g.vy + (e.clientY - r.top - g.sy), zoom: this.vp.zoom });
      return;
    }
    if (!this.doc_) return;
    const p = this.pointer(e, g ? g.button : -1);
    if (!g) this.setHover(p.hit);
    this.tool_?.move?.(this.ctx, p);
  }

  private onUp(e: PointerEvent, cancelled: boolean): void {
    if (this.touchUp(e)) return;
    const g = this.gesture;
    if (!g || g.id !== e.pointerId) return;
    if (this.root.hasPointerCapture(e.pointerId)) this.root.releasePointerCapture(e.pointerId);
    if (g.kind === 'pan' || cancelled) {
      if (cancelled && g.kind === 'tool') { this.cancelGesture(); return; }
      this.gesture = null;
      this.syncCursor();
      return;
    }
    this.gesture = null;
    if (!this.doc_) return;
    const p = this.pointer(e, g.button, g);
    this.tool_?.up?.(this.ctx, p);
    this.placeHandle();
    this.setHover(this.hitTest(p.doc));
  }

  cancelGesture(): void {
    const g = this.gesture;
    if (!g) return;
    this.gesture = null;
    if (this.root.hasPointerCapture(g.id)) this.root.releasePointerCapture(g.id);
    if (g.kind === 'tool') {
      this.doc_?.preview(null);
      this.setBand(null);
      if (this.activated && this.tool_) {
        this.tool_.deactivate?.(this.ctx);
        this.tool_.activate?.(this.ctx);
        this.setCursor(this.tool_.cursor);
      }
    }
    this.syncCursor();
  }

  get busy(): boolean { return !!this.gesture; }

  hitPoint(h: Hit): Point | null {
    const doc = this.doc;
    if (h.kind === 'atom' || h.kind === 'bond') {
      const f = doc.objects[h.frag];
      if (f?.kind !== 'fragment') return null;
      if (h.kind === 'atom') { const a = f.atoms[h.atom]; return a ? [a.x, a.y] : null; }
      const b = f.bonds[h.bond], a1 = b && f.atoms[b.a], a2 = b && f.atoms[b.b];
      return a1 && a2 ? [(a1.x + a2.x) / 2, (a1.y + a2.y) / 2] : null;
    }
    if (h.kind === 'object') {
      const b = objectBounds(doc, h.object);
      return b ? [b.x + b.w / 2, b.y + b.h / 2] : null;
    }
    return null;
  }

  openMenu(clientX?: number, clientY?: number): boolean {
    if (!this.doc_ || this.gesture) return false;
    const r = this.root.getBoundingClientRect();
    if (clientX === undefined || clientY === undefined) {
      const at = this.hitPoint(this.hov);
      const c = at ? this.toClient(at) : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      return openCanvasMenu(this, Math.round(c.x), Math.round(c.y), this.hov, { keyboard: true });
    }
    return openCanvasMenu(this, clientX, clientY, this.hitTest(this.toDoc(clientX, clientY), { near: true }));
  }

  private onContextMenu(e: MouseEvent): void {
    e.preventDefault();
    e.stopPropagation();
    const kb = e.button !== 2 && e.clientX === 0 && e.clientY === 0;
    const g = this.gesture, r = this.root.getBoundingClientRect();
    if (g && this.touches.has(g.id) && Math.hypot(e.clientX - r.left - g.sx, e.clientY - r.top - g.sy) <= slop(0)) this.cancelGesture();
    if (kb) this.openMenu();
    else this.openMenu(e.clientX, e.clientY);
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 16; dy *= 16; }
    else if (e.deltaMode === 2) { dx *= this.size.w; dy *= this.size.h; }
    if (e.ctrlKey || e.metaKey) {
      const r = this.root.getBoundingClientRect();
      const step = Math.max(-60, Math.min(60, dy));
      this.zoomAt(this.vp.zoom * Math.exp(-step * WHEEL_ZOOM), e.clientX - r.left, e.clientY - r.top);
      return;
    }
    if (e.shiftKey && !dx) { dx = dy; dy = 0; }
    this.panBy(-dx, -dy);
  }

  private ours(): boolean {
    if (!this.root.isConnected || !this.root.getClientRects().length) return false;
    if (modalOpen() || menuBarOpen() || contextMenuOpen() || document.body.classList.contains('fc-home-open')) return false;
    const a = document.activeElement;
    return this.inside || this.root.contains(a) || a === document.body || a === null;
  }

  keyboardCursor(): Hit | null { return this.kcursor; }

  setKeyCursor(h: Hit | null, say = true): void {
    this.kcursor = h && (h.kind === 'atom' || h.kind === 'bond') ? h : null;
    this.growArmed = false;
    setClass(this.root, 'has-key-cursor', !!this.kcursor);
    this.setHover(this.kcursor ?? NO_HIT);
    this.placeKeyCursor();
    if (say && this.kcursor) this.announce(this.describe(this.kcursor));
  }

  private placeKeyCursor(): void {
    const h = this.kcursor;
    let d = '';
    let w = 0;
    if (h?.kind === 'atom' || h?.kind === 'bond') {
      const f = this.doc.objects[h.frag];
      if (f?.kind === 'fragment') {
        const ends = h.kind === 'atom' ? [f.atoms[h.atom], f.atoms[h.atom]] : [f.atoms[f.bonds[h.bond]?.a ?? ''], f.atoms[f.bonds[h.bond]?.b ?? '']];
        if (ends[0] && ends[1]) {
          const [x0, y0] = this.toScreen([ends[0].x, ends[0].y]), [x1, y1] = this.toScreen([ends[1].x, ends[1].y]);
          d = `M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`;
          w = Math.max(14, 0.7 * this.style().bond_length * this.vp.zoom);
          if (h.kind === 'bond') w *= 0.6;
        }
      }
    }
    if (this.cursorPath.getAttribute('d') !== d) this.cursorPath.setAttribute('d', d);
    this.cursorPath.setAttribute('stroke-width', w.toFixed(1));
  }

  private announce(text: string): void {
    if (this.live.textContent === text) this.live.textContent = '';
    this.live.textContent = text;
  }

  private describe(h: Hit): string {
    const f = h.kind === 'atom' || h.kind === 'bond' ? this.doc.objects[h.frag] : undefined;
    if (f?.kind !== 'fragment') return '';
    if (h.kind === 'atom') {
      const a = f.atoms[h.atom];
      if (!a) return '';
      const n = neighbours(f, a.id).length;
      return `${a.label ?? a.element}, ${n === 1 ? t('1 bond') : t(`${n} bonds`)}`;
    }
    if (h.kind !== 'bond') return '';
    const b = f.bonds[h.bond];
    const order = b?.order ?? 1;
    const name = order === 2 ? t('Double bond') : order === 3 ? t('Triple bond') : t('Single bond');
    return b?.stereo && b.stereo !== 'none' ? `${name}, ${t(b.stereo)}` : name;
  }

  private readingOrder(): Fragment[] {
    const page = this.page();
    if (!page) return [];
    const row = this.style().bond_length * 3;
    const frags: Array<{ f: Fragment; x: number; y: number }> = [];
    for (const id of visibleOrder(this.doc, page)) {
      const o = this.doc.objects[id];
      if (o.kind !== 'fragment' || o.locked) continue;
      const b = objectBounds(this.doc, id);
      if (b) frags.push({ f: o, x: b.x, y: b.y });
    }
    frags.sort((a, b) => Math.round(a.y / row) - Math.round(b.y / row) || a.x - b.x);
    return frags.map((x) => x.f);
  }

  private firstAtom(f: Fragment): Hit {
    let best: Atom | null = null;
    for (const a of Object.values(f.atoms)) if (!best || a.x < best.x - 0.01 || (Math.abs(a.x - best.x) <= 0.01 && a.y < best.y)) best = a;
    return best ? { kind: 'atom', frag: f.id, atom: best.id, d: 0 } : NO_HIT;
  }

  private tabCursor(back: boolean): boolean {
    const order = this.readingOrder();
    if (!order.length) return false;
    const k = this.kcursor;
    const at = k && (k.kind === 'atom' || k.kind === 'bond') ? order.findIndex((f) => f.id === k.frag) : back ? order.length : -1;
    const next = at + (back ? -1 : 1);
    if (next < 0 || next >= order.length) {
      this.setKeyCursor(null, false);
      return false;
    }
    this.setKeyCursor(this.firstAtom(order[next]));
    return true;
  }

  private moveCursor(dir: number, toBond: boolean): void {
    const k = this.kcursor;
    if (!k || (k.kind !== 'atom' && k.kind !== 'bond')) return;
    const f = this.doc.objects[k.frag];
    if (f?.kind !== 'fragment') return;
    let from: Atom | undefined;
    if (k.kind === 'bond') {
      const b = f.bonds[k.bond], a1 = b && f.atoms[b.a], a2 = b && f.atoms[b.b];
      if (!a1 || !a2) return;
      if (toBond) from = angDiff(angleOf(a1, a2), dir) < 90 ? a1 : a2;
      else {
        const pick = angDiff(angleOf(a1, a2), dir) < angDiff(angleOf(a2, a1), dir) ? a2 : a1;
        this.setKeyCursor({ kind: 'atom', frag: f.id, atom: pick.id, d: 0 });
        return;
      }
    } else from = f.atoms[k.atom];
    if (!from) return;
    let best: { atom: Id; bond: Id } | null = null, bestOff = 67.5;
    for (const b of Object.values(f.bonds)) {
      if (b.a !== from.id && b.b !== from.id) continue;
      const other = f.atoms[b.a === from.id ? b.b : b.a];
      if (!other) continue;
      const off = angDiff(angleOf(from, other), dir);
      if (off < bestOff) { bestOff = off; best = { atom: other.id, bond: b.id }; }
    }
    if (!best) {
      this.announce(t('No bond in that direction. Press Enter, then an arrow key, to add one.'));
      return;
    }
    this.setKeyCursor(toBond ? { kind: 'bond', frag: f.id, bond: best.bond, d: 0, t: 0.5 } : { kind: 'atom', frag: f.id, atom: best.atom, d: 0 });
  }

  private grow(k: Extract<Hit, { kind: 'atom' }>, dir: number): void {
    const client = this.doc_;
    const f = this.doc.objects[k.frag];
    if (!client || f?.kind !== 'fragment') return;
    const a = f.atoms[k.atom];
    if (!a) return;
    const L = this.style().bond_length;
    const used = neighbours(f, a.id).map((id) => f.atoms[id]).filter((n): n is Atom => !!n).map((n) => angleOf(a, n));
    let best: number | null = null, score = Infinity;
    for (let ang = 0; ang < 360; ang += 30) {
      const off = angDiff(ang, dir);
      if (off > 90) continue;
      const sep = used.length ? Math.min(...used.map((u) => angDiff(u, ang))) : 180;
      if (sep < 60) continue;
      const s = off + (used.length === 1 ? Math.abs(sep - 120) * 1.5 : 0);
      if (s < score) { score = s; best = ang; }
    }
    if (best === null) {
      this.growArmed = false;
      this.announce(t('No room for a bond in that direction.'));
      return;
    }
    const rad = (best * Math.PI) / 180;
    const x = a.x + L * Math.cos(rad), y = a.y - L * Math.sin(rad);
    const near = Object.values(f.atoms).find((o) => o.id !== a.id && Math.hypot(o.x - x, o.y - y) < 0.3 * L);
    const ops: Op[] = [];
    let target: Id;
    if (near) {
      target = near.id;
      if (!bondBetween(f, a.id, near.id)) {
        const bid = newId('b');
        ops.push({ op: 'set', path: bondPath(f.id, bid), value: { id: bid, a: a.id, b: near.id } });
      }
    } else {
      target = newId('a');
      const bid = newId('b');
      ops.push({ op: 'set', path: atomPath(f.id, target), value: { id: target, element: 'C', x, y } });
      ops.push({ op: 'set', path: bondPath(f.id, bid), value: { id: bid, a: a.id, b: target } });
    }
    if (ops.length && !client.commit(t('Add bond'), ops)) {
      this.growArmed = false;
      return;
    }
    this.setKeyCursor({ kind: 'atom', frag: f.id, atom: target, d: 0 });
  }

  private startCursor(): void {
    const order = this.readingOrder();
    if (order.length) { this.setKeyCursor(this.firstAtom(order[0])); return; }
    const client = this.doc_, page = this.page();
    if (!client || !page) return;
    const [x, y] = [(this.size.w / 2 - this.vp.x) / this.vp.zoom, (this.size.h / 2 - this.vp.y) / this.vp.zoom];
    const fid = newId('f'), aid = newId('a');
    const ops: Op[] = [
      { op: 'set', path: objectPath(fid), value: { id: fid, kind: 'fragment', atoms: { [aid]: { id: aid, element: 'C', x, y } }, bonds: {} } },
      { op: 'ins', path: pagePath(page.id, 'order'), value: fid },
    ];
    if (client.commit(t('Add atom'), ops)) this.setKeyCursor({ kind: 'atom', frag: fid, atom: aid, d: 0 });
  }

  private cursorKey(e: KeyboardEvent): boolean {
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    const focused = document.activeElement === this.root;
    if (e.key === 'Tab' && plain && focused) return this.tabCursor(e.shiftKey);
    const k = this.kcursor;
    if (!k) {
      if (e.key === 'Enter' && plain && !e.shiftKey && focused) { this.startCursor(); return true; }
      return false;
    }
    if (e.key === 'Escape' && !this.growArmed) { this.setKeyCursor(null, false); return true; }
    if (e.key === 'Escape') { this.growArmed = false; return true; }
    const dir = ARROW_DIRS[e.key];
    if (dir !== undefined && !e.altKey && !e.shiftKey) {
      if (e.ctrlKey || e.metaKey) this.moveCursor(dir, true);
      else if (this.growArmed && k.kind === 'atom') this.grow(k, dir);
      else this.moveCursor(dir, false);
      return true;
    }
    if (e.key === 'Enter' && plain && !e.shiftKey) {
      if (k.kind === 'atom') {
        this.growArmed = true;
        this.announce(t('Press an arrow key to add a bond in that direction.'));
      }
      return true;
    }
    return false;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.isComposing || isTyping(e.target) || !this.ours()) return;
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (e.code === 'Space' && plain) {
      e.preventDefault();
      if (!this.spaceHeld) { this.spaceHeld = true; setClass(this.root, 'is-space', true); this.syncCursor(); }
      return;
    }
    if (!this.doc_ || !this.tool_) return;
    if (!this.gesture && this.cursorKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key === 'Escape') {
      const handled = !!this.tool_.key?.(this.ctx, e, this.hov);
      if (!handled) {
        if (this.gesture) this.cancelGesture();
        else if (!isEmpty(this.sel)) this.clearSelection();
        else return;
      }
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.ctrlKey || e.metaKey) return;
    if (this.tool_.key?.(this.ctx, e, this.hov)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    if (e.code === 'Space' && this.spaceHeld) {
      this.spaceHeld = false;
      setClass(this.root, 'is-space', false);
      this.syncCursor();
    }
  }

  private listen(): void {
    const r = this.root;
    const add = <K extends keyof HTMLElementEventMap>(t: HTMLElement | Window, ev: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions): void => {
      t.addEventListener(ev, fn as EventListener, o);
      this.off.push(() => t.removeEventListener(ev, fn as EventListener, o));
    };
    add(r, 'pointerdown', (e) => this.onDown(e));
    add(r, 'pointermove', (e) => this.onMove(e));
    add(r, 'pointerup', (e) => this.onUp(e, false));
    add(r, 'pointercancel', (e) => this.onUp(e, true));
    add(r, 'lostpointercapture', (e) => { if (this.gesture?.id === e.pointerId) this.onUp(e, this.gesture.kind === 'tool'); });
    add(r, 'pointerenter', () => { this.inside = true; this.syncCursor(); });
    add(r, 'pointerleave', () => {
      this.inside = false;
      if (!this.gesture) { this.setHover(NO_HIT); this.setReadout(null); }
      this.syncCursor();
    });
    add(r, 'wheel', (e) => this.onWheel(e), { passive: false });
    add(r, 'auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
    add(r, 'contextmenu', (e) => this.onContextMenu(e));
    add(window, 'keydown', (e) => this.onKeyDown(e), { capture: true });
    add(window, 'keyup', (e) => this.onKeyUp(e), { capture: true });
    add(window, 'blur', () => this.onKeyUp(new KeyboardEvent('keyup', { code: 'Space' })));
    const ro = new ResizeObserver(() => this.onResize());
    ro.observe(r);
    this.off.push(() => ro.disconnect());
    this.off.push(onGridChange(() => this.gridChanged()));
  }

  private onResize(): void {
    const w = this.root.clientWidth, h = this.root.clientHeight;
    if (w === this.size.w && h === this.size.h) return;
    const was = this.size;
    this.size = { w, h };
    if (this.fitted && was.w && was.h) {
      this.vp = { ...this.vp, x: this.vp.x + (w - was.w) / 2, y: this.vp.y + (h - was.h) / 2 };
    }
    this.fitIfReady();
    if (coarse()) this.keepTyping();
    this.viewDirty = true;
    this.invalidate();
  }

  private keepTyping(): void {
    const y = this.vp.y - this.typingShift, at = this.editor.at;
    this.typingShift = 0;
    if (at) {
      const sy = at[1] * this.vp.zoom + y;
      const room = Math.max(REVEAL_PAD, this.size.h - REVEAL_PAD - this.editor.node.offsetHeight);
      this.typingShift = Math.max(REVEAL_PAD, Math.min(sy, room)) - sy;
    }
    if (y + this.typingShift !== this.vp.y) this.vp = { ...this.vp, y: y + this.typingShift };
  }

  focus(): void { this.root.focus({ preventScroll: true }); }

  destroy(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.cancelGesture();
    if (this.activated) this.tool_?.deactivate?.(this.ctx);
    this.activated = false;
    this.offClient?.();
    for (const f of this.off.splice(0)) f();
    this.editor.destroy();
    this.renderer.destroy();
    this.readoutEl.remove();
    this.root.parentElement?.classList.remove('has-canvas');
    this.root.remove();
  }
}
