import { bondSpacing, isFragment, resolveStyle, type Bond, type Bounds, type DocObject, type FormChemDocument, type Fragment, type Id, type Page, type Point, type Run, type Style } from '../engine/model';
import { objectDistance as drawnDistance } from './hit-objects';
import { objectBox as drawnBox } from './render/bounds';
import { makeSelection } from './selection';
import { selectionKey, type Hit, type Selection } from './types';

export type Box = { x: number; y: number; w: number; h: number };

export interface HitOptions {
  zoom: number;
  ignoreAtoms?: ReadonlySet<string>;
  labelBox?: (frag: Id, atom: Id) => Box | null;
  objectBox?: (id: Id) => Box | null;
  reach?: number;
}

export const NO_HIT: Hit = Object.freeze({ kind: 'none' });

const ATOM_RADIUS = 0.3;
const ATOM_MIN_PX = 5;
const BOND_PX = 3;
const OBJECT_PX = 4;

const styleCache = new WeakMap<object, Map<string, Style>>();

export function styleFor(doc: FormChemDocument, obj?: DocObject): Style {
  let byObj = styleCache.get(doc);
  if (!byObj) styleCache.set(doc, (byObj = new Map()));
  const key = obj?.style ? obj.id : '';
  let s = byObj.get(key);
  if (!s) byObj.set(key, (s = resolveStyle(doc, obj)));
  return s;
}

const fragBoxes = new WeakMap<Fragment, Box | null>();

function fragBox(frag: Fragment): Box | null {
  if (fragBoxes.has(frag)) return fragBoxes.get(frag) ?? null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of Object.values(frag.atoms)) {
    if (a.x < x0) x0 = a.x;
    if (a.y < y0) y0 = a.y;
    if (a.x > x1) x1 = a.x;
    if (a.y > y1) y1 = a.y;
  }
  const box = x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  fragBoxes.set(frag, box);
  return box;
}

const inflate = (b: Box, d: number): Box => ({ x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d });
const inBox = (p: Point, b: Box): boolean => p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h;

export function boxDistance(p: Point, b: Box): number {
  const dx = Math.max(b.x - p[0], 0, p[0] - (b.x + b.w));
  const dy = Math.max(b.y - p[1], 0, p[1] - (b.y + b.h));
  return Math.hypot(dx, dy);
}

export function segmentDistance(p: Point, a: Point, b: Point): { d: number; t: number } {
  const vx = b[0] - a[0], vy = b[1] - a[1];
  const len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len2)) : 0;
  return { d: Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy)), t };
}

export function bondHalfWidth(b: Bond, style: Style): number {
  let w = style.line_width / 2;
  const order = b.order ?? 1;
  if (order === 2 || order === 1.5 || order === 'dative') w = Math.max(w, bondSpacing(style));
  if (order === 3 || order === 4) w = Math.max(w, bondSpacing(style) * (order === 4 ? 1.5 : 1));
  if (b.stereo && b.stereo !== 'none') w = Math.max(w, 0.75 * style.bold_width, style.bond_length * 0.08);
  if (b.bold) w = Math.max(w, style.bold_width / 2);
  return w;
}

export const atomRadius = (style: Style, zoom: number): number => Math.max(ATOM_RADIUS * style.bond_length, ATOM_MIN_PX / zoom);

const ignored = (ignore: ReadonlySet<string> | undefined, frag: Id, atom: Id): boolean =>
  !!ignore && (ignore.has(atom) || ignore.has(selectionKey(frag, atom)));

function runsSize(runs: Run[], fallback: number): { lines: number; chars: number; size: number } {
  let size = 0, lines = 1, chars = 0, line = 0;
  for (const r of runs) {
    size = Math.max(size, r.size ?? fallback);
    const parts = r.t.split('\n');
    line += parts[0].length;
    for (let i = 1; i < parts.length; i++) {
      chars = Math.max(chars, line);
      lines += 1;
      line = parts[i].length;
    }
  }
  return { lines, chars: Math.max(chars, line), size: size || fallback };
}

