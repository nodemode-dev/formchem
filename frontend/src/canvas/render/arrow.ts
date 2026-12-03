import type { ArrowHead, ArrowObject, ArrowType, FormChemDocument, Style } from '../../engine/model';
import { bondSpacing } from '../../engine/model';
import { anchorDeps, arrowEnds } from './anchors';
import { add, dist, fmt, left, lerp, mul, pts, sub, unit, type Box, type V } from './geom';
import type { ChemGeometry, ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import type { Attrs, NodeSpec } from './svg';

export type Curve =
  | { kind: 'line'; a: V; b: V }
  | { kind: 'arc'; c: V; r: number; a0: number; sweep: number };

export function curveLength(k: Curve): number {
  return k.kind === 'line' ? dist(k.a, k.b) : k.r * Math.abs(k.sweep);
}

export function curvePoint(k: Curve, s: number): V {
  if (k.kind === 'line') {
    const l = dist(k.a, k.b);
    return l > 1e-9 ? lerp(k.a, k.b, s / l) : k.a;
  }
  const t = k.a0 + Math.sign(k.sweep) * (s / k.r);
  return [k.c[0] + k.r * Math.cos(t), k.c[1] + k.r * Math.sin(t)];
}

export function subCurve(k: Curve, s0: number, s1: number): Curve {
  if (k.kind === 'line') return { kind: 'line', a: curvePoint(k, s0), b: curvePoint(k, s1) };
  const sg = Math.sign(k.sweep);
  return { kind: 'arc', c: k.c, r: k.r, a0: k.a0 + (sg * s0) / k.r, sweep: (sg * (s1 - s0)) / k.r };
}

export function offsetCurve(k: Curve, o: number): Curve {
  if (k.kind === 'line') {
    const n = mul(left(unit(sub(k.b, k.a))), o);
    return { kind: 'line', a: add(k.a, n), b: add(k.b, n) };
  }
  return { ...k, r: Math.max(0.1, k.r + o * Math.sign(k.sweep)) };
}

export function reverseCurve(k: Curve): Curve {
  return k.kind === 'line' ? { kind: 'line', a: k.b, b: k.a } : { ...k, a0: k.a0 + k.sweep, sweep: -k.sweep };
}

export function curvePath(k: Curve): string {
  const a = curvePoint(k, 0);
  if (k.kind === 'line') return `M${fmt(a[0])} ${fmt(a[1])}L${fmt(k.b[0])} ${fmt(k.b[1])}`;
  const b = curvePoint(k, curveLength(k));
  const large = Math.abs(k.sweep) > Math.PI ? 1 : 0;
  return `M${fmt(a[0])} ${fmt(a[1])}A${fmt(k.r)} ${fmt(k.r)} 0 ${large} ${k.sweep > 0 ? 1 : 0} ${fmt(b[0])} ${fmt(b[1])}`;
}

export function curveSamples(k: Curve, n = 24): V[] {
  if (k.kind === 'line') return [k.a, k.b];
  const l = curveLength(k);
  const out: V[] = [];
  for (let i = 0; i <= n; i++) out.push(curvePoint(k, (l * i) / n));
  return out;
}

export function bentCurve(a: V, b: V, bendDeg: number): Curve {
  const chord = dist(a, b);
  const th = Math.min(Math.abs(bendDeg), 359) * (Math.PI / 180);
  if (chord < 1e-6 || th < 1e-3) return { kind: 'line', a, b };
  const s = Math.sign(bendDeg);
  const r = chord / (2 * Math.sin(th / 2));
  const n = left(unit(sub(b, a)));
  const m = lerp(a, b, 0.5);
  const c = sub(m, mul(n, s * r * Math.cos(th / 2)));
  const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]);
  const end = (sw: number): V => [c[0] + r * Math.cos(a0 + sw), c[1] + r * Math.sin(a0 + sw)];
  const sweep = dist(end(th), b) <= dist(end(-th), b) ? th : -th;
  return { kind: 'arc', c, r, a0, sweep };
}

export interface ArrowShape {
  shafts: { curve: Curve; dashed: boolean }[];
  strokes: V[][];
  fills: V[][];
  outlines: V[][];
  lw: number;
}

interface Defaults { head: ArrowHead; tail: ArrowHead }

