import type { Id, Point, TableObject, TableRow } from '../../engine/model';
import type { Rect } from '../geom';
import { cellAt, editTableCell, isEditableTable } from '../table-edit';
import type { ToolContext, ToolPointer } from '../types';
import type { ViewToolContext } from '../view';
import type { Draft } from './draft';
import { BoxTool, boxFrom, itemId } from './objects';

export const CELL_W = 48;
export const CELL_H = 18;
export const CLICK_GRID = 3;
export const MAX_GRID = 50;

const fit = (span: number, cell: number): number => Math.max(1, Math.min(MAX_GRID, Math.round(span / cell)));

export function tableObject(id: Id, x: number, y: number, cols: number, rows: number, w = cols * CELL_W, h = rows * CELL_H): TableObject {
  const cw = w / cols;
  const rh = h / rows;
  const out: TableRow[] = [];
  for (let r = 0; r < rows; r++) out.push({ id: itemId(), h: rh, cells: Array.from({ length: cols }, () => ({ runs: [] })) });
  return { id, kind: 'table', x, y, cols: Array.from({ length: cols }, () => cw), rows: out, borders: 'all' };
}

export const tableFor = (id: Id, r: Rect): TableObject => tableObject(id, r.x, r.y, fit(r.w, CELL_W), fit(r.h, CELL_H), r.w, r.h);

export class TableTool extends BoxTool {
  constructor(id: string) {
    super(id, 'Add table');
  }

  protected click(ctx: ToolContext, p: ToolPointer): boolean {
    const h = p.hit;
    if (h.kind !== 'object') return false;
    const tb = ctx.client.doc.objects[h.object];
    if (tb?.kind !== 'table') return false;
    const ref = isEditableTable(tb) ? cellAt(tb, p.doc) : null;
    const view = (ctx as Partial<ViewToolContext>).view;
    if (ref && view) editTableCell(view, tb.id, ref);
    return true;
  }

  protected clickBox(_ctx: ToolContext, at: Point): Rect {
    return { x: at[0], y: at[1], w: CLICK_GRID * CELL_W, h: CLICK_GRID * CELL_H };
  }

  protected rect(s: ToolPointer, p: ToolPointer): Rect {
    const r = boxFrom(s.doc, p.doc, { centre: p.alt });
    return { ...r, w: Math.max(r.w, CELL_W / 2), h: Math.max(r.h, CELL_H / 2) };
  }

  protected build(_ctx: ToolContext, d: Draft, r: Rect, p: ToolPointer, _dragged: boolean): boolean {
    const t = tableFor(this.oid, r);
    if (p.shift) t.header = true;
    d.addObject(t);
    return true;
  }
}
