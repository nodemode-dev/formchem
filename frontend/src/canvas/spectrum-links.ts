import { isFragment, resolveStyle, type FormChemDocument, type Id, type SpectrumObject } from '../engine/model';
import { marksLinkedTo } from '../chem/spectrum-ops';
import { fmt, inflate } from './render/geom';
import { spectrumMarks, type PlotMark } from './render/spectrum';
import { spectrumCache } from './render/spectrum-data';
import { patchChildren, specKey, type NodeSpec } from './render/svg';
import type { CanvasView } from './view';

export interface MarkRef { spectrum: Id; mark: Id }
export interface AtomGroup { frag: Id; atoms: Id[] }
export type FocusSource = 'page' | 'panel' | 'link';
export interface LinkFocus { marks: MarkRef[]; atoms: AtomGroup[]; source: FocusSource }

const NONE: LinkFocus = { marks: [], atoms: [], source: 'page' };
const PAD_PT = 1.2;

class LinkStore {
  private now: LinkFocus = NONE;
  private pendingAtoms: AtomGroup | null = null;
  private listeners = new Set<() => void>();

  get focus(): LinkFocus { return this.now; }
  get pending(): AtomGroup | null { return this.pendingAtoms; }

  set(next: LinkFocus | null): void {
    const f = next ?? NONE;
    if (JSON.stringify(f) === JSON.stringify(this.now)) return;
    this.now = f;
    this.emit();
  }

  clear(source: FocusSource): void {
    if (this.now.source === source && (this.now.marks.length || this.now.atoms.length)) this.set(null);
  }

  setPending(group: AtomGroup | null): void {
    if (JSON.stringify(group) === JSON.stringify(this.pendingAtoms)) return;
    this.pendingAtoms = group;
    this.emit();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private emit(): void {
    for (const fn of [...this.listeners]) fn();
  }
}

export const spectrumLinks = new LinkStore();

const markCache = new WeakMap<SpectrumObject, { epoch: number; doc: FormChemDocument; marks: PlotMark[] }>();

export function marksOf(doc: FormChemDocument, obj: SpectrumObject): PlotMark[] {
  const hit = markCache.get(obj);
  if (hit && hit.epoch === spectrumCache.epoch && hit.doc === doc) return hit.marks;
  const style = resolveStyle(doc, obj);
  const marks = spectrumMarks(doc, obj, style, obj.color ?? style.foreground);
  markCache.set(obj, { epoch: spectrumCache.epoch, doc, marks });
  return marks;
}

export function pageSpectra(doc: FormChemDocument, page: { order: Id[] } | null): SpectrumObject[] {
  const out: SpectrumObject[] = [];
  const walk = (ids: readonly Id[], depth: number): void => {
    for (const id of ids) {
      const o = doc.objects[id];
      if (!o || o.hidden || depth > 32) continue;
      if (o.kind === 'spectrum') out.push(o);
      else if (o.kind === 'group') walk(o.children, depth + 1);
    }
  };
  if (page) walk(page.order, 0);
  return out;
}

export function focusForAtom(spectra: SpectrumObject[], frag: Id, atom: Id, source: FocusSource): LinkFocus {
  const marks: MarkRef[] = [];
  for (const s of spectra) {
    for (const m of marksLinkedTo(s, frag, atom)) marks.push({ spectrum: s.id, mark: m });
  }
  return { marks, atoms: [{ frag, atoms: [atom] }], source };
}

export function focusForMark(obj: SpectrumObject, mark: Id, atoms: { object: Id; atoms: Id[] } | undefined, source: FocusSource): LinkFocus {
  return { marks: [{ spectrum: obj.id, mark }], atoms: atoms ? [{ frag: atoms.object, atoms: atoms.atoms }] : [], source };
}

export class SpectrumLinkLayer {
  private readonly layer: SVGGElement;
  private key = '';
  private readonly offs: (() => void)[] = [];
  private overSpectrum: Id | null = null;

