import type { FormChemDocument, Id, PlusObject, Point } from '../../engine/model';
import type { Tool, ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor, objectBounds, topLevelObjects } from './common';
import { objectId } from './objects';

export type PlusSymbol = NonNullable<PlusObject['symbol']>;

const SNAP_ROW = 0.75;
const SNAP_GAP = 3;
const SNAP_KINDS = new Set(['fragment', 'group', 'text', 'caption', 'image']);

export function reactionLine(doc: FormChemDocument, page: Id, at: Point, bond: number): number | null {
  let best: number | null = null;
  let bestD = SNAP_ROW * bond;
  for (const id of topLevelObjects(doc, page)) {
    const o = doc.objects[id];
    if (!o || o.hidden || !SNAP_KINDS.has(o.kind)) continue;
    const r = objectBounds(doc, o);
    if (!r) continue;
    const gap = Math.max(r.x - at[0], 0, at[0] - (r.x + r.w));
    if (gap > SNAP_GAP * bond) continue;
    const cy = r.y + r.h / 2;
    const d = Math.abs(cy - at[1]);
    if (d < bestD) { bestD = d; best = cy; }
  }
  return best;
}

export class PlusTool implements Tool {
  readonly cursor = 'crosshair';

  constructor(readonly id: string, readonly symbol: PlusSymbol) {}

  move(ctx: ToolContext, p: ToolPointer): void {
    ctx.setHover(p.hit);
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    const d = draftFor(ctx);
    const y = p.alt ? null : reactionLine(d.doc, d.page, p.doc, ctx.style().bond_length);
    const o: PlusObject = { id: objectId(), kind: 'plus', x: p.doc[0], y: y ?? p.doc[1] };
    if (this.symbol !== 'plus') o.symbol = this.symbol;
    d.addObject(o);
    commitDraft(ctx, 'Add plus sign', d);
  }
}
