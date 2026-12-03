import type { ArrowHead, ArrowObject, ArrowType, Id, Point } from '../../engine/model';
import { dist } from '../geom';
import { snapPoint } from '../grid';
import type { Tool, ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor, moved, previewDraft } from './common';
import type { Draft } from './draft';
import { objectId, snapEnd } from './objects';

export type ArrowKind = 'forward' | 'equilibrium' | 'retro' | 'resonance' | 'nogo' | 'dashed' | 'plain';

export const ARROW_CLICK_BONDS = 4;

export const ARROW_KINDS: Record<ArrowKind, { type: ArrowType; alt: ArrowType }> = {
  forward: { type: 'forward', alt: 'dashed' },
  equilibrium: { type: 'equilibrium', alt: 'equilibrium_unbalanced' },
  retro: { type: 'retro', alt: 'retro' },
  resonance: { type: 'resonance', alt: 'reversible' },
  nogo: { type: 'nogo_cross', alt: 'nogo_slash' },
  dashed: { type: 'dashed', alt: 'forward' },
  plain: { type: 'plain', alt: 'plain' },
};

const HEADS: Partial<Record<ArrowType, { head: ArrowHead; tail: ArrowHead }>> = {
  forward: { head: 'full', tail: 'none' },
  dashed: { head: 'full', tail: 'none' },
  resonance: { head: 'full', tail: 'full' },
  reversible: { head: 'full', tail: 'full' },
  plain: { head: 'none', tail: 'none' },
};

export function arrowObject(id: Id, type: ArrowType, tail: Point, head: Point): ArrowObject {
  const o: ArrowObject = { id, kind: 'arrow', type, x1: tail[0], y1: tail[1], x2: head[0], y2: head[1] };
  const heads = HEADS[type];
  if (heads) {
    o.head = heads.head;
    o.tail = heads.tail;
  }
  if (type === 'dashed') o.dashed = true;
  return o;
}

export class ArrowTool implements Tool {
  readonly cursor = 'crosshair';
  private start: ToolPointer | null = null;
  private oid: Id = '';

  constructor(readonly id: string, readonly kind: ArrowKind) {}

  deactivate(ctx: ToolContext): void {
    this.cancel(ctx);
  }

  down(_ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    this.start = p;
    this.oid = objectId();
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    if (!s) {
      ctx.setHover(p.hit);
      return;
    }
    if (!moved(s, p)) return;
    previewDraft(ctx, this.draft(ctx, s, p, true));
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    this.start = null;
    if (!s) return;
    const d = this.draft(ctx, s, p, moved(s, p));
    if (!d) {
      ctx.client.preview(null);
      return;
    }
    commitDraft(ctx, 'Add arrow', d);
  }

  key(ctx: ToolContext, e: KeyboardEvent): boolean {
    if (e.key === 'Escape' && this.start) {
      this.cancel(ctx);
      return true;
    }
    return false;
  }

  typeFor(p: ToolPointer): ArrowType {
    const k = ARROW_KINDS[this.kind];
    return p.alt ? k.alt : k.type;
  }

  private draft(ctx: ToolContext, s: ToolPointer, p: ToolPointer, dragged: boolean): Draft | null {
    const tail = snapPoint(ctx, s.doc, p.alt);
    let head: Point;
    if (dragged) {
      head = p.shift ? snapEnd(tail, p.doc) : snapPoint(ctx, p.doc, p.alt);
      if (dist(tail, head) < 1) return null;
    } else head = [tail[0] + ctx.style().bond_length * ARROW_CLICK_BONDS, tail[1]];
    const d = draftFor(ctx);
    d.addObject(arrowObject(this.oid, this.typeFor(p), tail, head));
    return d;
  }

  private cancel(ctx: ToolContext): void {
    if (this.start) ctx.client.preview(null);
    this.start = null;
  }
}
