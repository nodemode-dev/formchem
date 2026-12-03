import type { LineObject, Point } from '../../engine/model';
import { fmt, inflate, type V } from './geom';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import { strokeAttrs } from './paint';

type Seg = [V, V, V, V];

export function smoothSegments(ps: readonly Point[]): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < ps.length - 1; i++) {
    const p0 = ps[Math.max(0, i - 1)], p1 = ps[i], p2 = ps[i + 1], p3 = ps[Math.min(ps.length - 1, i + 2)];
    const c1: V = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: V = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    out.push([p1, c1, c2, p2]);
  }
  return out;
}

const bez = (s: Seg, t: number): V => {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * s[0][0] + b * s[1][0] + c * s[2][0] + d * s[3][0], a * s[0][1] + b * s[1][1] + c * s[2][1] + d * s[3][1]];
};

export function linePoints(obj: LineObject): V[] {
  if (!obj.smooth || obj.points.length < 3) return obj.points.map((p) => [p[0], p[1]] as V);
  const out: V[] = [obj.points[0]];
  for (const s of smoothSegments(obj.points)) for (let i = 1; i <= 12; i++) out.push(bez(s, i / 12));
  return out;
}

export function linePath(obj: LineObject): string {
  const ps = obj.points;
  if (!ps.length) return '';
  let d = `M${fmt(ps[0][0])} ${fmt(ps[0][1])}`;
  if (obj.smooth && ps.length >= 3) {
    for (const [, c1, c2, p] of smoothSegments(ps)) d += `C${fmt(c1[0])} ${fmt(c1[1])} ${fmt(c2[0])} ${fmt(c2[1])} ${fmt(p[0])} ${fmt(p[1])}`;
  } else {
    for (let i = 1; i < ps.length; i++) d += `L${fmt(ps[i][0])} ${fmt(ps[i][1])}`;
  }
  return d;
}

function lineView(obj: LineObject, ctx: ObjectCtx): ObjectView {
  if (obj.points.length < 2) return { specs: [], box: null };
  const stroke = strokeAttrs(obj.stroke, ctx.colour, ctx.style.line_width);
  const lw = obj.stroke === null ? 0 : obj.stroke?.width ?? ctx.style.line_width;
  const a = { d: linePath(obj), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...stroke };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of linePoints(obj)) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { specs: [{ tag: 'path', a }], box: inflate({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, lw / 2) };
}

export const lineKind: ObjectKindDef<'line'> = { view: lineView };