  constructor(private readonly view: CanvasView) {
    this.layer = view.docLayer('fc-spec-links');
    this.offs.push(spectrumLinks.subscribe(() => this.draw()));
    this.offs.push(view.on('hover', () => this.hovered()));
    this.offs.push(view.on('client', () => { spectrumLinks.set(null); this.draw(); }));
    this.offs.push(spectrumCache.subscribe(() => this.draw()));
    const move = (e: PointerEvent): void => this.pointer(e);
    const leave = (): void => { this.overSpectrum = null; spectrumLinks.clear('page'); };
    view.root.addEventListener('pointermove', move, { passive: true });
    view.root.addEventListener('pointerleave', leave);
    this.offs.push(() => { view.root.removeEventListener('pointermove', move); view.root.removeEventListener('pointerleave', leave); });
  }

  private doc(): FormChemDocument | null {
    return this.view.client ? this.view.doc : null;
  }

  private hovered(): void {
    const doc = this.doc();
    const h = this.view.hover();
    if (!doc) return;
    if (h.kind === 'object' && doc.objects[h.object]?.kind === 'spectrum') {
      this.overSpectrum = h.object;
      return;
    }
    this.overSpectrum = null;
    if (h.kind === 'atom') {
      const f = focusForAtom(pageSpectra(doc, this.view.page()), h.frag, h.atom, 'page');
      if (f.marks.length) { spectrumLinks.set(f); return; }
    }
    spectrumLinks.clear('page');
  }

  private pointer(e: PointerEvent): void {
    const doc = this.doc();
    const id = this.overSpectrum;
    if (!doc || !id) return;
    const obj = doc.objects[id];
    if (obj?.kind !== 'spectrum') return;
    const p = this.view.toDoc(e.clientX, e.clientY);
    const tol = 2 / Math.max(this.view.viewport().zoom, 0.05);
    const found = marksOf(doc, obj).find((m) => {
      const b = inflate(m.hit, tol);
      return p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h;
    });
    if (found) spectrumLinks.set(focusForMark(obj, found.id, found.atoms, 'page'));
    else spectrumLinks.clear('page');
  }

  draw(): void {
    const doc = this.doc();
    const specs: NodeSpec[] = [];
    if (doc) {
      const f = spectrumLinks.focus;
      const ring = (frag: Id, ids: Id[], cls: string): void => {
        const fr = doc.objects[frag];
        if (!isFragment(fr)) return;
        const r = resolveStyle(doc, fr).bond_length * 0.34;
        for (const a of ids) {
          const at = fr.atoms[a];
          if (at) specs.push({ tag: 'circle', a: { cx: fmt(at.x), cy: fmt(at.y), r: fmt(r), class: cls } });
        }
      };
      for (const g of f.atoms) ring(g.frag, g.atoms, 'fc-spec-link-atom');
      const pend = spectrumLinks.pending;
      if (pend) ring(pend.frag, pend.atoms, 'fc-spec-link-atom is-pending');
      const page = this.view.page();
      const shown = new Set(pageSpectra(doc, page).map((s) => s.id));
      for (const m of f.marks) {
        const obj = doc.objects[m.spectrum];
        if (obj?.kind !== 'spectrum' || !shown.has(obj.id)) continue;
        const mk = marksOf(doc, obj).find((k) => k.id === m.mark);
        if (!mk) continue;
        const b = inflate(mk.hit, PAD_PT);
        specs.push({ tag: 'rect', a: { x: fmt(b.x), y: fmt(b.y), width: fmt(b.w), height: fmt(b.h), rx: fmt(PAD_PT), class: 'fc-spec-link-mark' } });
      }
    }
    const key = specKey(specs);
    if (key === this.key) return;
    this.key = key;
    patchChildren(this.layer, specs);
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.layer.remove();
  }
}

export function mountSpectrumLinks(view: CanvasView): SpectrumLinkLayer {
  return new SpectrumLinkLayer(view);
}
