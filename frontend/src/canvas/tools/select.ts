import { bondBetween, bondsOf, isFragment, neighbours, newId, type Bond, type FormChemDocument, type Fragment, type Id, type Point, type ShapeObject, type LineObject } from '../../engine/model';
import { atomPath, bondPath, objectPath, pagePath, type Op } from '../../engine/ops';
import { angleFrom, dist, inRect, pointInPolygon, polar, rectFrom, rectInside, rectsTouch, rectCentre, snapAngle, type Rect } from '../geom';
import { snapPoint, snapShift } from '../grid';
import { selectionKey, type Band, type Hit, type Selection, type Tool, type ToolContext, type ToolPointer } from '../types';
import { MERGE_FRACTION } from './build';
import { atomsOfSelection, commitDraft, draftFor, EMPTY_SELECTION, makeSelection, moved, objectBounds, previewDraft, selectFragment, selectionEmpty, splitKey, topLevelObjects } from './common';
import type { AtomRef, Draft } from './draft';
import { deleteSelection } from './edit';
import { dragHandle, handleAt, handleLabel, HANDLE_CURSORS, type ObjectHandle } from './handles';
import { groupHit } from './objects';
import { hoverKey } from './hotkeys';
import { nudge, rotateHandle, rotateSelection, selectionBounds, translateSelection } from './transform';
import { scaleFromDrag, scaleHandleAt, scaleSelection, selectionBondLength, SCALE_CURSORS, type ScaleHandle } from './scale';
import { pref } from '../../ui/prefs/store';
import type { Readout, ViewToolContext } from '../view';

export const HANDLE_SLOP_PX = 8;
export const DOUBLE_CLICK_MS = 400;
export const NUDGE = { plain: 1, alt: 10, shift: 0.1 };
const MARQUEE_ID = 'o_preview_marquee';
export const OBJECT_OPEN_EVENT = 'formchem:object-open';
export interface ObjectOpenDetail { object: Id; kind: string }
const OPENABLE = new Set(['spectrum']);

type Mode =
  | { kind: 'move'; start: ToolPointer; sel: Selection; dragging: boolean; duplicate: boolean }
  | { kind: 'rotate'; start: ToolPointer; sel: Selection; centre: Point }
  | { kind: 'scale'; start: ToolPointer; sel: Selection; handle: ScaleHandle; bounds: Rect; bond: number | null }
  | { kind: 'handle'; start: ToolPointer; handle: ObjectHandle }
  | { kind: 'marquee'; start: ToolPointer; base: Selection; add: boolean; touch: boolean }
  | { kind: 'lasso'; start: ToolPointer; base: Selection; add: boolean; touch: boolean; points: Point[] };

function readout(ctx: ToolContext, r: Readout | null, at?: Point): void {
  (ctx as Partial<ViewToolContext>).readout?.(r, at);
}