export function objectBounds(doc: FormChemDocument, id: Id, objectBox?: (id: Id) => Box | null, depth = 0): Bounds | null {
  const o = doc.objects[id];
  if (!o || depth > 32) return null;
  const measured = objectBox?.(id);
  if (measured) return measured;
  const style = styleFor(doc, o);
  switch (o.kind) {
    case 'fragment':
      return fragBox(o);
    case 'text':
    case 'caption': {
      const m = runsSize(o.runs, style.caption_font.size);
      const lh = typeof o.line_spacing === 'number' ? o.line_spacing : m.size * 1.2;
      return { x: o.x, y: o.y, w: o.w ?? Math.max(m.size * 0.6, m.chars * m.size * 0.55), h: m.lines * lh };
    }
    case 'arrow':
      return drawnBox(o, doc);
    case 'plus': {
      const s = o.size ?? 0.6 * style.bond_length;
      return { x: o.x - s / 2, y: o.y - s / 2, w: s, h: s };
    }
    case 'orbital':
      return { x: o.x - o.size, y: o.y - o.size, w: 2 * o.size, h: 2 * o.size };
    case 'line': {
      if (!o.points.length) return null;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of o.points) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    case 'table': {
      const w = o.cols.reduce((n, c) => n + c, 0), h = o.rows.reduce((n, r) => n + r.h, 0);
      return { x: o.x, y: o.y, w, h };
    }
    case 'group': {
      let out: Bounds | null = null;
      for (const c of o.children) {
        const b = objectBounds(doc, c, objectBox, depth + 1);
        if (!b) continue;
        if (!out) out = { ...b };
        else {
          const x1 = Math.max(out.x + out.w, b.x + b.w), y1 = Math.max(out.y + out.h, b.y + b.h);
          out.x = Math.min(out.x, b.x); out.y = Math.min(out.y, b.y); out.w = x1 - out.x; out.h = y1 - out.y;
        }
      }
      return out;
    }
    default:
      return { x: o.x, y: o.y, w: o.w, h: o.h };
  }
}

const DRAWN_HIT = new Set<DocObject['kind']>(['arrow', 'line', 'shape', 'bracket', 'orbital', 'image']);

function objectDistance(doc: FormChemDocument, o: DocObject, p: Point, objectBox?: (id: Id) => Box | null): number {
  if (DRAWN_HIT.has(o.kind)) {
    const d = drawnDistance(o, p, doc);
    if (Number.isFinite(d)) return d;
  }
  const b = objectBounds(doc, o.id, objectBox);
  return b ? boxDistance(p, b) : Infinity;
}

export function visibleOrder(doc: FormChemDocument, page: Page): Id[] {
  const out: Id[] = [];
  const walk = (ids: readonly Id[], depth: number): void => {
    for (const id of ids) {
      const o = doc.objects[id];
      if (!o || o.hidden) continue;
      if (o.kind === 'group' && depth < 32) walk(o.children, depth + 1);
      else out.push(id);
    }
  };
  walk(page.order, 0);
  return out;
}

