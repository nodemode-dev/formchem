import type { ShapeObject } from '../../engine/model';
import { fmt, inflate, pts, union, type V } from './geom';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import { fillPaint, rotatedBox, rotation, strokeAttrs } from './paint';
import type { Attrs, NodeSpec } from './svg';

export function polygonPoints(x: number, y: number, w: number, h: number, sides: number | undefined): V[] {
  const n = Math.round(Math.min(12, Math.max(3, sides ?? 6)));
  const cx = x + w / 2, cy = y + h / 2;
  const t0 = -Math.PI / 2 + (n % 2 ? 0 : Math.PI / n);
  const out: V[] = [];
  for (let i = 0; i < n; i++) {
    const t = t0 + (2 * Math.PI * i) / n;
    out.push([cx + (w / 2) * Math.cos(t), cy + (h / 2) * Math.sin(t)]);
  }
  return out;
}

export const cornerRadius = (obj: ShapeObject): number => Math.min(obj.radius ?? 0.1 * Math.min(obj.w, obj.h), Math.min(obj.w, obj.h) / 2);

function geomSpec(obj: ShapeObject, a: Attrs): NodeSpec {
  const { x, y, w, h } = obj;
  switch (obj.geom) {
    case 'ellipse':
      return { tag: 'ellipse', a: { cx: fmt(x + w / 2), cy: fmt(y + h / 2), rx: fmt(w / 2), ry: fmt(h / 2), ...a } };
    case 'polygon':
      return { tag: 'polygon', a: { points: pts(polygonPoints(x, y, w, h, obj.sides)), ...a } };
    case 'path':
      return { tag: 'path', a: { d: obj.path ?? '', transform: `translate(${fmt(x)} ${fmt(y)})`, ...a } };
    case 'round_rect': {
      const r = fmt(cornerRadius(obj));
      return { tag: 'rect', a: { x: fmt(x), y: fmt(y), width: fmt(w), height: fmt(h), rx: r, ry: r, ...a } };
    }
    default:
      return { tag: 'rect', a: { x: fmt(x), y: fmt(y), width: fmt(w), height: fmt(h), ...a } };
  }
}

function shapeView(obj: ShapeObject, ctx: ObjectCtx): ObjectView {
  const stroke = strokeAttrs(obj.stroke, ctx.colour, ctx.style.line_width);
  const fill = fillPaint(obj.fill, `fc-grad-${obj.id}`);
  const lw = obj.stroke === null ? 0 : obj.stroke?.width ?? ctx.style.line_width;
  const body: NodeSpec[] = [...fill.defs];
  if (obj.shadow) {
    const sh: Attrs = obj.fill ? { fill: obj.shadow.color, stroke: 'none' } : { fill: 'none', stroke: obj.shadow.color, 'stroke-width': fmt(lw || ctx.style.line_width) };
    body.push({ tag: 'g', a: { transform: `translate(${fmt(obj.shadow.dx)} ${fmt(obj.shadow.dy)})`, class: 'fc-shadow' }, kids: [geomSpec(obj, sh)] });
  }
  body.push(geomSpec(obj, { ...fill.a, ...stroke, 'stroke-linejoin': 'miter' }));
  const g: Attrs = {};
  const tf = rotation(obj.rot, obj.x + obj.w / 2, obj.y + obj.h / 2);
  if (tf) g.transform = tf;
  if (obj.opacity !== undefined && obj.opacity < 1) g.opacity = fmt(Math.max(0, obj.opacity));
  const specs = Object.keys(g).length ? [{ tag: 'g', a: g, kids: body }] : body;
  const base = inflate({ x: obj.x, y: obj.y, w: obj.w, h: obj.h }, lw / 2);
  const boxes = [base];
  if (obj.shadow) boxes.push({ ...base, x: base.x + obj.shadow.dx, y: base.y + obj.shadow.dy });
  return { specs, box: rotatedBox(union(boxes)!, obj.rot, obj.x + obj.w / 2, obj.y + obj.h / 2) };
}

export const shapeKind: ObjectKindDef<'shape'> = { view: shapeView };