const DEFAULTS: Record<ArrowType, Defaults> = {
  forward: { head: 'full', tail: 'none' },
  equilibrium: { head: 'half_left', tail: 'half_left' },
  equilibrium_unbalanced: { head: 'half_left', tail: 'half_left' },
  reversible: { head: 'full', tail: 'full' },
  resonance: { head: 'full', tail: 'full' },
  retro: { head: 'open', tail: 'none' },
  nogo_cross: { head: 'full', tail: 'none' },
  nogo_slash: { head: 'full', tail: 'none' },
  dashed: { head: 'full', tail: 'none' },
  curved: { head: 'full', tail: 'none' },
  fishhook: { head: 'half_left', tail: 'none' },
  arc: { head: 'full', tail: 'none' },
  plain: { head: 'none', tail: 'none' },
  fragmentation: { head: 'full', tail: 'none' },
  dissociation: { head: 'full', tail: 'none' },
};

const rotate = (d: V, deg: number): V => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [d[0] * c + d[1] * s, -d[0] * s + d[1] * c];
};

function bendOf(obj: ArrowObject): number {
  const b = obj.bend ?? 0;
  if (obj.type !== 'arc') return b;
  if (!b) return 180;
  return Math.sign(b) * Math.min(345, Math.max(15, Math.abs(b)));
}

interface HeadDims { hl: number; hw: number }

function head(shape: ArrowShape, k: Curve, atEnd: boolean, kind: ArrowHead, d: HeadDims): number {
  if (kind === 'none') return 0;
  const l = curveLength(k);
  const back = Math.min(d.hl, l);
  const tip = curvePoint(k, atEnd ? l : 0);
  const behind = curvePoint(k, atEnd ? l - back : back);
  const u = unit(sub(tip, behind));
  const n = left(u);
  const base = sub(tip, mul(u, d.hl));
  const notch = sub(tip, mul(u, 0.75 * d.hl));
  const l1 = add(base, mul(n, d.hw)), r1 = sub(base, mul(n, d.hw));
  switch (kind) {
    case 'full':
      shape.fills.push([tip, l1, notch, r1]);
      return 0.7 * d.hl;
    case 'half_left':
      shape.fills.push([tip, l1, notch]);
      return 0;
    case 'half_right':
      shape.fills.push([tip, r1, notch]);
      return 0;
    case 'open':
      shape.strokes.push([l1, tip, r1]);
      return 0;
    case 'hollow':
      shape.outlines.push([tip, l1, r1]);
      return d.hl;
  }
}

function single(shape: ArrowShape, k: Curve, h: ArrowHead, t: ArrowHead, d: HeadDims, dashed: boolean): void {
  const l = curveLength(k);
  const ch = head(shape, k, true, h, d);
  const ct = head(shape, k, false, t, d);
  if (l - ch - ct > 0.01) shape.shafts.push({ curve: subCurve(k, ct, l - ch), dashed });
}

function retro(shape: ArrowShape, k: Curve, g: number, obj: ArrowObject): void {
  const W = obj.head_width ?? g;
  const Lc = obj.head_length ?? 1.6 * W;
  const l = curveLength(k);
  const tip = curvePoint(k, l);
  const u = unit(sub(tip, curvePoint(k, Math.max(0, l - Lc))));
  const n = left(u);
  const base = sub(tip, mul(u, Lc));
  shape.strokes.push([add(base, mul(n, W)), tip, sub(base, mul(n, W))]);
  const back = (Lc * (g / 2)) / Math.max(W, 1e-6);
  for (const o of [g / 2, -g / 2]) {
    const side = offsetCurve(k, o);
    shape.shafts.push({ curve: subCurve(side, 0, Math.max(0, curveLength(side) - back)), dashed: !!obj.dashed });
  }
}

