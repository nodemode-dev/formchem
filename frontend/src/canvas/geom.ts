import type { Point, Style } from '../engine/model';

export const DEG = Math.PI / 180;

export const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Point, k: number): Point => [a[0] * k, a[1] * k];
export const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];
export const cross = (a: Point, b: Point): number => a[0] * b[1] - a[1] * b[0];
export const len = (a: Point): number => Math.hypot(a[0], a[1]);
export const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const lerp = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const perp = (a: Point): Point => [a[1], -a[0]];

export function norm(a: Point): Point {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l] : [1, 0];
}

export function normAngle(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

export function angleDiff(a: number, b: number): number {
  const d = normAngle(a - b);
  return d > 180 ? 360 - d : d;
}

export const dirVec = (deg: number): Point => [Math.cos(deg * DEG), -Math.sin(deg * DEG)];

export const angleOf = (v: Point): number => normAngle(Math.atan2(-v[1], v[0]) / DEG);

export const angleFrom = (from: Point, to: Point): number => angleOf(sub(to, from));

export const polar = (origin: Point, deg: number, length: number): Point => add(origin, scale(dirVec(deg), length));

export function rotateAbout(p: Point, c: Point, deg: number): Point {
  const t = deg * DEG;
  const dx = p[0] - c[0];
  const dy = p[1] - c[1];
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  return [c[0] + dx * cos + dy * sin, c[1] - dx * sin + dy * cos];
}

export const flipAbout = (p: Point, c: Point, axis: 'h' | 'v'): Point =>
  axis === 'h' ? [2 * c[0] - p[0], p[1]] : [p[0], 2 * c[1] - p[1]];

export function distToSegment(p: Point, a: Point, b: Point): { d: number; t: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 > 1e-12 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  return { d: dist(p, lerp(a, b, t)), t };
}

export const sideOf = (p: Point, a: Point, b: Point): number => Math.sign(cross(sub(b, a), sub(p, a)));

export const snapAngle = (deg: number, step = 15): number => normAngle(Math.round(deg / step) * step);

export const bondLength = (style: Pick<Style, 'bond_length'>): number => style.bond_length;

export const SNAP_FREE = 15;
export const SNAP_RELATIVE = 30;

export function snapBondAngle(raw: number, opts: { free?: boolean; refs?: number[]; ideal?: number | null } = {}): number {
  if (opts.free) return normAngle(raw);
  if (opts.ideal !== undefined && opts.ideal !== null && angleDiff(raw, opts.ideal) <= SNAP_FREE) return normAngle(opts.ideal);
  const refs = opts.refs ?? [];
  if (!refs.length) return snapAngle(raw, SNAP_FREE);
  const ref = refs[0];
  return normAngle(ref + Math.round((raw - ref) / SNAP_RELATIVE) * SNAP_RELATIVE);
}

export function largestGap(angles: number[]): { start: number; size: number; bisector: number } {
  if (!angles.length) return { start: 0, size: 360, bisector: 30 };
  const s = angles.map(normAngle).sort((x, y) => x - y);
  if (s.length === 1) return { start: s[0], size: 360, bisector: normAngle(s[0] + 180) };
  let best = { start: s[0], size: -1, bisector: 0 };
  for (let i = 0; i < s.length; i++) {
    const a = s[i];
    const b = i + 1 < s.length ? s[i + 1] : s[0] + 360;
    const size = b - a;
    if (size > best.size + 1e-9) best = { start: a, size, bisector: normAngle(a + size / 2) };
  }
  return best;
}

export interface Surroundings {
  neighbours: Point[];
  before?: Point[];
  linear?: boolean;
  chainAngle?: number;
  empty?: number;
}

export function bestDirection(at: Point, s: Surroundings): number {
  const n = s.neighbours;
  if (n.length === 0) return s.empty ?? 30;
  if (n.length === 1) {
    const back = angleFrom(at, n[0]);
    if (s.linear) return normAngle(back + 180);
    const turn = s.chainAngle ?? 120;
    const c1 = normAngle(back + turn);
    const c2 = normAngle(back - turn);
    const p1 = polar(at, c1, 1);
    const p2 = polar(at, c2, 1);
    const prior = (s.before ?? []).filter((q) => dist(q, at) > 1e-6);
    if (prior.length) {
      const ref = prior[0];
      const sRef = sideOf(ref, n[0], at);
      if (sRef !== 0) return sideOf(p1, n[0], at) !== sRef ? c1 : c2;
    }
    return p1[1] < p2[1] - 1e-9 ? c1 : p2[1] < p1[1] - 1e-9 ? c2 : Math.min(c1, c2);
  }
  return largestGap(n.map((q) => angleFrom(at, q))).bisector;
}

export const ringRadius = (n: number, edge: number): number => edge / (2 * Math.sin(Math.PI / n));
export const ringApothem = (n: number, edge: number): number => edge / (2 * Math.tan(Math.PI / n));

export function ringAtPoint(n: number, centre: Point, edge: number, turn = 0): Point[] {
  const r = ringRadius(n, edge);
  const step = 360 / n;
  const start = 270 - step / 2 + turn;
  const out: Point[] = [];
  for (let k = 0; k < n; k++) out.push(polar(centre, start + k * step, r));
  return out;
}

export function ringFromVertex(n: number, vertex: Point, outward: number, edge: number): Point[] {
  const r = ringRadius(n, edge);
  const centre = polar(vertex, outward, r);
  const step = 360 / n;
  const out: Point[] = [vertex];
  for (let k = 1; k < n; k++) out.push(polar(centre, outward + 180 + k * step, r));
  return out;
}

export function ringOnEdge(n: number, a: Point, b: Point, side: 1 | -1): Point[] {
  const edge = dist(a, b);
  const m = mid(a, b);
  const normal = scale(norm(perp(sub(b, a))), side);
  const centre = add(m, scale(normal, ringApothem(n, edge)));
  const step = 360 / n;
  const sign = dist(rotateAbout(a, centre, step), b) < dist(rotateAbout(a, centre, -step), b) ? 1 : -1;
  const out: Point[] = [a, b];
  for (let k = 2; k < n; k++) out.push(rotateAbout(a, centre, sign * step * k));
  return out;
}

export const ringCentre = (pts: Point[]): Point => {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  return pts.length ? [x / pts.length, y / pts.length] : [0, 0];
};

export function zigzag(start: Point, axis: number, count: number, edge: number, phase: 1 | -1, half = 30): Point[] {
  const out: Point[] = [];
  let cur = start;
  for (let k = 0; k < count; k++) {
    const sgn = k % 2 === 0 ? phase : -phase;
    cur = polar(cur, axis + sgn * half, edge);
    out.push(cur);
  }
  return out;
}

export interface Rect { x: number; y: number; w: number; h: number }

export function rectFrom(a: Point, b: Point): Rect {
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
}

export const inRect = (p: Point, r: Rect): boolean => p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.h;

export const rectInside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

export const rectsTouch = (a: Rect, b: Rect): boolean => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

export function unionRect(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const rectCentre = (r: Rect): Point => [r.x + r.w / 2, r.y + r.h / 2];

export function pointInPolygon(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
