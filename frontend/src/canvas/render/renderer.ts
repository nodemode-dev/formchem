import type { Atom, Bond, Derived, DerivedFragment, DocObject, FormChemDocument, Fragment, Id, Page, Style, TextObject, CaptionObject } from '../../engine/model';
import { resolveStyle } from '../../engine/model';
import { applyOps, touched } from '../../engine/ops';
import type { Hit, RenderDisplay, RenderState, Renderer, Viewport } from '../types';
import { atomColour, atomView, type AtomView } from './atom';
import { bondHalfWidth, bondView, circleView, segmentsCross, type BondCtx, type Cut } from './bond';
import { fmt, union, type Box, type V } from './geom';
import { mediaCache } from './image';
import type { Neighbour, ShownStyle } from './label';
import { measure } from './measure';
import { docChem, kindDef, objectDeps, OBJECT_KINDS, type ChemGeometry, type ObjectCtx } from './objects';
import { MarkLayer, type Geometry, type Mark } from './overlay';
import { perceive, type Topology } from './rings';
import { Keyed, setAttrs, svgEl, type NodeSpec } from './svg';
import { ChemMarks, type MarkFragment } from './marks-layer';
import { marksView, type MarksView } from '../marks-options';
import { implicitHydrogens } from './valence';

interface AtomRec { ref: Atom; h: number; view: AtomView }

interface FragRec {
  frag: Fragment | null;
  styleRefs: unknown[];
  style: Style;
  styleKey: string;
  colour: string;
  epoch: number;
  topo: Topology;
  derived: DerivedFragment | undefined;
  derivedFor: Fragment | null;
  atoms: Map<Id, AtomRec>;
  bonds: Map<Id, Bond>;
  cross: Map<Id, Set<Id>>;
  gBonds: SVGGElement;
  gAtoms: SVGGElement;
  bondNodes: Keyed;
  atomNodes: Keyed;
  circleNodes: Keyed;
}

interface ObjRec { ref: DocObject; styleRefs: unknown[]; style: Style; styleKey: string; epoch: number; deps: unknown[]; box: Box | null }

type TextLike = TextObject | CaptionObject;

export interface RenderStats { fragments: number; atoms: number; bonds: number; objects: number; patched: number; ms: number }

export interface FormChemRenderer extends Renderer {
  setPage(id: Id | null): void;
  stats(): RenderStats;
  objectBox(id: Id): Box | null;
}

const LAYERS = ['page', 'objects', 'bonds', 'atoms', 'text', 'stereo', 'selection', 'hover', 'warnings', 'preview'] as const;
type LayerName = (typeof LAYERS)[number];
const MARK_LAYERS: ReadonlySet<LayerName> = new Set<LayerName>(['selection', 'hover', 'warnings', 'preview']);

function effectiveDoc(state: RenderState): FormChemDocument {
  if (!state.preview?.length) return state.doc;
  try {
    return applyOps(state.doc, state.preview).doc;
  } catch {
    return state.doc;
  }
}

function flatten(doc: FormChemDocument, ids: readonly Id[], out: Id[] = [], seen = new Set<Id>()): Id[] {
  for (const id of ids) {
    const o = doc.objects[id];
    if (!o || o.hidden || seen.has(id)) continue;
    seen.add(id);
    if (o.kind === 'group') flatten(doc, o.children, out, seen);
    else out.push(id);
  }
  return out;
}

type Seg = { id: Id; a: Id; b: Id; p: V; q: V; x0: number; x1: number; y0: number; y1: number };

function segOf(frag: Fragment, b: Bond): Seg | null {
  const p = frag.atoms[b.a], q = frag.atoms[b.b];
  if (!p || !q) return null;
  return { id: b.id, a: b.a, b: b.b, p: [p.x, p.y], q: [q.x, q.y], x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y) };
}

function crosses(s: Seg, t: Seg): boolean {
  if (s.a === t.a || s.a === t.b || s.b === t.a || s.b === t.b) return false;
  if (s.x1 < t.x0 || t.x1 < s.x0 || s.y1 < t.y0 || t.y1 < s.y0) return false;
  return segmentsCross(s.p, s.q, t.p, t.q);
}