export function arrowShape(obj: ArrowObject, doc: FormChemDocument, style: Style, chem: ChemGeometry): ArrowShape {
  const lw = obj.line_width ?? style.line_width;
  const shape: ArrowShape = { shafts: [], strokes: [], fills: [], outlines: [], lw };
  const ends = arrowEnds(obj, doc, chem);
  let k = bentCurve(ends.tail, ends.head, bendOf(obj));
  const full = curveLength(k);
  if (full < 1e-6) return shape;
  if (ends.trimTail || ends.trimHead) {
    const s0 = Math.min(ends.trimTail, full * 0.4), s1 = full - Math.min(ends.trimHead, full * 0.4);
    k = subCurve(k, s0, s1);
  }
  const l = curveLength(k);
  const def = DEFAULTS[obj.type] ?? DEFAULTS.forward;
  const h = obj.head ?? def.head, t = obj.tail ?? def.tail;
  const d: HeadDims = { hl: obj.head_length ?? 6 * lw, hw: obj.head_width ?? 2.5 * lw };
  const dashed = !!obj.dashed || obj.type === 'dashed';
  const L = style.bond_length;
  const g = bondSpacing(style);
  switch (obj.type) {
    case 'equilibrium':
    case 'equilibrium_unbalanced':
    case 'reversible': {
      const upper = offsetCurve(k, g / 2);
      let lower = reverseCurve(offsetCurve(k, -g / 2));
      if (obj.type === 'equilibrium_unbalanced') {
        const f = Math.min(1, Math.max(0.1, obj.shorter ?? 0.6));
        const ll = curveLength(lower);
        lower = subCurve(lower, (ll * (1 - f)) / 2, (ll * (1 + f)) / 2);
      }
      single(shape, upper, h, 'none', d, dashed);
      single(shape, lower, t, 'none', d, dashed);
      break;
    }
    case 'retro':
      retro(shape, k, Math.max(g, 2.5 * lw), obj);
      break;
    case 'fragmentation': {
      shape.shafts.push({ curve: k, dashed });
      const end = curvePoint(k, l);
      const n = left(unit(sub(end, curvePoint(k, Math.max(0, l - Math.min(l, d.hl))))));
      const arm: Curve = { kind: 'line', a: end, b: add(end, mul(n, Math.max(0.35 * l, 2.5 * d.hl))) };
      single(shape, arm, h, 'none', d, false);
      break;
    }
    default: {
      single(shape, k, h, t, d, dashed);
      const m = curvePoint(k, l / 2);
      const u = unit(sub(curvePoint(k, Math.min(l, l / 2 + 0.5)), curvePoint(k, Math.max(0, l / 2 - 0.5))));
      const half = Math.max(0.18 * L, 2 * d.hw);
      if (obj.type === 'nogo_cross') {
        for (const deg of [45, -45]) {
          const v = rotate(u, deg);
          shape.strokes.push([sub(m, mul(v, half)), add(m, mul(v, half))]);
        }
      } else if (obj.type === 'nogo_slash') {
        const v = rotate(u, 60);
        shape.strokes.push([sub(m, mul(v, half)), add(m, mul(v, half))]);
      } else if (obj.type === 'dissociation') {
        const a = curvePoint(k, 0);
        const n = left(unit(sub(curvePoint(k, Math.min(l, 1)), a)));
        shape.strokes.push([add(a, mul(n, 1.6 * d.hw)), sub(a, mul(n, 1.6 * d.hw))]);
      }
    }
  }
  return shape;
}

export function shapePoints(shape: ArrowShape): V[] {
  const out: V[] = [];
  for (const s of shape.shafts) out.push(...curveSamples(s.curve));
  for (const list of [shape.strokes, shape.fills, shape.outlines]) for (const p of list) out.push(...p);
  return out;
}

export function shapeBox(shape: ArrowShape): Box | null {
  const ps = shapePoints(shape);
  if (!ps.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ps) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const m = shape.lw / 2;
  return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
}

function arrowView(obj: ArrowObject, ctx: ObjectCtx): ObjectView {
  const shape = arrowShape(obj, ctx.doc, ctx.style, ctx.chem);
  const c = ctx.colour, w = fmt(shape.lw);
  const line = (extra: Attrs): Attrs => ({ fill: 'none', stroke: c, 'stroke-width': w, class: 'fc-ln', ...extra });
  const specs: NodeSpec[] = [];
  const dash = `${fmt(1.2 * ctx.style.hash_spacing)} ${fmt(0.8 * ctx.style.hash_spacing)}`;
  for (const s of shape.shafts) {
    const a = line({ d: curvePath(s.curve), 'stroke-linecap': 'butt' });
    if (s.dashed) a['stroke-dasharray'] = dash;
    specs.push({ tag: 'path', a });
  }
  for (const p of shape.strokes) specs.push({ tag: 'polyline', a: line({ points: pts(p), 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter' }) });
  for (const p of shape.outlines) specs.push({ tag: 'polygon', a: line({ points: pts(p), 'stroke-linejoin': 'miter' }) });
  for (const p of shape.fills) specs.push({ tag: 'polygon', a: { points: pts(p), fill: c, stroke: 'none', class: 'fc-head' } });
  return { specs, box: shapeBox(shape) };
}

export const arrowKind: ObjectKindDef<'arrow'> = { view: arrowView, deps: anchorDeps };
