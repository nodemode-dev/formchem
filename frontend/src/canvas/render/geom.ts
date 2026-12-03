export type V = readonly [number, number];

export const v = (x: number, y: number): V => [x, y];
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k];
export const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1];
export const cross = (a: V, b: V): number => a[0] * b[1] - a[1] * b[0];
export const len = (a: V): number => Math.hypot(a[0], a[1]);
export const dist = (a: V, b: V): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const mid = (a: V, b: V): V => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

export function unit(a: V): V {
  const l = Math.hypot(a[0], a[1]);
  return l > 1e-9 ? [a[0] / l, a[1] / l] : [1, 0];
}

export const left = (d: V): V => [d[1], -d[0]];

export const angleOf = (d: V): number => Math.atan2(-d[1], d[0]);
export const dirOf = (rad: number): V => [Math.cos(rad), -Math.sin(rad)];

export function sideOf(a: V, b: V, p: V): number {
  return cross(sub(b, a), sub(p, a)) < 0 ? 1 : -1;
}

export function intersectLines(p: V, d: V, q: V, e: V): number | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9) return null;
  return cross(sub(q, p), e) / den;
}

export interface Box { x: number; y: number; w: number; h: number }

export const inflate = (b: Box, m: number): Box => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });

export function union(boxes: readonly Box[]): Box | null {
  if (!boxes.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function rayBox(o: V, d: V, b: Box): [number, number] | null {
  let t0 = -Infinity, t1 = Infinity;
  const lo = [b.x, b.y], hi = [b.x + b.w, b.y + b.h];
  for (let i = 0; i < 2; i++) {
    if (Math.abs(d[i]) < 1e-12) {
      if (o[i] < lo[i] || o[i] > hi[i]) return null;
      continue;
    }
    let a = (lo[i] - o[i]) / d[i], c = (hi[i] - o[i]) / d[i];
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, c);
  }
  return t0 <= t1 ? [t0, t1] : null;
}

export function rayHits(o: V, d: V, b: Box, maxT = Infinity): boolean {
  const s = rayBox(o, d, b);
  return !!s && s[1] > 0 && s[0] < maxT;
}

export function exitParam(o: V, d: V, boxes: readonly Box[]): number {
  const spans: [number, number][] = [];
  for (const b of boxes) {
    const s = rayBox(o, d, b);
    if (s && s[1] > 0) spans.push(s);
  }
  let t = 0;
  let grew = true;
  while (grew) {
    grew = false;
    for (const [a, c] of spans) {
      if (a <= t + 1e-9 && c > t) {
        t = c;
        grew = true;
      }
    }
  }
  return t;
}

export const fmt = (n: number): string => {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

export const pts = (list: readonly V[]): string => list.map((p) => `${fmt(p[0])},${fmt(p[1])}`).join(' ');