function crossingsOf(frag: Fragment, b: Bond): Set<Id> {
  const out = new Set<Id>();
  const s = segOf(frag, b);
  if (!s) return out;
  const atoms = frag.atoms;
  for (const id in frag.bonds) {
    const o = frag.bonds[id];
    if (o.a === s.a || o.a === s.b || o.b === s.a || o.b === s.b) continue;
    const p = atoms[o.a], q = atoms[o.b];
    if (!p || !q) continue;
    if ((p.x < s.x0 && q.x < s.x0) || (p.x > s.x1 && q.x > s.x1) || (p.y < s.y0 && q.y < s.y0) || (p.y > s.y1 && q.y > s.y1)) continue;
    if (segmentsCross(s.p, s.q, [p.x, p.y], [q.x, q.y])) out.add(id);
  }
  return out;
}

function allCrossings(frag: Fragment): Map<Id, Set<Id>> {
  const segs = Object.values(frag.bonds).map((b) => segOf(frag, b)).filter((s): s is Seg => !!s).sort((p, q) => p.x0 - q.x0);
  const out = new Map<Id, Set<Id>>();
  const link = (x: Id, y: Id): void => {
    let s = out.get(x);
    if (!s) out.set(x, (s = new Set()));
    s.add(y);
  };
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length && segs[j].x0 <= segs[i].x1; j++) {
      if (crosses(segs[i], segs[j])) {
        link(segs[i].id, segs[j].id);
        link(segs[j].id, segs[i].id);
      }
    }
  }
  return out;
}

const SWEEP_AT = 48;

