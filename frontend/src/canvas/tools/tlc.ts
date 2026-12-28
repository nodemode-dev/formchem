import type { Id, Point, TlcLane, TlcObject, TlcSpot } from '../../engine/model';
import { objectPath } from '../../engine/ops';
import { byFinger, reach } from '../../ui/touch';
import type { Rect } from '../geom';
import { spotGeom, tlcLayout } from '../render/tlc';
import type { ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor, moved, previewDraft } from './common';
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

export const laneX = (t: TlcObject, i: number): number => tlcLayout(t).laneX[i] ?? t.x + t.w / 2;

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

export interface SpotRef { lane: number; spot: number }

export function spotAt(t: TlcObject, p: Point, slop = 1.5): SpotRef | null {
  const lay = tlcLayout(t);
  let best: SpotRef | null = null, bestD = Infinity;
  t.lanes.forEach((lane, li) => {
    lane.spots.forEach((s, si) => {
      const g = spotGeom(s, lay.laneX[li], lay);
      const tail = s.shape === 'smear' ? 3.2 * g.ry : g.ry;
      const dx = Math.max(0, Math.abs(p[0] - g.cx) - g.rx), dy = p[1] < g.cy ? Math.max(0, g.cy - g.ry - p[1]) : Math.max(0, p[1] - g.cy - tail);
      const d = Math.hypot(dx, dy);
      if (d <= slop && d < bestD) { bestD = d; best = { lane: li, spot: si }; }
    });
  });
  return best;
}

export function tickAt(t: TlcObject, p: Point, slop = 3): number {
  const lay = tlcLayout(t);
  if (Math.abs(p[1] - lay.originY) > slop) return -1;
  const i = nearestLane(t, p[0]);
  return i >= 0 && Math.abs(lay.laneX[i] - p[0]) <= Math.max(slop, lay.laneW * 0.3) ? i : -1;
}

export function laneLabelAt(t: TlcObject, p: Point, size: number): number {
  if (p[1] < t.y + t.h || p[1] > t.y + t.h + size * 2) return -1;
  return p[0] >= t.x && p[0] <= t.x + t.w ? nearestLane(t, p[0]) : -1;
}

export function rfTable(t: TlcObject): Array<{ lane: number; label?: string; rf: number[] }> {
  return t.lanes.map((l, i) => ({ lane: i + 1, ...(l.label ? { label: l.label } : {}), rf: l.spots.map((s) => s.rf) }));
}

export function noteRf(d: Draft, oid: Id): void {
  const t = d.doc.objects[oid];
  if (!t || t.kind !== 'tlc') return;
  const rf = rfTable(t);
  if (JSON.stringify(t.data?.rf) === JSON.stringify(rf)) return;
  if (t.data) d.push({ op: 'set', path: objectPath(oid, 'data', 'rf'), value: rf });
  else d.push({ op: 'set', path: objectPath(oid, 'data'), value: { rf } });
}

export function addSpot(d: Draft, oid: Id, at: Point): boolean {
  const t = d.doc.objects[oid];
  if (!t || t.kind !== 'tlc' || !t.lanes.length) return false;
  const i = nearestLane(t, at[0]);
  const spot: TlcSpot = { id: itemId(), rf: rfAt(t, at[1]) };
  d.push({ op: 'ins', path: objectPath(oid, 'lanes', { id: t.lanes[i].id }, 'spots'), value: spot });
  noteRf(d, oid);
  return true;
}

export function removeSpot(d: Draft, oid: Id, ref: SpotRef): boolean {
  const t = d.doc.objects[oid];
  const lane = t?.kind === 'tlc' ? t.lanes[ref.lane] : undefined;
  const spot = lane?.spots[ref.spot];
  if (!t || t.kind !== 'tlc' || !lane || !spot) return false;
  if (lane.spots.length === 1 && t.lanes.length > 1) d.push({ op: 'del', path: objectPath(oid, 'lanes'), id: lane.id });
  else d.push({ op: 'del', path: objectPath(oid, 'lanes', { id: lane.id }, 'spots'), id: spot.id });
  noteRf(d, oid);
  return true;
}

export function addLane(d: Draft, oid: Id, after: number, copy = false): boolean {
  const t = d.doc.objects[oid];
  if (!t || t.kind !== 'tlc') return false;
  const src = t.lanes[Math.max(0, Math.min(after, t.lanes.length - 1))];
  const lane: TlcLane = copy && src ? { ...structuredClone(src), id: itemId(), spots: src.spots.map((s) => ({ ...s, id: itemId() })) } : { id: itemId(), spots: [] };
  d.push({ op: 'ins', path: objectPath(oid, 'lanes'), index: Math.max(0, Math.min(t.lanes.length, after + 1)), value: lane });
  noteRf(d, oid);
  return true;
}