export function hitTest(doc: FormChemDocument, page: Page, p: Point, opts: HitOptions): Hit {
  const order = visibleOrder(doc, page);
  const zoom = opts.zoom > 0 ? opts.zoom : 1;
  let atom: Hit = NO_HIT, atomD = Infinity;
  let bond: Hit = NO_HIT, bondD = Infinity;
  for (const id of order) {
    const frag = doc.objects[id];
    if (!isFragment(frag) || frag.locked) continue;
    const style = styleFor(doc, frag);
    const r = atomRadius(style, zoom);
    const box = fragBox(frag);
    if (!box || !inBox(p, inflate(box, Math.max(r, style.bond_length) * 2.5))) continue;
    for (const a of Object.values(frag.atoms)) {
      if (ignored(opts.ignoreAtoms, frag.id, a.id)) continue;
      const lb = opts.labelBox?.(frag.id, a.id);
      const centre = Math.hypot(p[0] - a.x, p[1] - a.y);
      let d = centre;
      if (lb) {
        const pad = 2 / zoom;
        d = Math.min(centre, boxDistance(p, inflate(lb, pad)));
        if (d > 0 && centre > r) continue;
      } else if (centre > r) continue;
      if (d < atomD) {
        atomD = d;
        atom = { kind: 'atom', frag: frag.id, atom: a.id, d: centre };
      }
    }
    if (atom.kind !== 'none') continue;
    for (const b of Object.values(frag.bonds)) {
      if (ignored(opts.ignoreAtoms, frag.id, b.a) || ignored(opts.ignoreAtoms, frag.id, b.b)) continue;
      const a1 = frag.atoms[b.a], a2 = frag.atoms[b.b];
      if (!a1 || !a2) continue;
      const tol = Math.max(bondHalfWidth(b, style) + BOND_PX / zoom, (BOND_PX + 1) / zoom);
      const s = segmentDistance(p, [a1.x, a1.y], [a2.x, a2.y]);
      if (s.d <= tol && s.d < bondD) {
        bondD = s.d;
        bond = { kind: 'bond', frag: frag.id, bond: b.id, d: s.d, t: s.t };
      }
    }
  }
  if (atom.kind !== 'none') return atom;
  if (bond.kind !== 'none') return bond;
  const tol = OBJECT_PX / zoom;
  for (let i = order.length - 1; i >= 0; i--) {
    const o = doc.objects[order[i]];
    if (isFragment(o) || o.locked) continue;
    const d = objectDistance(doc, o, p, opts.objectBox);
    if (d <= tol) return { kind: 'object', object: o.id, d };
  }
  return opts.reach ? nearestHit(doc, order, p, opts, opts.reach / zoom) : NO_HIT;
}

const NEAR_END = 0.3;

function nearestHit(doc: FormChemDocument, order: readonly Id[], p: Point, opts: HitOptions, reach: number): Hit {
  let best: Hit = NO_HIT, bestD = reach;
  const take = (d: number, hit: Hit): void => { if (d < bestD) { bestD = d; best = hit; } };
  for (const id of order) {
    const o = doc.objects[id];
    if (o.locked) continue;
    if (!isFragment(o)) {
      const d = objectDistance(doc, o, p, opts.objectBox);
      take(d, { kind: 'object', object: o.id, d });
      continue;
    }
    const box = fragBox(o);
    if (!box || !inBox(p, inflate(box, reach + styleFor(doc, o).bond_length))) continue;
    const free = (a: Id): boolean => !ignored(opts.ignoreAtoms, o.id, a);
    for (const a of Object.values(o.atoms)) {
      if (!free(a.id)) continue;
      const lb = opts.labelBox?.(o.id, a.id), centre = Math.hypot(p[0] - a.x, p[1] - a.y);
      take(lb ? Math.min(centre, boxDistance(p, lb)) : centre, { kind: 'atom', frag: o.id, atom: a.id, d: centre });
    }
    for (const b of Object.values(o.bonds)) {
      const a1 = o.atoms[b.a], a2 = o.atoms[b.b];
      if (!a1 || !a2 || !free(b.a) || !free(b.b)) continue;
      const { d, t } = segmentDistance(p, [a1.x, a1.y], [a2.x, a2.y]);
      if (t < NEAR_END || t > 1 - NEAR_END) take(d, { kind: 'atom', frag: o.id, atom: t < NEAR_END ? b.a : b.b, d });
      else take(d, { kind: 'bond', frag: o.id, bond: b.id, d, t });
    }
  }
  return best;
}

export type Region = { kind: 'rect'; box: Box } | { kind: 'lasso'; points: Point[] };