function sameSet(a: ReadonlySet<Id>, b: ReadonlySet<Id> | undefined): boolean {
  if (!b || a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

const sameList =(a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

function inOrder(parent: Element, want: readonly Element[]): void {
  let next: ChildNode | null = parent.firstChild;
  for (const n of want) {
    if (n === next) { next = n.nextSibling; continue; }
    parent.insertBefore(n, next);
  }
}

export function shownStyle(style: Style, d: RenderDisplay | undefined): ShownStyle {
  if (!d) return style;
  const out: ShownStyle = { ...style };
  if (d.colorByElement) out.color_by_element = true;
  if (d.aromaticCircle) out.aromatic_circle = true;
  if (d.carbonLabels === 'terminal' && out.terminal_carbon === 'line') out.terminal_carbon = 'ch3';
  if (d.carbonLabels === 'all') out.all_carbons = true;
  if (d.stereoLabels && out.stereo_labels === 'none') out.stereo_labels = 'cip';
  return out;
}

export function createRenderer(): FormChemRenderer {
  let svg: SVGSVGElement | null = null;
  let root: SVGGElement | null = null;
  let marksSvg: SVGSVGElement | null = null;
  let marksRoot: SVGGElement | null = null;
  const layers = {} as Record<LayerName, SVGGElement>;
  let pageRect: SVGRectElement | null = null;
  let pageId: Id | null = null;
  let last: RenderState | null = null;
  let doc: FormChemDocument | null = null;
  let order: Id[] = [];
  const frags = new Map<Id, FragRec>();
  const texts = new Map<Id, ObjRec>();
  let textNodes: Keyed | null = null;
  const objs = new Map<Id, ObjRec>();
  let objNodes: Keyed | null = null;
  let derivedNow: Derived | null = null;
  let mediaWatch: (() => void) | null = null;
  let kindWatch: (() => void)[] = [];
  let scaleNow = 1;
  let selection: MarkLayer | null = null;
  let hover: MarkLayer | null = null;
  let warnings: MarkLayer | null = null;
  let preview: MarkLayer | null = null;
  let overlayInputs: unknown[] = [];
  let stats: RenderStats = { fragments: 0, atoms: 0, bonds: 0, objects: 0, patched: 0, ms: 0 };
  let fontWatch: (() => void) | null = null;
  let display: RenderDisplay | undefined;
  let chemMarks: ChemMarks | null = null;
  let stereoInputs: unknown[] = [];

  const styleFor = (d: FormChemDocument, obj: DocObject, prev: { styleRefs: unknown[]; style: Style; styleKey: string } | undefined): { styleRefs: unknown[]; style: Style; styleKey: string } => {
    const refs = [d.style, d.presets, obj.style, display];
    if (prev && sameList(prev.styleRefs, refs)) return prev;
    const style = shownStyle(resolveStyle(d, obj), display);
    const styleKey = JSON.stringify(style);
    if (prev && prev.styleKey === styleKey) return { styleRefs: refs, style: prev.style, styleKey };
    return { styleRefs: refs, style, styleKey };
  };

  function newFrag(id: Id): FragRec {
    const gBonds = svgEl('g', { class: 'fc-frag-bonds', 'data-id': id });
    const gAtoms = svgEl('g', { class: 'fc-frag-atoms', 'data-id': id });
    layers.bonds.appendChild(gBonds);
    layers.atoms.appendChild(gAtoms);
    const circles = svgEl('g', { class: 'fc-circles' });
    gBonds.appendChild(circles);
    return {
      frag: null, styleRefs: [], style: resolveStyle(doc!), styleKey: '', colour: '', epoch: -1,
      topo: { adj: new Map(), rings: [], bondRings: new Map(), atomRings: new Map() },
      derived: undefined, derivedFor: null,
      atoms: new Map(), bonds: new Map(), cross: new Map(), gBonds, gAtoms,
      bondNodes: new Keyed(gBonds, (bid) => svgEl('g', { class: 'fc-bond', 'data-id': bid })),
      atomNodes: new Keyed(gAtoms, (aid) => svgEl('g', { class: 'fc-atom', 'data-id': aid })),
      circleNodes: new Keyed(circles, (k) => svgEl('g', { class: 'fc-ring', 'data-ring': k })),
    };
  }

  function neighbours(rec: FragRec, frag: Fragment, atom: Id): Neighbour[] {
    const out: Neighbour[] = [];
    for (const n of rec.topo.adj.get(atom) ?? []) {
      const a = frag.atoms[n.atom];
      const b = frag.bonds[n.bond];
      if (a && b) out.push({ atom: a, bond: b });
    }
    return out;
  }

  function syncFragment(id: Id, frag: Fragment, derived: DerivedFragment | undefined, fresh: boolean): number {
    let rec = frags.get(id);
    if (!rec) {
      rec = newFrag(id);
      frags.set(id, rec);
    }
    const st = styleFor(doc!, frag, rec);
    const styleChanged = st.styleKey !== rec.styleKey;
    const epochChanged = rec.epoch !== measure.epoch;
    const derivedChanged = fresh && derived !== rec.derived;
    if (rec.frag === frag && !styleChanged && !epochChanged && !derivedChanged) return 0;

    const prevFrag = rec.frag;
    const full = !prevFrag || styleChanged || epochChanged;
    rec.styleRefs = st.styleRefs;
    rec.style = st.style;
    rec.styleKey = st.styleKey;
    rec.epoch = measure.epoch;
    const colour = frag.color ?? rec.style.foreground;
    const colourChanged = colour !== rec.colour;
    rec.colour = colour;
    if (styleChanged) {
      const lw = `--fc-lw:${fmt(rec.style.line_width)}px`;
      rec.gBonds.setAttribute('style', lw);
      rec.gAtoms.setAttribute('style', lw);
    }

    const d0 = new Set<Id>();
    let topoChanged = !prevFrag;
    const oldTopo = rec.topo;
    if (prevFrag && prevFrag.bonds !== frag.bonds) {
      for (const [bid, b] of Object.entries(frag.bonds)) {
        const old = rec.bonds.get(bid);
        if (old === b) continue;
        d0.add(b.a);
        d0.add(b.b);
        if (!old || old.a !== b.a || old.b !== b.b) topoChanged = true;
        if (old) {
          d0.add(old.a);
          d0.add(old.b);
        }
      }
      for (const [bid, old] of rec.bonds) {
        if (frag.bonds[bid]) continue;
        topoChanged = true;
        d0.add(old.a);
        d0.add(old.b);
      }
    }
    if (prevFrag && prevFrag.atoms !== frag.atoms) {
      for (const aid in frag.atoms) if (rec.atoms.get(aid)?.ref !== frag.atoms[aid]) d0.add(aid);
      for (const aid of rec.atoms.keys()) if (!frag.atoms[aid]) d0.add(aid);
    }
    if (topoChanged || full) rec.topo = perceive(frag);

    if (derivedChanged) {
      rec.derived = derived;
      rec.derivedFor = frag;
      const imp = derived?.implicit_h;
      if (imp) for (const [aid, r] of rec.atoms) if (imp[aid] !== undefined && imp[aid] !== r.h && !frag.atoms[aid]?.hydrogens) d0.add(aid);
    }

    const labelDirty = new Set<Id>();
    const bondDirty = new Set<Id>();
    if (full || colourChanged) {
      for (const aid of Object.keys(frag.atoms)) labelDirty.add(aid);
      for (const bid of Object.keys(frag.bonds)) bondDirty.add(bid);
    } else {
      for (const aid of d0) {
        labelDirty.add(aid);
        for (const n of rec.topo.adj.get(aid) ?? []) labelDirty.add(n.atom);
        for (const n of oldTopo.adj.get(aid) ?? []) labelDirty.add(n.atom);
      }
      for (const aid of labelDirty) for (const n of rec.topo.adj.get(aid) ?? []) bondDirty.add(n.bond);
      for (const topo of topoChanged ? [rec.topo, oldTopo] : [rec.topo]) {
        for (const aid of d0) for (const ri of topo.atomRings.get(aid) ?? []) for (const bid of topo.rings[ri].bonds) bondDirty.add(bid);
      }
      if (prevFrag?.bonds !== frag.bonds) for (const bid in frag.bonds) if (rec.bonds.get(bid) !== frag.bonds[bid]) bondDirty.add(bid);
    }

    const useDerived = rec.derivedFor === frag ? rec.derived?.implicit_h : undefined;
    let patched = 0;
    for (const aid of labelDirty) {
      const atom = frag.atoms[aid];
      if (!atom) {
        rec.atoms.delete(aid);
        rec.atomNodes.drop(aid);
        continue;
      }
      const nbrs = neighbours(rec, frag, aid);
      const h = atom.hydrogens ?? useDerived?.[aid] ?? implicitHydrogens(atom, nbrs.map((n) => n.bond));
      const view = atomView(atom, nbrs, rec.style, h, atomColour(atom, rec.style, frag.color));
      rec.atoms.set(aid, { ref: atom, h, view });
      if (!view.specs.length) rec.atomNodes.drop(aid);
      else if (rec.atomNodes.patch(aid, view.specs)) patched++;
    }

    const circled = new Set<number>();
    if (rec.style.aromatic_circle) {
      rec.topo.rings.forEach((r, i) => {
        if (r.bonds.length >= 5 && r.bonds.every((bid) => frag.bonds[bid]?.order === 1.5)) circled.add(i);
      });
    }
    const ctx: BondCtx = {
      frag, style: rec.style, topo: rec.topo, circled, colour,
      view: (aid) => rec!.atoms.get(aid)?.view,
    };
    if (full || colourChanged) {
      rec.cross = allCrossings(frag);
    } else if (bondDirty.size > SWEEP_AT) {
      const old = rec.cross;
      rec.cross = allCrossings(frag);
      for (const [x, set] of old) if (!bondDirty.has(x) && !sameSet(set, rec.cross.get(x))) bondDirty.add(x);
      for (const x of rec.cross.keys()) if (!old.has(x)) bondDirty.add(x);
    } else {
      const extra: Id[] = [];
      for (const bid of bondDirty) {
        const old = rec.cross.get(bid);
        const b = frag.bonds[bid];
        const now = b ? crossingsOf(frag, b) : new Set<Id>();
        if (old) for (const x of old) if (!now.has(x)) {
          rec.cross.get(x)?.delete(bid);
          extra.push(x);
        }
        for (const x of now) {
          extra.push(x);
          let set = rec.cross.get(x);
          if (!set) rec.cross.set(x, (set = new Set()));
          set.add(bid);
        }
        if (now.size) rec.cross.set(bid, now);
        else rec.cross.delete(bid);
      }
      for (const x of extra) bondDirty.add(x);
    }
    const cutsFor = (bond: Bond): Cut[] => {
      const out: Cut[] = [];
      const z = bond.z ?? 0;
      for (const x of rec!.cross.get(bond.id) ?? []) {
        const o = frag.bonds[x];
        if (!o) continue;
        const oz = o.z ?? 0;
        if (oz < z || (oz === z && o.id < bond.id)) continue;
        const p = frag.atoms[o.a], q = frag.atoms[o.b];
        const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        out.push({ o: [p.x, p.y], u: [(q.x - p.x) / len, (q.y - p.y) / len], half: rec!.style.margin_width + bondHalfWidth(o, rec!.style) });
      }
      return out;
    };

    let zMoved = false;
    for (const bid of bondDirty) {
      const bond = frag.bonds[bid];
      if (!bond) {
        rec.bondNodes.drop(bid);
        continue;
      }
      if ((bond.z ?? 0) !== (rec.bonds.get(bid)?.z ?? 0)) zMoved = true;
      const specs = bondView(bond, { ...ctx, colour: bond.color ?? colour }, cutsFor(bond));
      if (!specs.length) rec.bondNodes.drop(bid);
      else if (rec.bondNodes.patch(bid, specs)) patched++;
    }
    for (const bid of rec.bonds.keys()) if (!frag.bonds[bid]) rec.bondNodes.drop(bid);
    if (prevFrag?.bonds !== frag.bonds) rec.bonds = new Map(Object.entries(frag.bonds));
    if (zMoved) {
      const sorted = Object.values(frag.bonds).sort((p, q) => (p.z ?? 0) - (q.z ?? 0));
      for (const b of sorted) {
        const node = rec.bondNodes.nodes.get(b.id)?.node;
        if (node) rec.gBonds.appendChild(node);
      }
    }

    const ringKeys = new Set<string>();
    for (const ri of circled) {
      const ring = rec.topo.rings[ri];
      ringKeys.add(ring.key);
      rec.circleNodes.patch(ring.key, circleView(frag, rec.topo, ri, rec.style, colour));
    }
    rec.circleNodes.keep(ringKeys);
    rec.frag = frag;
    return patched;
  }

  function dropFragment(id: Id): void {
    const rec = frags.get(id);
    if (!rec) return;
    rec.gBonds.remove();
    rec.gAtoms.remove();
    frags.delete(id);
  }

  const chem: ChemGeometry = {
    atomPos: (f, a) => geometry.atomPos(f, a) ?? (doc ? docChem(doc).atomPos(f, a) : null),
    lonePair: (f, a, i) => frags.get(f)?.atoms.get(a)?.view.pairs[i] ?? null,
    bondLength: (f) => frags.get(f)?.style.bond_length ?? (doc ? docChem(doc).bondLength(f) : 14.4),
  };

  const ctxFor = (obj: DocObject, style: Style): ObjectCtx => ({
    doc: doc!,
    style,
    colour: obj.color ?? style.foreground,
    chem,
    derived: derivedNow,
    boxOf: (id) => geometry.objectBox(id),
    media: (m) => mediaCache.ref(doc!, m),
    scale: scaleNow,
  });

  function syncObject(id: Id, obj: DocObject, recs: Map<Id, ObjRec>, nodes: Keyed): number {
    const def = kindDef(obj.kind);
    if (!def) {
      recs.delete(id);
      nodes.drop(id);
      return 0;
    }
    const prev = recs.get(id);
    const st = styleFor(doc!, obj, prev);
    const deps = objectDeps(obj, doc!);
    if (def.derived) deps.push(derivedNow);
    if (def.scaled) deps.push(scaleNow);
    if (prev && prev.ref === obj && prev.styleKey === st.styleKey && prev.epoch === measure.epoch && sameList(prev.deps, deps)) return 0;
    let view: { specs: NodeSpec[]; box: Box | null };
    try {
      view = def.view(obj as never, ctxFor(obj, st.style));
    } catch {
      view = { specs: [], box: null };
    }
    recs.set(id, { ref: obj, styleRefs: st.styleRefs, style: st.style, styleKey: st.styleKey, epoch: measure.epoch, deps, box: view.box });
    return nodes.patch(id, view.specs) ? 1 : 0;
  }

  const syncText = (id: Id, obj: TextLike): number => syncObject(id, obj, texts, textNodes!);

  function contentBounds(d: FormChemDocument, ids: readonly Id[]): Box | null {
    const boxes: Box[] = [];
    for (const id of ids) {
      const b = geometry.objectBox(id);
      if (b) boxes.push(b);
    }
    void d;
    return union(boxes);
  }

  function syncPage(d: FormChemDocument, page: Page): void {
    if (!pageRect) return;
    const style = resolveStyle(d);
    let box: Box;
    if (page.size === 'auto') {
      const m = page.margins ?? 36;
      const c = contentBounds(d, order) ?? { x: 0, y: 0, w: 0, h: 0 };
      box = { x: c.x - m, y: c.y - m, w: c.w + 2 * m, h: c.h + 2 * m };
    } else {
      box = { x: 0, y: 0, w: page.size.w, h: page.size.h };
    }
    const fill = page.background === null ? style.background : page.background ?? style.background;
    setAttrs(pageRect, { x: fmt(box.x), y: fmt(box.y), width: fmt(box.w), height: fmt(box.h), fill, class: page.background === null ? 'fc-page fc-page-clear' : 'fc-page' });
  }

  const geometry: Geometry = {
    bondLength: (f) => frags.get(f)?.style.bond_length ?? 14.4,
    atomPos(f, a) {
      const atom = frags.get(f)?.frag?.atoms[a];
      return atom ? [atom.x, atom.y] : null;
    },
    atomBox: (f, a) => frags.get(f)?.atoms.get(a)?.view.box ?? null,
    bondEnds(f, b) {
      const frag = frags.get(f)?.frag;
      const bond = frag?.bonds[b];
      if (!frag || !bond) return null;
      const p = frag.atoms[bond.a], q = frag.atoms[bond.b];
      return p && q ? [[p.x, p.y] as V, [q.x, q.y] as V] : null;
    },
    objectBox(id) {
      const t = texts.get(id) ?? objs.get(id);
      if (t) return t.box;
      const rec = frags.get(id);
      if (rec?.frag) {
        const boxes: Box[] = [];
        for (const a of Object.values(rec.frag.atoms)) {
          const lb = rec.atoms.get(a.id)?.view.box;
          boxes.push(lb ?? { x: a.x, y: a.y, w: 0, h: 0 });
        }
        return union(boxes);
      }
      const o = doc?.objects[id];
      if (o?.kind === 'group') {
        const kids = flatten(doc!, o.children).map((k) => geometry.objectBox(k)).filter((b): b is Box => !!b);
        return union(kids);
      }
      return null;
    },
  };

  function splitKey(k: string): [Id, Id] | null {
    const i = k.indexOf('/');
    return i > 0 ? [k.slice(0, i), k.slice(i + 1)] : null;
  }

  function hoverMarks(h: Hit): Mark[] {
    if (h.kind === 'atom') return [{ kind: 'atom', frag: h.frag, id: h.atom }];
    if (h.kind === 'bond') return [{ kind: 'bond', frag: h.frag, id: h.bond }];
    if (h.kind === 'object') return [{ kind: 'object', id: h.object }];
    return [];
  }

  function syncOverlays(state: RenderState, d: FormChemDocument): void {
    const inputs = [d, state.selection, state.hover, state.derived, state.preview, state.display];
    if (sameList(inputs, overlayInputs)) return;
    overlayInputs = inputs;
    const sel: Mark[] = [];
    for (const k of state.selection.atoms) {
      const s = splitKey(k);
      if (s) sel.push({ kind: 'atom', frag: s[0], id: s[1] });
    }
    for (const k of state.selection.bonds) {
      const s = splitKey(k);
      if (s) sel.push({ kind: 'bond', frag: s[0], id: s[1] });
    }
    for (const id of state.selection.objects) sel.push({ kind: 'object', id });
    selection!.sync(sel, geometry);
    hover!.sync(hoverMarks(state.hover), geometry);

    const warn: Mark[] = [];
    if (state.derived && (state.display?.valenceWarnings ?? true)) {
      for (const [fid, df] of Object.entries(state.derived.fragments)) {
        const frag = frags.get(fid)?.frag;
        if (!frag) continue;
        for (const e of df.valence_errors ?? []) {
          const atom = frag.atoms[e.atom];
          if (atom && !atom.ignore_warnings) warn.push({ kind: 'atom', frag: fid, id: e.atom });
        }
      }
    }
    warnings!.sync(warn, geometry);

    const pv: Mark[] = [];
    if (state.preview?.length) {
      const t = touched(state.preview);
      for (const [oid, r] of t.objects) {
        if (!frags.has(oid) && !texts.has(oid) && !objs.has(oid)) continue;
        if (r.whole && !r.atoms.size && !r.bonds.size) pv.push({ kind: 'object', id: oid });
        for (const a of r.atoms) if (d.objects[oid] && (d.objects[oid] as Fragment).atoms?.[a]) pv.push({ kind: 'atom', frag: oid, id: a });
        for (const b of r.bonds) if (d.objects[oid] && (d.objects[oid] as Fragment).bonds?.[b]) pv.push({ kind: 'bond', frag: oid, id: b });
      }
    }
    preview!.sync(pv, geometry);
  }

  function syncStereo(state: RenderState, d: FormChemDocument): void {
    const disp = state.display;
    const fallback = marksView();
    const view: MarksView = { enhanced: disp?.enhancedStereo ?? fallback.enhanced, query: disp?.queryMarks ?? fallback.query, groupColours: disp?.groupColours ?? fallback.groupColours };
    const inputs = [d, state.derived, disp, measure.epoch, view.enhanced, view.query, view.groupColours];
    if (!chemMarks || sameList(inputs, stereoInputs)) return;
    stereoInputs = inputs;
    const list: MarkFragment[] = [];
    for (const [fid, rec] of frags) {
      if (rec.frag) list.push({ id: fid, frag: rec.frag, style: rec.style, colour: rec.colour, cip: rec.derivedFor === rec.frag ? rec.derived?.cip : undefined });
    }
    chemMarks.sync(d.objects, list, (f, a) => frags.get(f)?.atoms.get(a)?.view.box ?? null, view, measure.epoch);
  }

  function render(state: RenderState): void {
    if (!svg) return;
    const t0 = performance.now();
    const d = effectiveDoc(state);
    doc = d;
    display = state.display;
    derivedNow = state.derived;
    const page = d.pages.find((p) => p.id === pageId) ?? d.pages[0];
    const ids = page ? flatten(d, page.order) : [];
    let patched = 0;
    const live = new Set<Id>();
    const fresh = !!state.derived && state.derived.rev === state.rev && !state.preview?.length;
    for (const id of ids) {
      const o = d.objects[id];
      live.add(id);
      if (o.kind === 'fragment') patched += syncFragment(id, o, state.derived?.fragments[id], fresh);
    }
    for (const id of ids) {
      const o = d.objects[id];
      if (o.kind === 'text' || o.kind === 'caption') patched += syncText(id, o);
      else if (o.kind !== 'fragment') patched += syncObject(id, o, objs, objNodes!);
    }
    for (const id of [...frags.keys()]) if (!live.has(id) || d.objects[id]?.kind !== 'fragment') dropFragment(id);
    for (const id of [...texts.keys()]) {
      const k = d.objects[id]?.kind;
      if (!live.has(id) || (k !== 'text' && k !== 'caption')) {
        texts.delete(id);
        textNodes!.drop(id);
      }
    }
    for (const id of [...objs.keys()]) {
      const k = d.objects[id]?.kind;
      if (!live.has(id) || !k || k === 'fragment' || k === 'text' || k === 'caption') {
        objs.delete(id);
        objNodes!.drop(id);
      }
    }
    if (!sameList(ids, order)) {
      order = ids;
      const bonds: Element[] = [], atoms: Element[] = [], texts_: Element[] = [], objects: Element[] = [];
      for (const id of ids) {
        const f = frags.get(id);
        if (f) {
          bonds.push(f.gBonds);
          atoms.push(f.gAtoms);
        }
        const t = textNodes!.nodes.get(id);
        if (t) texts_.push(t.node);
        const g = objNodes!.nodes.get(id);
        if (g) objects.push(g.node);
      }
      inOrder(layers.bonds, bonds);
      inOrder(layers.atoms, atoms);
      inOrder(layers.text, texts_);
      inOrder(layers.objects, objects);
    }
    if (page) syncPage(d, page);
    syncOverlays(state, d);
    syncStereo(state, d);
    stats = { fragments: frags.size, atoms: 0, bonds: 0, objects: objs.size + texts.size, patched, ms: performance.now() - t0 };
  }

  function watchFonts(): void {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (!fonts) return;
    const relayout = (): void => {
      measure.reset();
      if (last) render(last);
    };
    const onDone = (): void => relayout();
    fonts.addEventListener('loadingdone', onDone);
    fontWatch = () => fonts.removeEventListener('loadingdone', onDone);
    void Promise.all([fonts.load('10px "Arimo"'), fonts.load('bold 10px "Arimo"'), fonts.load('10px "Tinos"')]).then(
      (faces) => {
        if (faces.some((f) => f.length)) relayout();
      },
      () => undefined,
    );
  }

  return {
    mount(el: SVGSVGElement): void {
      svg = el;
      svg.classList.add('fc-canvas');
      root = svgEl('g', { class: 'fc-root' });
      if (svg.parentNode) {
        marksSvg = svgEl('svg', { class: 'fc-canvas fc-canvas-marks', 'aria-hidden': 'true' });
        marksRoot = svgEl('g', { class: 'fc-root' });
        marksSvg.appendChild(marksRoot);
      }
      for (const name of LAYERS) {
        const g = svgEl('g', { class: `fc-layer fc-layer-${name}` });
        layers[name] = g;
        (marksRoot && MARK_LAYERS.has(name) ? marksRoot : root).appendChild(g);
      }
      pageRect = svgEl('rect', { class: 'fc-page' });
      layers.page.appendChild(pageRect);
      textNodes = new Keyed(layers.text, (id) => svgEl('g', { class: 'fc-text-obj', 'data-id': id }));
      objNodes = new Keyed(layers.objects, (id) => svgEl('g', { class: 'fc-obj', 'data-id': id }));
      mediaWatch = mediaCache.subscribe(() => {
        if (last) render(last);
      });
      for (const def of Object.values(OBJECT_KINDS)) {
        if (def?.watch) kindWatch.push(def.watch(() => { if (last) render(last); }));
      }
      chemMarks = new ChemMarks(layers.stereo);
      selection = new MarkLayer(layers.selection, 'fc-sel');
      hover = new MarkLayer(layers.hover, 'fc-hover');
      warnings = new MarkLayer(layers.warnings, 'fc-warn', 1.25);
      preview = new MarkLayer(layers.preview, 'fc-preview', 0.8);
      svg.appendChild(root);
      if (marksSvg) svg.after(marksSvg);
      watchFonts();
      if (last) render(last);
    },
    update(state: RenderState): void {
      last = state;
      render(state);
    },
    setViewport(v: Viewport): void {
      if (!root || !svg) return;
      const tf = `translate(${fmt(v.x)} ${fmt(v.y)}) scale(${v.zoom})`;
      if (root.getAttribute('transform') !== tf) root.setAttribute('transform', tf);
      if (marksRoot && marksRoot.getAttribute('transform') !== tf) marksRoot.setAttribute('transform', tf);
      const zoom = String(v.zoom * (window.devicePixelRatio || 1));
      svg.style.setProperty('--fc-zoom', zoom);
      marksSvg?.style.setProperty('--fc-zoom', zoom);
      const scale = 2 ** Math.round(Math.log2(Math.max(1e-3, v.zoom * (window.devicePixelRatio || 1))));
      if (scale !== scaleNow) {
        scaleNow = scale;
        if (last) render(last);
      }
    },
    labelBox(frag: Id, atom: Id) {
      const b = frags.get(frag)?.atoms.get(atom)?.view.box;
      return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null;
    },
    objectBox(id: Id): Box | null {
      const b = geometry.objectBox(id);
      return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null;
    },
    setPage(id: Id | null): void {
      if (id === pageId) return;
      pageId = id;
      if (last) render(last);
    },
    stats(): RenderStats {
      let atoms = 0, bonds = 0;
      for (const rec of frags.values()) {
        atoms += rec.atoms.size;
        bonds += rec.bonds.size;
      }
      return { ...stats, atoms, bonds };
    },
    destroy(): void {
      fontWatch?.();
      fontWatch = null;
      mediaWatch?.();
      mediaWatch = null;
      for (const off of kindWatch) off();
      kindWatch = [];
      root?.remove();
      svg?.classList.remove('fc-canvas');
      svg?.style.removeProperty('--fc-zoom');
      frags.clear();
      texts.clear();
      objs.clear();
      objNodes = null;
      derivedNow = null;
      order = [];
      overlayInputs = [];
      stereoInputs = [];
      chemMarks?.clear();
      chemMarks = null;
      marksSvg?.remove();
      marksSvg = null;
      marksRoot = null;
      svg = null;
      root = null;
      pageRect = null;
      textNodes = null;
      last = null;
      doc = null;
    },
  };
}
