import { newId, type Units } from '../engine/model';
import { t } from '../i18n';
import { el, q, setClass, setHidden, setStyleVar, setText, setTitle } from '../ui/dom';
import { local, setLocal } from '../ui/prefs/store';
import { byFinger, noteFinger, reach } from '../ui/touch';
import { fmt } from './render/geom';
import { Keyed, svgEl } from './render/svg';
import type { CanvasView } from './view';

export interface Guide { id: string; axis: 'x' | 'y'; at: number }

const GRAB_PX = 4;
const GUIDE_REACH = 1e5;

export const RULERS_KEY = 'formchem.showRulers';
export const RULER_UNITS_KEY = 'formchem.rulerUnits';
export const RULER_PX = 20;

const MIN_MAJOR_PX = 56;
const MIN_MINOR_PX = 5;
const PT_PER: Record<Units, number> = { pt: 1, mm: 72 / 25.4, cm: 72 / 2.54, in: 72 };
const UNITS: Units[] = ['pt', 'mm', 'cm', 'in'];

const HTML = `<div class="fc-rulers" aria-hidden="true" hidden>
  <div class="fc-ruler is-h"><div class="fc-ruler-ticks"></div><div class="fc-ruler-marker"></div></div>
  <div class="fc-ruler is-v"><div class="fc-ruler-ticks"></div><div class="fc-ruler-marker"></div></div>
  <button type="button" class="fc-ruler-corner" tabindex="-1"></button>
</div>`;

interface Tick { node: HTMLElement; label: Text; k: number; step: number; pos: number; shown: boolean }

interface Axis {
  horizontal: boolean;
  ruler: HTMLElement;
  ticks: HTMLElement;
  marker: HTMLElement;
  pool: Tick[];
  key: string;
  major: string;
  minor: string;
  mid: string;
  markerAt: number;
  notches: Map<string, { node: HTMLElement; pos: number }>;
}

export function niceStep(min: number): number {
  const e = Math.floor(Math.log10(min));
  const base = 10 ** e;
  for (const m of [1, 2, 5, 10]) if (m * base >= min - 1e-12) return m * base;
  return 10 * base;
}

