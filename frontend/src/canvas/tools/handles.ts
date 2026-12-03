import { isFragment, type ArrowObject, type DocObject, type FormChemDocument, type Id, type Point } from '../../engine/model';
import { objectPath } from '../../engine/ops';
import { dist, type Rect } from '../geom';
import type { Selection } from '../types';
import { objectBounds } from './common';
import { arcMid, bendThrough } from './curved';
import type { Draft } from './draft';
import { MIN_BOX, snapEnd } from './objects';

export type BoxHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export type HandleKind = 'tail' | 'head' | 'bend' | 'point' | BoxHandle;

export interface ObjectHandle { object: Id; kind: HandleKind; at: Point; index?: number }

export interface HandleDrag { shift: boolean; alt: boolean }

const BOXED = new Set(['shape', 'image', 'bracket', 'tlc', 'table', 'spectrum', 'model3d']);
const BOX_HANDLES: [BoxHandle, number, number][] = [
  ['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5],
];

export const HANDLE_CURSORS: Record<HandleKind, string> = {
  tail: 'move', head: 'move', bend: 'grab', point: 'move',
  nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize',
};

export function handledObject(doc: FormChemDocument, sel: Selection): DocObject | null {
  if (sel.atoms.size || sel.bonds.size || sel.objects.size !== 1) return null;
  const o = doc.objects[[...sel.objects][0]];
  if (!o || isFragment(o) || o.locked || o.hidden) return null;
  return o.kind === 'arrow' || o.kind === 'line' || BOXED.has(o.kind) ? o : null;
}

export function objectHandles(doc: FormChemDocument, sel: Selection): ObjectHandle[] {
  const o = handledObject(doc, sel);
  if (!o) return [];
  if (o.kind === 'arrow') {
    const t: Point = [o.x1, o.y1];
    const h: Point = [o.x2, o.y2];
    return [
      { object: o.id, kind: 'tail', at: t },
      { object: o.id, kind: 'head', at: h },
      { object: o.id, kind: 'bend', at: arcMid(t, h, o.bend ?? 0) },
    ];
  }
  if (o.kind === 'line') return o.points.map((p, index) => ({ object: o.id, kind: 'point', at: [p[0], p[1]], index }));
  const r = objectBounds(doc, o);
  if (!r) return [];
  return BOX_HANDLES.map(([kind, fx, fy]) => ({ object: o.id, kind, at: [r.x + r.w * fx, r.y + r.h * fy] }));
}

export function handleAt(doc: FormChemDocument, sel: Selection, p: Point, zoom: number, slopPx: number): ObjectHandle | null {
  let best: ObjectHandle | null = null;
  let bestD = slopPx / Math.max(zoom, 1e-6);
  for (const h of objectHandles(doc, sel)) {
    const d = dist(h.at, p);
    if (d <= bestD) { bestD = d; best = h; }
  }
  return best;
}

export function resizeBox(r: Rect, kind: BoxHandle, p: Point, keepAspect: boolean): Rect {
  let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
  if (kind.includes('w')) x0 = Math.min(p[0], x1 - MIN_BOX);
  if (kind.includes('e')) x1 = Math.max(p[0], x0 + MIN_BOX);
  if (kind.includes('n')) y0 = Math.min(p[1], y1 - MIN_BOX);
  if (kind.includes('s')) y1 = Math.max(p[1], y0 + MIN_BOX);
  if (keepAspect && kind.length === 2 && r.w > 0 && r.h > 0) {
    const k = Math.max((x1 - x0) / r.w, (y1 - y0) / r.h);
    const w = r.w * k, h = r.h * k;
    if (kind.includes('w')) x0 = x1 - w; else x1 = x0 + w;
    if (kind.includes('n')) y0 = y1 - h; else y1 = y0 + h;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function dropAnchor(d: Draft, o: ArrowObject, end: 'tail' | 'head'): void {
  const a = o.anchors;
  if (!a || !a[end]) return;
  const other = end === 'tail' ? a.head : a.tail;
  if (other) d.push({ op: 'set', path: objectPath(o.id, 'anchors'), value: end === 'tail' ? { head: other } : { tail: other } });
  else d.push({ op: 'set', path: objectPath(o.id, 'anchors') });
}

export function dragHandle(d: Draft, h: ObjectHandle, p: Point, m: HandleDrag): void {
  const o = d.doc.objects[h.object];
  if (!o) return;
  const set = (key: string, value: unknown): void => d.push({ op: 'set', path: objectPath(o.id, key), value });
  if (o.kind === 'arrow') {
    if (h.kind === 'bend') {
      let bend = bendThrough([o.x1, o.y1], [o.x2, o.y2], p);
      if (m.shift) bend = Math.round(bend / 15) * 15;
      else if (Math.abs(bend) < 3) bend = 0;
      if (bend) set('bend', bend);
      else if (o.bend !== undefined) d.push({ op: 'set', path: objectPath(o.id, 'bend') });
      return;
    }
    const tail = h.kind === 'tail';
    const fixed: Point = tail ? [o.x2, o.y2] : [o.x1, o.y1];
    const at = m.shift ? snapEnd(fixed, p) : p;
    if (dist(at, fixed) < 1) return;
    set(tail ? 'x1' : 'x2', at[0]);
    set(tail ? 'y1' : 'y2', at[1]);
    dropAnchor(d, o, tail ? 'tail' : 'head');
    return;
  }
  if (o.kind === 'line' && h.kind === 'point' && h.index !== undefined) {
    const pts = o.points.map((q) => [q[0], q[1]] as Point);
    const prev = pts[h.index - 1] ?? pts[h.index + 1];
    pts[h.index] = m.shift && prev ? snapEnd(prev, p) : p;
    set('points', pts);
    return;
  }
  if (!BOXED.has(o.kind) || h.kind.length > 2 || !/^[nsew]+$/.test(h.kind)) return;
  const r = objectBounds(d.doc, o);
  if (!r) return;
  setBox(d, o, r, resizeBox(r, h.kind as BoxHandle, p, m.shift || o.kind === 'image'));
}

export function setBox(d: Draft, o: DocObject, r: Rect, next: Rect): void {
  const set = (key: string, value: unknown): void => d.push({ op: 'set', path: objectPath(o.id, key), value });
  if (o.kind === 'table') {
    const kx = next.w / Math.max(r.w, 1e-9);
    const ky = next.h / Math.max(r.h, 1e-9);
    set('x', next.x);
    set('y', next.y);
    set('cols', o.cols.map((c) => c * kx));
    set('rows', o.rows.map((row) => ({ ...row, h: row.h * ky })));
    return;
  }
  if (!BOXED.has(o.kind)) return;
  set('x', next.x);
  set('y', next.y);
  set('w', next.w);
  set('h', next.h);
}

export const handleLabel = (h: ObjectHandle): string => (h.kind === 'bend' ? 'Bend arrow' : h.kind === 'tail' || h.kind === 'head' ? 'Move arrow end' : h.kind === 'point' ? 'Move point' : 'Resize');