export function rectFrom(a: Point, b: Point): Box {
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
}

function inPolygon(p: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const cross = (o: Point, p: Point, q: Point): number => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

const boxPolygon = (b: Box): Point[] => [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];

export function regionPolygon(r: Region): Point[] {
  return r.kind === 'rect' ? boxPolygon(r.box) : r.points;
}

export function inRegion(p: Point, r: Region): boolean {
  return r.kind === 'rect' ? inBox(p, r.box) : r.points.length > 2 && inPolygon(p, r.points);
}

function segmentTouches(a: Point, b: Point, r: Region): boolean {
  if (inRegion(a, r) || inRegion(b, r)) return true;
  const poly = regionPolygon(r);
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (segmentsCross(a, b, poly[j], poly[i])) return true;
  return false;
}

function boxTouches(b: Box, r: Region): boolean {
  const poly = boxPolygon(b);
  if (poly.some((p) => inRegion(p, r))) return true;
  const shape = regionPolygon(r);
  if (shape.some((p) => inBox(p, b))) return true;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (segmentTouches(poly[j], poly[i], r)) return true;
  return false;
}

export interface RegionOptions {
  partial?: boolean;
  objectBox?: (id: Id) => Box | null;
}

export interface RegionResult { atoms: string[]; bonds: string[]; objects: Id[] }

export function regionHits(doc: FormChemDocument, page: Page, region: Region, opts: RegionOptions = {}): RegionResult {
  const out: RegionResult = { atoms: [], bonds: [], objects: [] };
  for (const id of visibleOrder(doc, page)) {
    const o = doc.objects[id];
    if (o.locked) continue;
    if (isFragment(o)) {
      const inside = new Set<Id>();
      for (const a of Object.values(o.atoms)) if (inRegion([a.x, a.y], region)) inside.add(a.id);
      const touched = new Set(inside);
      for (const b of Object.values(o.bonds)) {
        const a1 = o.atoms[b.a], a2 = o.atoms[b.b];
        if (!a1 || !a2) continue;
        const both = inside.has(b.a) && inside.has(b.b);
        if (both || (opts.partial && segmentTouches([a1.x, a1.y], [a2.x, a2.y], region))) {
          out.bonds.push(selectionKey(id, b.id));
          touched.add(b.a);
          touched.add(b.b);
        }
      }
      for (const a of touched) out.atoms.push(selectionKey(id, a));
      const n = Object.keys(o.atoms).length;
      if (n && (inside.size === n || (opts.partial && touched.size === n))) out.objects.push(id);
      continue;
    }
    const b = objectBounds(doc, id, opts.objectBox);
    if (!b) continue;
    const full = boxPolygon(b).every((p) => inRegion(p, region));
    if (full || (opts.partial && boxTouches(b, region))) out.objects.push(id);
  }
  return out;
}

export function regionSelect(doc: FormChemDocument, page: Page, region: Region, opts: RegionOptions = {}): Selection {
  const r = regionHits(doc, page, region, opts);
  return makeSelection(r.atoms, r.bonds, r.objects);
}

export function sameHit(a: Hit, b: Hit): boolean {
  if (a === b) return true;
  if (a.kind !== b.kind) return false;
  if (a.kind === 'atom' && b.kind === 'atom') return a.frag === b.frag && a.atom === b.atom;
  if (a.kind === 'bond' && b.kind === 'bond') return a.frag === b.frag && a.bond === b.bond;
  if (a.kind === 'object' && b.kind === 'object') return a.object === b.object;
  return a.kind === 'none';
}

export function hitExists(doc: FormChemDocument, h: Hit): boolean {
  if (h.kind === 'none') return true;
  if (h.kind === 'object') return h.object in doc.objects;
  const f = doc.objects[h.frag];
  if (!isFragment(f)) return false;
  return h.kind === 'atom' ? h.atom in f.atoms : h.bond in f.bonds;
}