export function removeLane(d: Draft, oid: Id, index: number): boolean {
  const t = d.doc.objects[oid];
  if (!t || t.kind !== 'tlc' || t.lanes.length < 2 || !t.lanes[index]) return false;
  d.push({ op: 'del', path: objectPath(oid, 'lanes'), id: t.lanes[index].id });
  noteRf(d, oid);
  return true;
}

export function setLaneLabel(d: Draft, oid: Id, index: number, label: string): boolean {
  const t = d.doc.objects[oid];
  const lane = t?.kind === 'tlc' ? t.lanes[index] : undefined;
  if (!lane || (lane.label ?? '') === label) return false;
  d.push({ op: 'set', path: objectPath(oid, 'lanes', { id: lane.id }, 'label'), value: label || undefined });
  noteRf(d, oid);
  return true;
}

type Grab =
  | { kind: 'spot'; oid: Id; ref: SpotRef; start: ToolPointer; spot: TlcSpot; beside?: boolean }
  | { kind: 'tick'; oid: Id; lane: number; start: ToolPointer; beside?: boolean };

const plateAt = (ctx: ToolContext, p: ToolPointer): TlcObject | null => {
  const h = p.hit;
  const o = h.kind === 'object' ? ctx.client.doc.objects[h.object] : undefined;
  if (o?.kind === 'tlc' && !o.locked) return o;
  for (const id of ctx.client.doc.pages.find((pg) => pg.id === ctx.page())?.order ?? []) {
    const t = ctx.client.doc.objects[id];
    if (t?.kind === 'tlc' && !t.locked && !t.hidden && p.doc[0] >= t.x && p.doc[0] <= t.x + t.w && p.doc[1] >= t.y && p.doc[1] <= t.y + t.h + ctx.style().caption_font.size * 2) return t;
  }
  return null;
};

export class TlcTool extends BoxTool {
  private grab: Grab | null = null;
  private last: ToolPointer | null = null;

  constructor(id: string) {
    super(id, 'Add TLC plate');
  }

  down(ctx: ToolContext, p: ToolPointer): void {
    this.grab = null;
    const t = p.button === 0 ? plateAt(ctx, p) : null;
    if (t) {
      const ref = spotAt(t, p.doc);
      if (ref && p.mod) {
        const d = draftFor(ctx, [t.id]);
        if (removeSpot(d, t.id, ref)) commitDraft(ctx, 'Delete TLC spot', d);
        return;
      }
      if (ref) { this.grab = { kind: 'spot', oid: t.id, ref, start: p, spot: t.lanes[ref.lane].spots[ref.spot] }; return; }
      const tick = tickAt(t, p.doc);
      if (tick >= 0) { this.grab = { kind: 'tick', oid: t.id, lane: tick, start: p }; return; }
      const size = ctx.style().caption_font.size * 0.7;
      const label = (p as ToolPointer & { clicks?: number }).clicks === 2 || p.doc[1] > t.y + t.h ? laneLabelAt(t, p.doc, size) : -1;
      if (label >= 0) { this.editLabel(ctx, t, label); return; }
      const near = byFinger() ? reach(0) / ctx.viewport().zoom : 0;
      const by = near ? spotAt(t, p.doc, near) : null, lane = near && !by ? tickAt(t, p.doc, near) : -1;
      if (by) this.grab = { kind: 'spot', oid: t.id, ref: by, start: p, spot: t.lanes[by.lane].spots[by.spot], beside: true };
      else if (lane >= 0) this.grab = { kind: 'tick', oid: t.id, lane, start: p, beside: true };
      if (this.grab) return;
    }
    super.down(ctx, p);
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    this.last = p;
    const g = this.grab;
    if (!g) { super.move(ctx, p); return; }
    if (!moved(g.start, p)) return;
    previewDraft(ctx, this.dragDraft(ctx, g, p));
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const g = this.grab;
    this.grab = null;
    if (!g) { super.up(ctx, p); return; }
    if (g.beside && !moved(g.start, p)) { super.down(ctx, g.start); super.up(ctx, p); return; }
    if (!moved(g.start, p)) { ctx.client.preview(null); return; }
    const d = this.dragDraft(ctx, g, p);
    const label = g.kind === 'tick' ? 'Reorder TLC lanes' : g.start.alt ? 'Duplicate TLC spot' : g.start.shift ? 'Resize TLC spot' : 'Move TLC spot';
    if (d) commitDraft(ctx, label, d);
    else ctx.client.preview(null);
  }