function labelText(value: number, step: number): string {
  const dec = step < 1 ? Math.min(6, Math.ceil(-Math.log10(step) - 1e-9)) : 0;
  const s = value.toFixed(dec);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

export class Rulers {
  readonly root: HTMLElement;
  private readonly corner: HTMLButtonElement;
  private readonly axes: [Axis, Axis];
  private readonly listeners = new Set<() => void>();
  private shown_ = false;
  private override: Units | 'doc' = 'doc';
  private offClient: (() => void) | null = null;
  private pointerIn = false;
  private readonly guides = new Map<string, Guide[]>();
  private readonly guideLayer: SVGGElement;
  private readonly guideNodes: Keyed<SVGGElement>;
  private drag: { pointer: number; guide: Guide; ruler: HTMLElement } | null = null;

  constructor(private readonly host: HTMLElement, private readonly view: CanvasView) {
    this.root = el(HTML);
    this.corner = q<HTMLButtonElement>(this.root, '.fc-ruler-corner');
    const axis = (sel: string, horizontal: boolean): Axis => {
      const ruler = q(this.root, sel);
      return { horizontal, ruler, ticks: q(ruler, '.fc-ruler-ticks'), marker: q(ruler, '.fc-ruler-marker'), pool: [], key: '', major: '', minor: '', mid: '', markerAt: NaN, notches: new Map() };
    };
    this.axes = [axis('.fc-ruler.is-h', true), axis('.fc-ruler.is-v', false)];
    this.guideLayer = view.docLayer('fc-guides is-off');
    this.guideNodes = new Keyed(this.guideLayer, (id) => svgEl('g', { 'data-guide': id }));
    for (const a of this.axes) {
      a.ruler.addEventListener('pointerdown', (e) => this.down(e, a));
      a.ruler.addEventListener('pointermove', (e) => this.move(e));
      a.ruler.addEventListener('pointerup', (e) => this.up(e));
      a.ruler.addEventListener('pointercancel', (e) => this.up(e));
    }
    const saved = local(RULER_UNITS_KEY);
    if (saved && (UNITS as string[]).includes(saved)) this.override = saved as Units;
    setStyleVar(host, '--fc-ruler-size', `${RULER_PX}px`);
    host.appendChild(this.root);

    this.corner.addEventListener('click', () => this.cycleUnits());
    this.root.addEventListener('wheel', (e) => {
      e.preventDefault();
      view.root.dispatchEvent(new WheelEvent('wheel', e));
    }, { passive: false });
    view.on('viewport', () => this.layout());
    view.on('client', () => this.hook());
    const r = view.root;
    r.addEventListener('pointermove', (e) => this.track(e), { passive: true });
    r.addEventListener('pointerleave', () => { this.pointerIn = false; this.syncMarkers(NaN, NaN); });
    this.hook();
    this.setShown(local(RULERS_KEY) === '1', false);
  }

  shown(): boolean { return this.shown_; }

  toggle(): void { this.setShown(!this.shown_); }

  setShown(on: boolean, persist = true): void {
    if (persist) setLocal(RULERS_KEY, on ? '1' : '0');
    if (on === this.shown_) return;
    this.shown_ = on;
    this.view.setInsets(on ? { top: RULER_PX, left: RULER_PX } : { top: 0, left: 0 });
    for (const a of this.axes) a.key = '';
    if (on) this.layout();
    setClass(this.host, 'has-rulers', on);
    setClass(this.guideLayer, 'is-off', !on);
    setHidden(this.root, !on);
    this.emit();
  }

  guideCount(): number { return this.list().length; }

  clearGuides(): void {
    this.list().length = 0;
    this.syncGuides();
    this.emit();
  }

  private list(): Guide[] {
    const key = this.view.client?.id ?? '';
    let l = this.guides.get(key);
    if (!l) this.guides.set(key, (l = []));
    return l;
  }

  private syncGuides(): void {
    const keep = new Set<string>();
    const [h, v] = this.axes;
    for (const g of this.list()) {
      keep.add(g.id);
      const at = fmt(g.at);
      const a = g.axis === 'x'
        ? { x1: at, x2: at, y1: String(-GUIDE_REACH), y2: String(GUIDE_REACH), class: 'fc-guide' }
        : { x1: String(-GUIDE_REACH), x2: String(GUIDE_REACH), y1: at, y2: at, class: 'fc-guide' };
      this.guideNodes.patch(g.id, [{ tag: 'line', a }]);
      const ax = g.axis === 'x' ? h : v;
      if (!ax.notches.has(g.id)) {
        const node = el('<div class="fc-ruler-notch"></div>');
        ax.ruler.appendChild(node);
        ax.notches.set(g.id, { node, pos: NaN });
      }
    }
    this.guideNodes.keep(keep);
    for (const ax of this.axes) {
      for (const [id, n] of ax.notches) if (!keep.has(id)) { n.node.remove(); ax.notches.delete(id); }
    }
    this.placeNotches();
  }

  private placeNotches(): void {
    const v = this.view.viewport();
    const byId = new Map(this.list().map((g) => [g.id, g]));
    for (const ax of this.axes) {
      for (const [id, n] of ax.notches) {
        const g = byId.get(id);
        if (!g) continue;
        const pos = Math.round(g.at * v.zoom + (ax.horizontal ? v.x : v.y));
        if (pos === n.pos) continue;
        n.pos = pos;
        n.node.style.transform = ax.horizontal ? `translate3d(${pos}px,0,0)` : `translate3d(0,${pos}px,0)`;
      }
    }
  }

  private down(e: PointerEvent, a: Axis): void {
    if (e.button !== 0 || this.drag || !this.view.client) return;
    e.preventDefault();
    const r = this.view.root.getBoundingClientRect(), v = this.view.viewport();
    const s = a.horizontal ? e.clientX - r.left : e.clientY - r.top;
    const pick: Guide['axis'] = a.horizontal ? 'x' : 'y';
    noteFinger(e);
    const away = (x: Guide): number => Math.abs(x.at * v.zoom + (pick === 'x' ? v.x : v.y) - s);
    let g = this.list().filter((x) => x.axis === pick && away(x) <= reach(GRAB_PX)).sort((x, y) => (byFinger() ? away(x) - away(y) : 0))[0];
    if (!g) {
      const p = this.view.toDoc(e.clientX, e.clientY);
      g = a.horizontal ? { id: newId('g'), axis: 'y', at: p[1] } : { id: newId('g'), axis: 'x', at: p[0] };
      this.list().push(g);
    }
    a.ruler.setPointerCapture(e.pointerId);
    this.drag = { pointer: e.pointerId, guide: g, ruler: a.ruler };
    setClass(this.root, 'is-dragging', true);
    this.syncGuides();
  }

  private move(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pointer !== e.pointerId) { this.track(e); return; }
    const p = this.view.toDoc(e.clientX, e.clientY);
    d.guide.at = Math.round((d.guide.axis === 'x' ? p[0] : p[1]) * 100) / 100;
    this.syncGuides();
    this.track(e);
  }

  private up(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pointer !== e.pointerId) return;
    this.drag = null;
    setClass(this.root, 'is-dragging', false);
    if (d.ruler.hasPointerCapture(e.pointerId)) d.ruler.releasePointerCapture(e.pointerId);
    const r = this.view.root.getBoundingClientRect();
    const s = d.guide.axis === 'x' ? e.clientX - r.left : e.clientY - r.top;
    const max = d.guide.axis === 'x' ? r.width : r.height;
    if (e.type === 'pointercancel' || s < RULER_PX || s > max) {
      const l = this.list();
      const i = l.indexOf(d.guide);
      if (i >= 0) l.splice(i, 1);
    }
    this.syncGuides();
    this.emit();
  }

  units(): Units { return this.override === 'doc' ? this.docUnits() : this.override; }

  private docUnits(): Units {
    const u = this.view.client ? this.view.style().units : 'pt';
    return u in PT_PER ? u : 'pt';
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private emit(): void { for (const fn of [...this.listeners]) fn(); }

  private hook(): void {
    this.offClient?.();
    const c = this.view.client;
    this.offClient = c ? c.on((e) => { if (e.type === 'tx' || e.type === 'reset') this.layout(); }) : null;
    this.syncGuides();
    this.layout();
  }

  private cycleUnits(): void {
    const next = UNITS[(UNITS.indexOf(this.units()) + 1) % UNITS.length];
    this.override = next === this.docUnits() ? 'doc' : next;
    setLocal(RULER_UNITS_KEY, this.override === 'doc' ? null : this.override);
    this.layout();
    this.view.focus();
  }

  private layout(): void {
    if (!this.shown_) return;
    const v = this.view.viewport();
    const size = this.view.screenSize();
    const unit = this.units();
    setText(this.corner, unit);
    setTitle(this.corner, this.override === 'doc' ? t('Ruler units follow the drawing; click to change') : t('Ruler units; click to change'));
    this.layoutAxis(this.axes[0], v.x, v.zoom, size.w, unit);
    this.layoutAxis(this.axes[1], v.y, v.zoom, size.h, unit);
    this.placeNotches();
  }

  private layoutAxis(a: Axis, origin: number, zoom: number, length: number, unit: Units): void {
    const key = `${origin},${zoom},${length},${unit}`;
    if (key === a.key) return;
    a.key = key;
    const pxPerUnit = PT_PER[unit] * zoom;
    const step = niceStep(MIN_MAJOR_PX / pxPerUnit);
    const majorPx = step * pxPerUnit;
    const minors = majorPx / 10 >= MIN_MINOR_PX ? 10 : majorPx / 5 >= MIN_MINOR_PX ? 5 : 2;
    const major = `${majorPx.toFixed(3)}px`, minor = `${(majorPx / minors).toFixed(3)}px`, mid = minors === 10 ? `${(majorPx / 2).toFixed(3)}px` : major;
    if (major !== a.major) { a.major = major; setStyleVar(a.ruler, '--fc-ruler-major', major); }
    if (minor !== a.minor) { a.minor = minor; setStyleVar(a.ruler, '--fc-ruler-minor', minor); }
    if (mid !== a.mid) { a.mid = mid; setStyleVar(a.ruler, '--fc-ruler-mid', mid); }

    const k0 = Math.floor(-origin / majorPx), k1 = Math.ceil((length - origin) / majorPx);
    const count = Math.max(0, k1 - k0 + 1);
    if (count > a.pool.length) this.grow(a, count + 4);
    const n = a.pool.length;
    const used = new Set<number>();
    for (let k = k0; k <= k1; k++) {
      const i = ((k % n) + n) % n;
      used.add(i);
      const tk = a.pool[i];
      const pos = Math.round((origin + k * majorPx) * 100) / 100;
      if (tk.k !== k || tk.step !== step) {
        tk.k = k;
        tk.step = step;
        const text = labelText(k * step, step);
        if (tk.label.data !== text) tk.label.data = text;
      }
      if (tk.pos !== pos) {
        tk.pos = pos;
        tk.node.style.transform = a.horizontal ? `translate3d(${pos}px,0,0)` : `translate3d(0,${pos}px,0)`;
      }
      if (!tk.shown) { tk.shown = true; tk.node.hidden = false; }
    }
    a.pool.forEach((tk, i) => { if (!used.has(i) && tk.shown) { tk.shown = false; tk.node.hidden = true; } });
  }

  private grow(a: Axis, to: number): void {
    const fresh: Tick[] = [];
    while (a.pool.length + fresh.length < to) {
      const node = el('<div class="fc-ruler-tick" hidden><span class="fc-ruler-label"></span></div>');
      const label = document.createTextNode('');
      node.firstElementChild!.appendChild(label);
      fresh.push({ node, label, k: NaN, step: NaN, pos: NaN, shown: false });
    }
    a.ticks.append(...fresh.map((f) => f.node));
    a.pool.push(...fresh);
    for (const tk of a.pool) tk.k = NaN;
  }

  private track(e: PointerEvent): void {
    if (!this.shown_) return;
    this.pointerIn = true;
    const r = this.view.root.getBoundingClientRect();
    this.syncMarkers(e.clientX - r.left, e.clientY - r.top);
  }

  private syncMarkers(x: number, y: number): void {
    const [h, v] = this.axes;
    this.place(h, this.pointerIn ? x : NaN);
    this.place(v, this.pointerIn ? y : NaN);
  }

  private place(a: Axis, at: number): void {
    const p = Number.isFinite(at) ? Math.round(at) : NaN;
    if (p === a.markerAt || (Number.isNaN(p) && Number.isNaN(a.markerAt))) return;
    a.markerAt = p;
    setClass(a.marker, 'is-on', Number.isFinite(p));
    if (Number.isFinite(p)) a.marker.style.transform = a.horizontal ? `translate3d(${p}px,0,0)` : `translate3d(0,${p}px,0)`;
  }
}
