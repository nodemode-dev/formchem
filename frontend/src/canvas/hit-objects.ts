import type { BracketObject, DocObject, FormChemDocument, Point, ShapeObject, Style } from '../engine/model';
import { defaultStyle, resolveStyle } from '../engine/model';
import { arrowShape, curveSamples } from './render/arrow';
import { objectBox } from './render/bounds';
import type { Box, V } from './render/geom';
import { linePoints } from './render/line';
import { docChem, type ChemGeometry } from './render/objects';
import { orbitalCentre } from './render/orbital';
import { rotatePoint } from './render/paint';
import { polygonPoints } from './render/shape';

const EMPTY = { objects: {}, pages: [], style: {} } as unknown as FormChemDocument;
const NO_CHEM: ChemGeometry = { atomPos: () => null, lonePair: () => null, bondLength: () => defaultStyle().bond_length };

function segDist(p: V, a: V, b: V): number {
  const vx = b[0] - a[0], vy = b[1] - a[1];
  const l2 = vx * vx + vy * vy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy));
}

function polyDist(p: V, ps: readonly V[], closed = false): number {
  let d = Infinity;
  for (let i = 1; i < ps.length; i++) d = Math.min(d, segDist(p, ps[i - 1], ps[i]));
  if (closed && ps.length > 2) d = Math.min(d, segDist(p, ps[ps.length - 1], ps[0]));
  return ps.length === 1 ? Math.hypot(p[0] - ps[0][0], p[1] - ps[0][1]) : d;
}

function inPoly(p: V, ps: readonly V[]): boolean {
  let inside = false;
  for (let i = 0, j = ps.length - 1; i < ps.length; j = i++) {
    const [xi, yi] = ps[i], [xj, yj] = ps[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function boxDist(p: V, b: Box): number {
  const dx = Math.max(b.x - p[0], 0, p[0] - (b.x + b.w));
  const dy = Math.max(b.y - p[1], 0, p[1] - (b.y + b.h));
  return Math.hypot(dx, dy);
}

const rectPoints = (x: number, y: number, w: number, h: number): V[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

function shapeDist(o: ShapeObject, p: V, lw: number): number {
  const q = rotatePoint(p, o.rot ? -o.rot : 0, o.x + o.w / 2, o.y + o.h / 2);
  const filled = !!o.fill;
  if (o.geom === 'ellipse') {
    const rx = Math.max(o.w / 2, 1e-6), ry = Math.max(o.h / 2, 1e-6);
    const k = Math.hypot((q[0] - o.x - rx) / rx, (q[1] - o.y - ry) / ry);
    if (filled && k <= 1) return 0;
    return Math.max(0, Math.abs(k - 1) * Math.min(rx, ry) - lw / 2);
  }
  if (o.geom === 'path') return boxDist(q, o);
  const ps = o.geom === 'polygon' ? polygonPoints(o.x, o.y, o.w, o.h, o.sides) : rectPoints(o.x, o.y, o.w, o.h);
  if (filled && inPoly(q, ps)) return 0;
  return Math.max(0, polyDist(q, ps, true) - lw / 2);
}

function bracketDist(o: BracketObject, p: V, style: Style): number {
  const q = rotatePoint(p, o.rot ? -o.rot : 0, o.x + o.w / 2, o.y + o.h / 2);
  const sides = o.sides ?? 'both';
  let d = Infinity;
  if (sides !== 'right') d = Math.min(d, segDist(q, [o.x, o.y], [o.x, o.y + o.h]));
  if (sides !== 'left') d = Math.min(d, segDist(q, [o.x + o.w, o.y], [o.x + o.w, o.y + o.h]));
  return Math.max(0, d - style.line_width / 2 - Math.min(o.w / 3, 0.15 * style.bond_length));
}

function rotatedRectDist(p: V, b: { x: number; y: number; w: number; h: number; rot?: number }): number {
  return boxDist(rotatePoint(p, b.rot ? -b.rot : 0, b.x + b.w / 2, b.y + b.h / 2), b);
}

export function objectDistance(obj: DocObject, p: Point, doc?: FormChemDocument, depth = 0): number {
  const d = doc ?? EMPTY;
  const style = doc ? resolveStyle(doc, obj) : defaultStyle();
  const chem = doc ? docChem(doc) : NO_CHEM;
  switch (obj.kind) {
    case 'fragment':
      return Infinity;
    case 'arrow': {
      const s = arrowShape(obj, d, style, chem);
      let best = Infinity;
      for (const sh of s.shafts) best = Math.min(best, polyDist(p, curveSamples(sh.curve, 32)));
      for (const st of s.strokes) best = Math.min(best, polyDist(p, st));
      for (const poly of [...s.fills, ...s.outlines]) best = inPoly(p, poly) ? 0 : Math.min(best, polyDist(p, poly, true));
      return Math.max(0, best - s.lw / 2);
    }
    case 'line': {
      if (obj.points.length < 2) return Infinity;
      const lw = obj.stroke === null ? 0 : obj.stroke?.width ?? style.line_width;
      return Math.max(0, polyDist(p, linePoints(obj)) - lw / 2);
    }
    case 'shape':
      return shapeDist(obj, p, obj.stroke === null ? 0 : obj.stroke?.width ?? style.line_width);
    case 'bracket':
      return bracketDist(obj, p, style);
    case 'orbital': {
      const c = orbitalCentre(obj, { chem });
      return Math.max(0, Math.hypot(p[0] - c[0], p[1] - c[1]) - obj.size);
    }
    case 'image':
      return rotatedRectDist(p, obj);
    case 'group': {
      if (!doc || depth > 32) return Infinity;
      let best = Infinity;
      for (const id of obj.children) {
        const c = doc.objects[id];
        if (c && !c.hidden) best = Math.min(best, objectDistance(c, p, doc, depth + 1));
      }
      return best;
    }
    default: {
      const b = objectBox(obj, d);
      return b ? boxDist(p, b) : Infinity;
    }
  }
}

export function hitObject(obj: DocObject, docPoint: Point, tol: number, doc?: FormChemDocument): number | null {
  if (obj.hidden) return null;
  const dist = objectDistance(obj, docPoint, doc);
  return dist <= tol ? dist : null;
}
