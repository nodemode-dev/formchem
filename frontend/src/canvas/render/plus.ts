import type { PlusObject } from '../../engine/model';
import { fmt } from './geom';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import type { NodeSpec } from './svg';

export const plusSize = (obj: PlusObject, bondLength: number): number => obj.size ?? 0.6 * bondLength;

function plusView(obj: PlusObject, ctx: ObjectCtx): ObjectView {
  const s = plusSize(obj, ctx.style.bond_length);
  const h = s / 2, lw = ctx.style.line_width, c = ctx.colour;
  const { x, y } = obj;
  const bar = (x1: number, y1: number, x2: number, y2: number): NodeSpec => ({
    tag: 'line',
    a: { x1: fmt(x1), y1: fmt(y1), x2: fmt(x2), y2: fmt(y2), stroke: c, 'stroke-width': fmt(lw), 'stroke-linecap': 'butt', class: 'fc-ln' },
  });
  const dot = (r: number): NodeSpec => ({ tag: 'circle', a: { cx: fmt(x), cy: fmt(y), r: fmt(r), fill: c, stroke: 'none' } });
  const box = { x: x - h, y: y - h, w: s, h: s };
  switch (obj.symbol ?? 'plus') {
    case 'equals': {
      const g = s * 0.18;
      return { specs: [bar(x - h, y - g, x + h, y - g), bar(x - h, y + g, x + h, y + g)], box };
    }
    case 'dot':
      return { specs: [dot(Math.max(lw, s * 0.08))], box };
    case 'bullet':
      return { specs: [dot(Math.max(1.5 * lw, s * 0.18))], box };
    default:
      return { specs: [bar(x - h, y, x + h, y), bar(x, y - h, x, y + h)], box };
  }
}

export const plusKind: ObjectKindDef<'plus'> = { view: plusView };
