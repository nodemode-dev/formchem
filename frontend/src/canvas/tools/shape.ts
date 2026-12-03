import type { Point, ShapeObject } from '../../engine/model';
import type { Rect } from '../geom';
import type { ToolContext, ToolPointer } from '../types';
import type { Draft } from './draft';
import { BoxTool, boxAround } from './objects';

export type ShapeGeom = 'rect' | 'round_rect' | 'ellipse' | 'polygon';

export const POLYGON_SIDES = 6;
export const SHAPE_CLICK_BONDS = 3;

export function shapeObject(id: string, geom: ShapeGeom, r: Rect, sides = POLYGON_SIDES): ShapeObject {
  const o: ShapeObject = { id, kind: 'shape', geom, x: r.x, y: r.y, w: r.w, h: r.h, fill: null };
  if (geom === 'polygon') o.sides = Math.max(3, Math.min(12, Math.round(sides)));
  return o;
}

export class ShapeTool extends BoxTool {
  constructor(id: string, readonly geom: ShapeGeom, readonly sides = POLYGON_SIDES) {
    super(id, 'Add shape');
  }

  protected clickBox(ctx: ToolContext, at: Point): Rect {
    const s = ctx.style().bond_length * SHAPE_CLICK_BONDS;
    return boxAround(at, s, this.geom === 'rect' || this.geom === 'round_rect' ? s * 0.75 : s);
  }

  protected build(_ctx: ToolContext, d: Draft, r: Rect, _p: ToolPointer, _dragged: boolean): boolean {
    d.addObject(shapeObject(this.oid, this.geom, r, this.sides));
    return true;
  }
}