  key(ctx: ToolContext, e: KeyboardEvent): boolean {
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.last && !this.grab) {
      const t = plateAt(ctx, this.last);
      const ref = t ? spotAt(t, this.last.doc) : null;
      if (t && ref) {
        const d = draftFor(ctx, [t.id]);
        if (removeSpot(d, t.id, ref)) commitDraft(ctx, 'Delete TLC spot', d);
        return true;
      }
    }
    if (e.key === 'Escape' && this.grab) {
      this.grab = null;
      ctx.client.preview(null);
      return true;
    }
    return super.key(ctx, e);
  }

  protected cancel(ctx: ToolContext): void {
    if (this.grab) ctx.client.preview(null);
    this.grab = null;
    super.cancel(ctx);
  }

  private dragDraft(ctx: ToolContext, g: Grab, p: ToolPointer): Draft | null {
    const d = draftFor(ctx, [g.oid]);
    const t = d.doc.objects[g.oid];
    if (!t || t.kind !== 'tlc') return null;
    if (g.kind === 'tick') {
      const to = nearestLane(t, p.doc[0]);
      if (to < 0 || to === g.lane) return null;
      d.push({ op: 'move', path: objectPath(g.oid, 'lanes'), id: t.lanes[g.lane].id, to });
      noteRf(d, g.oid);
      return d;
    }
    const lane = t.lanes[g.ref.lane];
    if (!lane) return null;
    if (g.start.shift) {
      const lay = tlcLayout(t);
      const base = spotGeom(g.spot, lay.laneX[g.ref.lane], lay);
      const dx = p.doc[0] - g.start.doc[0], dy = p.doc[1] - g.start.doc[1];
      const rx = Math.max(0.5, Math.min(lay.laneW / 2, base.rx + dx));
      const ry = Math.max(0.5, base.ry + dy);
      const round = Math.abs(dx) > 0 && Math.abs(Math.abs(dy) - Math.abs(dx)) < 0.75;
      const next: TlcSpot = round ? { ...g.spot, rx: Math.max(rx, ry) } : { ...g.spot, rx, ry, shape: g.spot.shape === 'smear' ? 'smear' : 'ellipse' };
      if (round && next.shape === 'ellipse') next.ry = next.rx;
      d.push({ op: 'set', path: objectPath(g.oid, 'lanes', { id: lane.id }, 'spots', { id: g.spot.id }), value: next });
      return d;
    }
    const to = nearestLane(t, p.doc[0]);
    const target = t.lanes[to];
    if (!target) return null;
    const lay = tlcLayout(t);
    const y0 = lay.originY - g.spot.rf * (lay.originY - lay.frontY);
    const rf = rfAt(t, y0 + p.doc[1] - g.start.doc[1]);
    const spot: TlcSpot = { ...g.spot, rf, ...(g.start.alt ? { id: itemId() } : {}) };
    if (g.start.alt) d.push({ op: 'ins', path: objectPath(g.oid, 'lanes', { id: target.id }, 'spots'), value: spot });
    else if (target.id === lane.id) d.push({ op: 'set', path: objectPath(g.oid, 'lanes', { id: lane.id }, 'spots', { id: g.spot.id }), value: spot });
    else {
      d.push({ op: 'del', path: objectPath(g.oid, 'lanes', { id: lane.id }, 'spots'), id: g.spot.id });
      d.push({ op: 'ins', path: objectPath(g.oid, 'lanes', { id: target.id }, 'spots'), value: spot });
    }
    noteRf(d, g.oid);
    return d;
  }

  private editLabel(ctx: ToolContext, t: TlcObject, lane: number): void {
    const size = ctx.style().caption_font.size * 0.7;
    const at: Point = [laneX(t, lane), t.y + t.h + size * 0.2];
    ctx.editText(at, t.lanes[lane]?.label ?? '', (text) => {
      if (text === null) return;
      const d = draftFor(ctx, [t.id]);
      if (setLaneLabel(d, t.id, lane, text.trim())) commitDraft(ctx, 'Label TLC lane', d);
    });
  }

  protected click(ctx: ToolContext, p: ToolPointer): boolean {
    const t = plateAt(ctx, p);
    if (!t || p.doc[1] > t.y + t.h) return false;
    const d = draftFor(ctx, [t.id]);
    if (addSpot(d, t.id, p.doc)) commitDraft(ctx, 'Add TLC spot', d);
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
