import type { TlcObject, TlcSpot } from '../../engine/model';
import { fmt, union, type Box } from './geom';
import { measure } from './measure';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import { label } from './paint';
import type { Attrs, NodeSpec } from './svg';

export interface TlcLayout {
  originY: number;
  frontY: number;
  laneX: number[];
  laneW: number;
}

export function tlcLayout(obj: TlcObject): TlcLayout {
  const origin = obj.origin ?? 0.1, front = obj.front ?? 0.1;
  const n = Math.max(1, obj.lanes.length);
  const laneW = obj.w / n;
  return {
    originY: obj.y + obj.h - origin * obj.h,
    frontY: obj.y + front * obj.h,
    laneX: obj.lanes.map((_, i) => obj.x + laneW * (i + 0.5)),
    laneW,
  };
}

export interface SpotGeom { cx: number; cy: number; rx: number; ry: number }

export function spotGeom(spot: TlcSpot, laneX: number, lay: TlcLayout): SpotGeom {
  const rx = spot.rx ?? Math.max(0.8, Math.min(2.5, lay.laneW * 0.3));
  const ry = spot.shape === 'circle' || spot.shape === undefined ? rx : spot.ry ?? rx * 0.7;
  return { cx: laneX, cy: lay.originY - spot.rf * (lay.originY - lay.frontY), rx, ry };
}

function spotPath(s: SpotGeom, smear: boolean): string {
  const { cx, cy, rx, ry } = s;
  if (!smear) {
    return `M${fmt(cx - rx)} ${fmt(cy)}A${fmt(rx)} ${fmt(ry)} 0 1 1 ${fmt(cx + rx)} ${fmt(cy)}A${fmt(rx)} ${fmt(ry)} 0 1 1 ${fmt(cx - rx)} ${fmt(cy)}Z`;
  }
  const tail = cy + 3.2 * ry;
  return `M${fmt(cx - rx)} ${fmt(cy)}A${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(cx + rx)} ${fmt(cy)}Q${fmt(cx + rx * 0.6)} ${fmt(cy + 2 * ry)} ${fmt(cx)} ${fmt(tail)}Q${fmt(cx - rx * 0.6)} ${fmt(cy + 2 * ry)} ${fmt(cx - rx)} ${fmt(cy)}Z`;
}

function spotSpecs(obj: TlcObject, spot: TlcSpot, s: SpotGeom, ctx: ObjectCtx): NodeSpec[] {
  const colour = spot.color ?? ctx.colour;
  const lw = fmt(ctx.style.line_width);
  const d = spotPath(s, spot.shape === 'smear');
  const fill = spot.fill ?? 'filled';
  const outline: Attrs = { d, stroke: colour, 'stroke-width': lw, class: 'fc-ln fc-spot', fill: fill === 'filled' ? colour : 'none' };
  if (fill !== 'hatched') return [{ tag: 'path', a: outline }];
  const id = `fc-spot-${obj.id}-${spot.id}`;
  const top = s.cy - s.ry, bottom = s.cy + (spot.shape === 'smear' ? 3.2 : 1) * s.ry;
  const step = Math.max(0.8, ctx.style.line_width * 2.2);
  let hatch = '';
  for (let k = s.cx - s.rx - (bottom - top); k <= s.cx + s.rx; k += step) hatch += `M${fmt(k)} ${fmt(bottom)}L${fmt(k + (bottom - top))} ${fmt(top)}`;
  return [
    { tag: 'clipPath', a: { id }, kids: [{ tag: 'path', a: { d } }] },
    { tag: 'path', a: { d: hatch, stroke: colour, 'stroke-width': fmt(ctx.style.line_width * 0.6), fill: 'none', 'clip-path': `url(#${id})` } },
    { tag: 'path', a: outline },
  ];
}

function tlcView(obj: TlcObject, ctx: ObjectCtx): ObjectView {
  const { x, y, w, h } = obj;
  const c = ctx.colour, lw = ctx.style.line_width;
  const lay = tlcLayout(obj);
  const ln = (x1: number, y1: number, x2: number, y2: number, extra: Attrs = {}): NodeSpec => ({
    tag: 'line', a: { x1: fmt(x1), y1: fmt(y1), x2: fmt(x2), y2: fmt(y2), stroke: c, 'stroke-width': fmt(lw), class: 'fc-ln', ...extra },
  });
  const specs: NodeSpec[] = [
    { tag: 'rect', a: { x: fmt(x), y: fmt(y), width: fmt(w), height: fmt(h), fill: 'none', stroke: c, 'stroke-width': fmt(lw), class: 'fc-ln fc-plate' } },
    ln(x, lay.originY, x + w, lay.originY, { class: 'fc-ln fc-origin' }),
    ln(x, lay.frontY, x + w, lay.frontY, { 'stroke-dasharray': `${fmt(3 * lw + 1)} ${fmt(2 * lw + 1)}`, class: 'fc-ln fc-front' }),
  ];
  const boxes: Box[] = [{ x: x - lw / 2, y: y - lw / 2, w: w + lw, h: h + lw }];
  const font = ctx.style.caption_font;
  const tick = Math.min(2, lay.laneW * 0.2);
  const rfSize = font.size * 0.6;
  const margin = new Set<string>();
  const rfLabel = (text: string, at: readonly [number, number]): void => {
    const lab = label(text, at, font, rfSize, c, 'start', { cls: 'fc-text fc-rf' });
    specs.push(lab.spec);
    boxes.push(lab);
  };
  obj.lanes.forEach((lane, i) => {
    const lx = lay.laneX[i];
    specs.push(ln(lx, lay.originY - tick, lx, lay.originY + tick));
    for (const spot of lane.spots) {
      const s = spotGeom(spot, lx, lay);
      specs.push(...spotSpecs(obj, spot, s, ctx));
      if (!obj.show_rf) continue;
      const text = spot.rf.toFixed(2);
      const room = lay.laneW / 2 - s.rx - 1;
      if (measure.width(text, rfSize, font.family) <= room) rfLabel(text, [s.cx + s.rx + 0.8, s.cy + rfSize * 0.35]);
      else if (!margin.has(text)) {
        margin.add(text);
        specs.push(ln(x + w, s.cy, x + w + 1.5, s.cy));
        rfLabel(text, [x + w + 2.2, s.cy + rfSize * 0.35]);
      }
    }
    if (lane.label) {
      const size = font.size * 0.7;
      const lab = label(lane.label, [lx, y + h + size * 1.1], font, size, c, 'middle');
      specs.push(lab.spec);
      boxes.push(lab);
    }
  });
  return { specs, box: union(boxes) };
}

export const tlcKind: ObjectKindDef<'tlc'> = { view: tlcView };
