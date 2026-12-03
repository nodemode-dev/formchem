import type { Id, Point, TlcLane, TlcObject, TlcSpot } from '../../engine/model';
import { objectPath } from '../../engine/ops';
import type { Rect } from '../geom';
import type { ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor } from './common';
import type { Draft } from './draft';
import { BoxTool, boxAround, itemId } from './objects';

export const TLC_W = 60;
export const TLC_H = 90;
export const LANE_PT = 20;
export const ORIGIN = 0.1;
export const FRONT = 0.1;

export const laneCount = (w: number): number => Math.max(1, Math.floor(w / LANE_PT));

export const lanes = (n: number): TlcLane[] => Array.from({ length: n }, () => ({ id: itemId(), spots: [] }));

export function tlcObject(id: Id, r: Rect): TlcObject {
  return { id, kind: 'tlc', x: r.x, y: r.y, w: r.w, h: r.h, lanes: lanes(laneCount(r.w)) };
}

export const laneX = (t: TlcObject, i: number): number => t.x + (t.w * (i + 1)) / (t.lanes.length + 1);

export function rfAt(t: TlcObject, y: number): number {
  const origin = t.y + t.h * (1 - (t.origin ?? ORIGIN));
  const front = t.y + t.h * (t.front ?? FRONT);
  const span = origin - front;
  if (span <= 0) return 0;
  return Math.max(0, Math.min(1, Math.round(((origin - y) / span) * 100) / 100));
}

export function nearestLane(t: TlcObject, x: number): number {
  let best = -1;
  let bestD = Infinity;
  t.lanes.forEach((_, i) => {
    const d = Math.abs(laneX(t, i) - x);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

export function addSpot(d: Draft, oid: Id, at: Point): boolean {
  const t = d.doc.objects[oid];
  if (!t || t.kind !== 'tlc' || !t.lanes.length) return false;
  const i = nearestLane(t, at[0]);
  const spot: TlcSpot = { id: itemId(), rf: rfAt(t, at[1]) };
  d.push({ op: 'ins', path: objectPath(oid, 'lanes', { id: t.lanes[i].id }, 'spots'), value: spot });
  return true;
}

export class TlcTool extends BoxTool {
  constructor(id: string) {
    super(id, 'Add TLC plate');
  }

  protected click(ctx: ToolContext, p: ToolPointer): boolean {
    const h = p.hit;
    if (h.kind !== 'object' || ctx.client.doc.objects[h.object]?.kind !== 'tlc') return false;
    const d = draftFor(ctx, [h.object]);
    if (addSpot(d, h.object, p.doc)) commitDraft(ctx, 'Add TLC spot', d);
    return true;
  }

  protected clickBox(_ctx: ToolContext, at: Point): Rect {
    return boxAround(at, TLC_W, TLC_H);
  }

  protected build(_ctx: ToolContext, d: Draft, r: Rect, _p: ToolPointer, _dragged: boolean): boolean {
    d.addObject(tlcObject(this.oid, r));
    return true;
  }
}
