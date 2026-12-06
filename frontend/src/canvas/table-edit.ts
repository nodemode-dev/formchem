import { newId, type Id, type Point, type Run, type TableObject, type TableRow } from '../engine/model';
import { objectPath, type Op } from '../engine/ops';
import { t } from '../i18n';
import { measure } from './render/measure';
import type { CanvasView } from './view';

export interface CellRef { row: number; col: number }
export interface CellBox { x: number; y: number; w: number; h: number }

export const DEFAULT_PAD = 3;

interface Editing { view: CanvasView; table: Id; ref: CellRef; next: CellRef | 'grow' | null }

let editing: Editing | null = null;
const hooked = new WeakSet<HTMLElement>();

export const isEditableTable = (o: unknown): o is TableObject =>
  !!o && typeof o === 'object' && (o as TableObject).kind === 'table' && !(o as TableObject).stoich && !(o as TableObject).locked;

export function cellAt(tb: TableObject, p: Point): CellRef | null {
  let y = tb.y;
  for (let r = 0; r < tb.rows.length; r++) {
    const h = tb.rows[r].h;
    if (p[1] >= y && p[1] <= y + h) {
      let x = tb.x;
      for (let c = 0; c < tb.cols.length; c++) {
        if (p[0] >= x && p[0] <= x + tb.cols[c]) return { row: r, col: c };
        x += tb.cols[c];
      }
      return null;
    }
    y += h;
  }
  return null;
}

export function cellBox(tb: TableObject, ref: CellRef): CellBox {
  let x = tb.x, y = tb.y;
  for (let c = 0; c < ref.col; c++) x += tb.cols[c] ?? 0;
  for (let r = 0; r < ref.row; r++) y += tb.rows[r]?.h ?? 0;
  return { x, y, w: tb.cols[ref.col] ?? 0, h: tb.rows[ref.row]?.h ?? 0 };
}

export const cellText = (tb: TableObject, ref: CellRef): string =>
  (tb.rows[ref.row]?.cells[ref.col]?.runs ?? []).map((r) => r.t).join('');

const emptyRow = (tb: TableObject, h: number): TableRow => ({ id: newId('l'), h, cells: tb.cols.map(() => ({ runs: [] })) });

function stepRef(tb: TableObject, ref: CellRef, back: boolean): CellRef | 'grow' | null {
  const cols = tb.cols.length;
  const flat = ref.row * cols + ref.col + (back ? -1 : 1);
  if (flat < 0) return null;
  if (flat >= tb.rows.length * cols) return tb.auto_grow ? 'grow' : null;
  return { row: Math.floor(flat / cols), col: flat % cols };
}

function cellOps(view: CanvasView, tb: TableObject, ref: CellRef, text: string): Op[] {
  const row = tb.rows[ref.row];
  const cell = row?.cells[ref.col];
  if (!row || !cell || cell.object) return [];
  const ops: Op[] = [];
  if (text !== cellText(tb, ref)) {
    const first = cell.runs?.[0];
    const runs: Run[] = text ? [{ ...(first ?? {}), t: text }] : [];
    ops.push({ op: 'set', path: objectPath(tb.id, 'rows', { id: row.id }, 'cells', ref.col, 'runs'), value: runs });
  }
  if (tb.auto_grow && text) {
    const font = view.style().caption_font;
    const pad = tb.padding ?? DEFAULT_PAD;
    const bold = !!tb.header && ref.row === 0;
    const need = Math.ceil(Math.max(...text.split('\n').map((line) => measure.width(line, font.size, font.family, bold || !!font.bold, !!font.italic))) + 2 * pad + 1);
    if (need > (tb.cols[ref.col] ?? 0)) ops.push({ op: 'set', path: objectPath(tb.id, 'cols', ref.col), value: need });
    const lines = text.split('\n').length;
    const tall = Math.ceil(lines * font.size * 1.2 + 2 * pad);
    if (tall > row.h) ops.push({ op: 'set', path: objectPath(tb.id, 'rows', { id: row.id }, 'h'), value: tall });
  }
  return ops;
}

function hook(view: CanvasView): void {
  const node = view.editor.node;
  if (hooked.has(node)) return;
  hooked.add(node);
  node.addEventListener('keydown', (e) => {
    const s = editing;
    if (!s || s.view !== view || e.isComposing) return;
    const tb = view.doc.objects[s.table];
    if (!isEditableTable(tb)) return;
    let next: CellRef | 'grow' | null | undefined;
    if (e.key === 'Tab') next = stepRef(tb, s.ref, e.shiftKey);
    else if (e.key === 'Enter' && !e.shiftKey && tb.auto_grow && s.ref.col === tb.cols.length - 1) next = 'grow';
    if (next === undefined) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    s.next = next ?? null;
    if (e.key === 'Tab' && next === null) return;
    view.editor.commit();
  }, { capture: true });
}

export function editTableCell(view: CanvasView, tableId: Id, ref: CellRef): boolean {
  const client = view.client;
  const tb = view.doc.objects[tableId];
  if (!client || !isEditableTable(tb) || !tb.rows[ref.row] || ref.col < 0 || ref.col >= tb.cols.length) return false;
  if (tb.rows[ref.row].cells[ref.col]?.object) return false;
  hook(view);
  const box = cellBox(tb, ref);
  const pad = tb.padding ?? DEFAULT_PAD;
  const session: Editing = { view, table: tableId, ref, next: null };
  editing = session;
  view.editText([box.x + pad, box.y + pad], cellText(tb, ref), (text) => {
    if (editing === session) editing = null;
    const now = view.doc.objects[tableId];
    if (text === null || !isEditableTable(now) || view.client !== client) return;
    const ops = cellOps(view, now, ref, text);
    let target: CellRef | null = session.next === 'grow' ? null : session.next;
    if (session.next === 'grow') {
      const at = ref.row + 1;
      ops.push({ op: 'ins', path: objectPath(tableId, 'rows'), index: at, value: emptyRow(now, now.rows[ref.row]?.h ?? 18) });
      target = { row: at, col: 0 };
    }
    if (ops.length) client.commit(t('Edit Table Cell'), ops);
    if (target) queueMicrotask(() => { if (!view.editor.isOpen) editTableCell(view, tableId, target!); });
  }, { anchor: 'start', multiline: true, label: t(`Table cell, row ${ref.row + 1}, column ${ref.col + 1}`) });
  return true;
}

export function tableRowOps(tb: TableObject, after: number): Op[] {
  const h = tb.rows[Math.max(0, Math.min(after, tb.rows.length - 1))]?.h ?? 18;
  return [{ op: 'ins', path: objectPath(tb.id, 'rows'), index: Math.max(0, Math.min(tb.rows.length, after + 1)), value: emptyRow(tb, h) }];
}

export function tableColumnOps(tb: TableObject, after: number): Op[] {
  const at = Math.max(0, Math.min(tb.cols.length, after + 1));
  const w = tb.cols[Math.max(0, Math.min(after, tb.cols.length - 1))] ?? 48;
  const ops: Op[] = [{ op: 'ins', path: objectPath(tb.id, 'cols'), index: at, value: w }];
  for (const row of tb.rows) ops.push({ op: 'ins', path: objectPath(tb.id, 'rows', { id: row.id }, 'cells'), index: at, value: { runs: [] } });
  return ops;
}
