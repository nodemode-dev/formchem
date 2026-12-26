import type { Id, LineObject, Point } from '../../engine/model';
import { reach } from '../../ui/touch';
import { dist } from '../geom';
import type { Tool, ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor, moved, previewDraft } from './common';
import type { Draft } from './draft';
import { clicks, objectId, snapEnd } from './objects';

export const lineObject = (id: Id, points: Point[]): LineObject => ({ id, kind: 'line', points: points.map((p) => [p[0], p[1]] as Point) });

const CLOSE_PX = 6;

export class LineTool implements Tool {
  readonly cursor = 'crosshair';
  private start: ToolPointer | null = null;
  private points: Point[] | null = null;
  private oid: Id = '';

  constructor(readonly id: string) {}

  deactivate(ctx: ToolContext): void {
    if (this.points && this.points.length > 1) this.finish(ctx);
    this.cancel(ctx);
  }

  down(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    if (this.points) {
      if (clicks(p) >= 2) {
        this.finish(ctx);
        return;
      }
      this.start = p;
      return;
    }
    this.start = p;
    this.oid = objectId();
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const pts = this.points;
    const s = this.start;
    if (!pts && !s) {
      ctx.setHover(p.hit);
      return;
    }
    if (pts) {
      previewDraft(ctx, this.draft(ctx, [...pts, this.next(pts[pts.length - 1], p)]));
      return;
    }
    if (s && moved(s, p)) previewDraft(ctx, this.draft(ctx, [s.doc, this.next(s.doc, p)]));
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    this.start = null;
    if (!s) return;
    const pts = this.points;
    if (pts) {
      const at = this.next(pts[pts.length - 1], p);
      if (dist(at, pts[0]) * ctx.viewport().zoom <= reach(CLOSE_PX) && pts.length > 2) {
        pts.push([pts[0][0], pts[0][1]]);
        this.finish(ctx);
        return;
      }
      if (dist(at, pts[pts.length - 1]) * ctx.viewport().zoom > CLOSE_PX / 2) pts.push(at);
      previewDraft(ctx, this.draft(ctx, pts));
      return;
    }
    if (moved(s, p)) {
      const d = this.draft(ctx, [s.doc, this.next(s.doc, p)]);
      if (d) commitDraft(ctx, 'Add line', d);
      else ctx.client.preview(null);
      return;
    }
    this.points = [s.doc];
  }

  key(ctx: ToolContext, e: KeyboardEvent): boolean {
    if (!this.points && !this.start) return false;
    if (e.key === 'Escape') {
      this.cancel(ctx);
      return true;
    }
    if (e.key === 'Enter') {
      this.finish(ctx);
      return true;
    }
    if (e.key === 'Backspace' && this.points && this.points.length > 1) {
      this.points.pop();
      previewDraft(ctx, this.draft(ctx, this.points));
      return true;
    }
    return false;
  }

  private next(from: Point, p: ToolPointer): Point {
    return p.shift ? snapEnd(from, p.doc) : p.doc;
  }

  private draft(ctx: ToolContext, pts: Point[]): Draft | null {
    if (pts.length < 2 || pts.every((q) => dist(q, pts[0]) < 0.5)) return null;
    const d = draftFor(ctx);
    d.addObject(lineObject(this.oid, pts));
    return d;
  }

  private finish(ctx: ToolContext): void {
    const pts = this.points;
    this.points = null;
    this.start = null;
    const d = pts ? this.draft(ctx, pts) : null;
    if (d) commitDraft(ctx, 'Add line', d);
    else ctx.client.preview(null);
  }

  private cancel(ctx: ToolContext): void {
    if (this.points || this.start) ctx.client.preview(null);
    this.points = null;
    this.start = null;
  }
}