function grabPoint(doc: FormChemDocument, h: Hit, at: Point): Point | null {
  const near = (pts: Point[]): Point | null => (pts.length ? pts.reduce((a, b) => (dist(a, at) <= dist(b, at) ? a : b)) : null);
  if (h.kind === 'atom' || h.kind === 'bond') {
    const f = doc.objects[h.frag];
    if (!isFragment(f)) return null;
    const ids = h.kind === 'atom' ? [h.atom] : [f.bonds[h.bond]?.a, f.bonds[h.bond]?.b];
    return near(ids.map((id) => (id ? f.atoms[id] : undefined)).filter((a) => !!a).map((a) => [a!.x, a!.y] as Point));
  }
  if (h.kind !== 'object') return null;
  const o = doc.objects[h.object];
  if (!o) return null;
  if (isFragment(o)) return near(Object.values(o.atoms).map((a) => [a.x, a.y] as Point));
  if (o.kind === 'arrow') return near([[o.x1, o.y1], [o.x2, o.y2]]);
  if (o.kind === 'line') return near(o.points.map((q) => [q[0], q[1]] as Point));
  if (o.kind === 'plus' || o.kind === 'orbital') return [o.x, o.y];
  const r = objectBounds(doc, o);
  return r ? near([[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) : null;
}

function hitSelected(sel: Selection, h: Hit): boolean {
  if (h.kind === 'atom') return sel.atoms.has(selectionKey(h.frag, h.atom));
  if (h.kind === 'bond') return sel.bonds.has(selectionKey(h.frag, h.bond));
  if (h.kind === 'object') return sel.objects.has(h.object);
  return false;
}

function hitSelection(h: Hit): Selection {
  if (h.kind === 'atom') return makeSelection([selectionKey(h.frag, h.atom)]);
  if (h.kind === 'bond') return makeSelection([], [selectionKey(h.frag, h.bond)]);
  if (h.kind === 'object') return makeSelection([], [], [h.object]);
  return EMPTY_SELECTION;
}

function toggle(sel: Selection, h: Hit): Selection {
  const atoms = new Set(sel.atoms);
  const bonds = new Set(sel.bonds);
  const objects = new Set(sel.objects);
  const flip = (s: Set<string>, k: string): void => {
    if (s.has(k)) s.delete(k);
    else s.add(k);
  };
  if (h.kind === 'atom') flip(atoms, selectionKey(h.frag, h.atom));
  else if (h.kind === 'bond') flip(bonds, selectionKey(h.frag, h.bond));
  else if (h.kind === 'object') flip(objects, h.object);
  return { atoms, bonds, objects };
}

export function union(a: Selection, b: Selection): Selection {
  return makeSelection([...a.atoms, ...b.atoms], [...a.bonds, ...b.bonds], [...a.objects, ...b.objects]);
}

export function selectInArea(ctx: ToolContext, inside: (p: Point) => boolean, rectTest: (r: Rect) => boolean, page: Id): Selection {
  const doc = ctx.client.doc;
  const atoms: string[] = [];
  const bonds: string[] = [];
  const objects: string[] = [];
  for (const oid of topLevelObjects(doc, page)) {
    const o = doc.objects[oid];
    if (!o || o.locked || o.hidden) continue;
    if (isFragment(o)) {
      const inA = new Set<Id>();
      for (const a of Object.values(o.atoms)) if (inside([a.x, a.y])) inA.add(a.id);
      for (const a of inA) atoms.push(selectionKey(o.id, a));
      for (const b of Object.values(o.bonds)) if (inA.has(b.a) && inA.has(b.b)) bonds.push(selectionKey(o.id, b.id));
      continue;
    }
    const r = objectBounds(doc, o);
    if (r && rectTest(r)) objects.push(oid);
  }
  return makeSelection(atoms, bonds, objects);
}

export function mergeAtoms(d: Draft, from: AtomRef, into: AtomRef): void {
  const fid = d.join(from, into);
  const f: Fragment = d.frag(fid);
  for (const b of bondsOf(f, from.atom)) {
    const other = b.a === from.atom ? b.b : b.a;
    if (other === into.atom || bondBetween(d.frag(fid), other, into.atom)) {
      d.push({ op: 'set', path: bondPath(fid, b.id) });
      continue;
    }
    const next: Bond = { ...b, a: b.a === from.atom ? into.atom : b.a, b: b.b === from.atom ? into.atom : b.b };
    d.push({ op: 'set', path: bondPath(fid, b.id), value: next });
  }
  d.push({ op: 'set', path: atomPath(fid, from.atom) });
}

export function duplicateSelection(d: Draft, sel: Selection): Selection {
  const atoms: string[] = [];
  const bonds: string[] = [];
  const objects: string[] = [];
  for (const [fid, ids] of atomsOfSelection(d.doc, sel)) {
    const src = d.frag(fid);
    const nf = d.newFragment();
    const map = new Map<Id, Id>();
    for (const aid of ids) {
      const a = src.atoms[aid];
      const nid = newId('a');
      map.set(aid, nid);
      d.push({ op: 'set', path: atomPath(nf, nid), value: { ...structuredClone(a), id: nid } });
      atoms.push(selectionKey(nf, nid));
    }
    for (const b of Object.values(src.bonds)) {
      const na = map.get(b.a);
      const nb = map.get(b.b);
      if (!na || !nb) continue;
      const nid = newId('b');
      d.push({ op: 'set', path: bondPath(nf, nid), value: { ...structuredClone(b), id: nid, a: na, b: nb } });
      bonds.push(selectionKey(nf, nid));
    }
  }
  for (const oid of sel.objects) {
    const o = d.doc.objects[oid];
    if (!o || isFragment(o) || o.kind === 'group') continue;
    const nid = newId('o');
    d.addObject({ ...structuredClone(o), id: nid });
    objects.push(nid);
  }
  return makeSelection(atoms, bonds, objects);
}

export class SelectTool implements Tool {
  readonly id: string;
  readonly cursor = 'default';
  readonly lasso: boolean;
  private mode: Mode | null = null;
  private lastClick: { at: number; screen: Point } | null = null;

  constructor(id = 'select', lasso = false) {
    this.id = id;
    this.lasso = lasso;
  }

  deactivate(ctx: ToolContext): void {
    this.cancel(ctx);
  }

  handle(ctx: ToolContext): Point | null {
    const m = this.mode;
    if (m && (m.kind === 'marquee' || m.kind === 'lasso')) return null;
    const sel = ctx.selection();
    if (selectionEmpty(sel)) return null;
    return rotateHandle(ctx.client.view, sel, ctx.viewport().zoom);
  }

  down(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    const sel = ctx.selection();
    const now = Date.now();
    const dbl = this.lastClick && now - this.lastClick.at <= DOUBLE_CLICK_MS && dist(this.lastClick.screen, p.screen) <= HANDLE_SLOP_PX;
    this.lastClick = { at: now, screen: p.screen };
    const grip = handleAt(ctx.client.doc, sel, p.doc, ctx.viewport().zoom, HANDLE_SLOP_PX);
    if (grip) {
      this.mode = { kind: 'handle', start: p, handle: grip };
      return;
    }
    const corner = scaleHandleAt(ctx.client.doc, sel, p.doc, ctx.viewport().zoom, HANDLE_SLOP_PX);
    const box = corner ? selectionBounds(ctx.client.doc, sel) : null;
    if (corner && box) {
      this.mode = { kind: 'scale', start: p, sel, handle: corner, bounds: box, bond: selectionBondLength(ctx.client.doc, sel) };
      readout(ctx, { percent: 100, bond: this.mode.bond }, p.doc);
      return;
    }
    if (!selectionEmpty(sel)) {
      const h = rotateHandle(ctx.client.doc, sel, ctx.viewport().zoom);
      const r = selectionBounds(ctx.client.doc, sel);
      if (h && r && dist(h, p.doc) * ctx.viewport().zoom <= HANDLE_SLOP_PX) {
        this.mode = { kind: 'rotate', start: p, sel, centre: rectCentre(r) };
        return;
      }
    }
    const h = dbl || p.alt ? p.hit : groupHit(ctx.client.doc, p.hit);
    if (h.kind !== 'none') {
      if (dbl && (h.kind === 'atom' || h.kind === 'bond')) {
        ctx.setSelection(selectFragment(ctx.client.doc, h.frag));
        this.mode = null;
        return;
      }
      if (dbl && h.kind === 'object' && OPENABLE.has(ctx.client.doc.objects[h.object]?.kind ?? '')) {
        ctx.setSelection(hitSelection(h));
        document.dispatchEvent(new CustomEvent<ObjectOpenDetail>(OBJECT_OPEN_EVENT, { detail: { object: h.object, kind: ctx.client.doc.objects[h.object].kind } }));
        this.mode = null;
        return;
      }
      let next = sel;
      if (p.shift) next = toggle(sel, h);
      else if (!hitSelected(sel, h)) next = hitSelection(h);
      if (next !== sel) ctx.setSelection(next);
      this.mode = { kind: 'move', start: p, sel: next, dragging: false, duplicate: p.mod };
      return;
    }
    const base = p.shift ? sel : EMPTY_SELECTION;
    if (this.lasso || p.mod) this.mode = { kind: 'lasso', start: p, base, add: p.shift, touch: p.alt, points: [p.doc] };
    else this.mode = { kind: 'marquee', start: p, base, add: p.shift, touch: p.alt };
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const m = this.mode;
    if (!m) {
      ctx.setHover(p.hit);
      const sel = ctx.selection();
      const grip = handleAt(ctx.client.doc, sel, p.doc, ctx.viewport().zoom, HANDLE_SLOP_PX);
      const corner = grip ? null : scaleHandleAt(ctx.client.doc, sel, p.doc, ctx.viewport().zoom, HANDLE_SLOP_PX);
      ctx.setCursor(grip ? HANDLE_CURSORS[grip.kind] : corner ? SCALE_CURSORS[corner.corner] : this.cursor);
      readout(ctx, corner ? { bond: selectionBondLength(ctx.client.doc, sel) } : null, p.doc);
      return;
    }
    if (m.kind === 'scale') {
      const { d, k } = this.scaleDraft(ctx, m, p);
      previewDraft(ctx, d);
      readout(ctx, { percent: k * 100, bond: m.bond === null ? null : m.bond * k }, p.doc);
    } else if (m.kind === 'handle') {
      if (moved(m.start, p)) previewDraft(ctx, this.handleDraft(ctx, m, p));
    } else if (m.kind === 'move') {
      if (!m.dragging && !moved(m.start, p)) return;
      m.dragging = true;
      previewDraft(ctx, this.moveDraft(ctx, m, p).d);
    } else if (m.kind === 'rotate') {
      previewDraft(ctx, this.rotateDraft(ctx, m, p));
    } else if (m.kind === 'marquee') {
      const r = rectFrom(m.start.doc, p.doc);
      const page = draftFor(ctx).page;
      const found = selectInArea(ctx, (q) => inRect(q, r), (b) => (m.touch ? rectsTouch(b, r) : rectInside(b, r)), page);
      ctx.setSelection(m.add ? union(m.base, found) : found);
      showBand(ctx, { kind: 'rect', a: m.start.doc, b: p.doc }, () => marqueeOps(page, r));
    } else {
      m.points.push(p.doc);
      const page = draftFor(ctx).page;
      const poly = m.points;
      const found = selectInArea(
        ctx,
        (q) => pointInPolygon(q, poly),
        (b) => (m.touch ? pointInPolygon(rectCentre(b), poly) : corners(b).every((c) => pointInPolygon(c, poly))),
        page,
      );
      ctx.setSelection(m.add ? union(m.base, found) : found);
      showBand(ctx, { kind: 'lasso', points: poly }, () => lassoOps(page, poly));
    }
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const m = this.mode;
    this.mode = null;
    if (!m) return;
    if (m.kind === 'scale') {
      readout(ctx, null);
      if (moved(m.start, p)) commitDraft(ctx, 'Scale', this.scaleDraft(ctx, m, p).d);
      else ctx.client.preview(null);
    } else if (m.kind === 'handle') {
      if (moved(m.start, p)) commitDraft(ctx, handleLabel(m.handle), this.handleDraft(ctx, m, p));
      else ctx.client.preview(null);
    } else if (m.kind === 'move') {
      if (!m.dragging) return;
      const { d, sel } = this.moveDraft(ctx, m, p);
      if (commitDraft(ctx, m.duplicate ? 'Duplicate' : 'Move', d)) ctx.setSelection(sel);
    } else if (m.kind === 'rotate') {
      commitDraft(ctx, 'Rotate', this.rotateDraft(ctx, m, p));
    } else {
      clearBand(ctx);
      if (!moved(m.start, p) && !m.add) ctx.setSelection(EMPTY_SELECTION);
    }
  }

  key(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean {
    if (e.key === 'Escape') {
      if (this.mode) this.cancel(ctx);
      else ctx.setSelection(EMPTY_SELECTION);
      return true;
    }
    if (this.mode) return false;
    const sel = ctx.selection();
    const arrows: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[e.key] && !selectionEmpty(sel) && !e.ctrlKey && !e.metaKey) {
      const step = e.altKey ? NUDGE.alt : e.shiftKey ? NUDGE.shift : NUDGE.plain;
      e.preventDefault?.();
      nudge(ctx, arrows[e.key][0] * step, arrows[e.key][1] * step);
      return true;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !selectionEmpty(sel)) {
      const d = draftFor(ctx);
      deleteSelection(d, sel);
      e.preventDefault?.();
      if (commitDraft(ctx, 'Delete', d)) ctx.setSelection(EMPTY_SELECTION);
      return true;
    }
    return hoverKey(ctx, e, hover);
  }

  private cancel(ctx: ToolContext): void {
    readout(ctx, null);
    if (this.mode && (this.mode.kind === 'marquee' || this.mode.kind === 'lasso')) {
      clearBand(ctx);
      ctx.setSelection(this.mode.base);
    } else if (this.mode) ctx.client.preview(null);
    this.mode = null;
  }

  private moveDraft(ctx: ToolContext, m: Extract<Mode, { kind: 'move' }>, p: ToolPointer): { d: Draft; sel: Selection } {
    const style = ctx.style();
    const d = draftFor(ctx);
    let sel = m.sel;
    if (m.duplicate) sel = duplicateSelection(d, sel);
    let dx = p.doc[0] - m.start.doc[0];
    let dy = p.doc[1] - m.start.doc[1];
    const single = sel.atoms.size === 1 && sel.bonds.size === 0 && sel.objects.size === 0 && !m.duplicate ? splitKey([...sel.atoms][0]) : null;
    if (single && isFragment(d.doc.objects[single.frag]) && d.frag(single.frag).atoms[single.id]) {
      const at = { frag: single.frag, atom: single.id };
      const orig = d.pos(at.frag, at.atom);
      let target: Point = [orig[0] + dx, orig[1] + dy];
      const nb = neighbours(d.frag(at.frag), at.atom);
      if (p.shift && nb.length === 1) {
        const c = d.pos(at.frag, nb[0]);
        const angle = p.alt ? angleFrom(c, p.doc) : snapAngle(angleFrom(c, p.doc), 15);
        target = polar(c, angle, dist(c, orig));
      } else target = snapPoint(ctx, target, p.alt);
      const skip = new Set<Id>([at.atom, ...nb]);
      const into = d.nearestAtom(target, style.bond_length * MERGE_FRACTION, { skip });
      if (into) {
        mergeAtoms(d, at, into);
        return { d, sel: makeSelection([selectionKey(d.fragOfAtom(into.atom) ?? into.frag, into.atom)]) };
      }
      d.move(at.frag, at.atom, target);
      return { d, sel };
    }
    if (p.shift) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
    } else {
      const ref = grabPoint(d.doc, m.start.hit, m.start.doc);
      if (ref) [dx, dy] = snapShift(ctx, ref, dx, dy, { free: p.alt, keepClass: true });
    }
    translateSelection(d, sel, dx, dy);
    return { d, sel };
  }

  private handleDraft(ctx: ToolContext, m: Extract<Mode, { kind: 'handle' }>, p: ToolPointer): Draft {
    const d = draftFor(ctx, [m.handle.object]);
    const at = p.shift || m.handle.kind === 'bend' ? p.doc : snapPoint(ctx, p.doc, p.alt);
    dragHandle(d, m.handle, at, { shift: p.shift, alt: p.alt });
    return d;
  }

  private scaleDraft(ctx: ToolContext, m: Extract<Mode, { kind: 'scale' }>, p: ToolPointer): { d: Draft; k: number } {
    const d = draftFor(ctx);
    const { k, centre } = scaleFromDrag(m.handle, m.bounds, p.doc, p.alt, p.shift);
    scaleSelection(d, m.sel, k, centre, { labels: pref('scaleLabels') });
    return { d, k };
  }

  private rotateDraft(ctx: ToolContext, m: Extract<Mode, { kind: 'rotate' }>, p: ToolPointer): Draft {
    const d = draftFor(ctx);
    let deg = angleFrom(m.centre, p.doc) - angleFrom(m.centre, m.start.doc);
    if (!p.shift) deg = Math.round(deg / 15) * 15;
    rotateSelection(d, m.sel, deg, m.centre);
    return d;
  }
}

const corners = (r: Rect): Point[] => [
  [r.x, r.y],
  [r.x + r.w, r.y],
  [r.x, r.y + r.h],
  [r.x + r.w, r.y + r.h],
];

function showBand(ctx: ToolContext, b: Band, ops: () => Op[]): void {
  if (ctx.band) ctx.band(b);
  else ctx.client.preview(ops());
}

function clearBand(ctx: ToolContext): void {
  if (ctx.band) ctx.band(null);
  else ctx.client.preview(null);
}

function marqueeOps(page: Id, r: Rect): Op[] {
  const shape: ShapeObject = { id: MARQUEE_ID, kind: 'shape', geom: 'rect', x: r.x, y: r.y, w: r.w, h: r.h, stroke: { width: 0.5, dash: 'dash' }, fill: null };
  return [
    { op: 'set', path: objectPath(MARQUEE_ID), value: shape },
    { op: 'ins', path: pagePath(page, 'order'), value: MARQUEE_ID },
  ];
}

function lassoOps(page: Id, pts: Point[]): Op[] {
  const line: LineObject = { id: MARQUEE_ID, kind: 'line', points: [...pts, pts[0]], stroke: { width: 0.5, dash: 'dash' } };
  return [
    { op: 'set', path: objectPath(MARQUEE_ID), value: line },
    { op: 'ins', path: pagePath(page, 'order'), value: MARQUEE_ID },
  ];
}
