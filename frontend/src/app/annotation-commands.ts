import { isEmpty } from '../canvas/selection';
import { editTableCell, isEditableTable, tableColumnOps, tableRowOps } from '../canvas/table-edit';
import { Draft } from '../canvas/tools/draft';
import { addLane, removeLane, rfTable, setLaneLabel } from '../canvas/tools/tlc';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import type { Dash, TableObject, TlcObject } from '../engine/model';
import { objectPath, type Op } from '../engine/ops';
import { t } from '../i18n';
import { askObjectStyle, type ObjectStyleAnswer, type StyledObject } from '../ui/object-style-dialog';
import { toast } from '../ui/toast';

export interface AnnotationCommandDeps {
  view: CanvasView;
  homeOpen(): boolean;
}

const NEED_TABLE = 'Select a table first';
const NEED_TLC = 'Select a TLC plate first';

let deps: AnnotationCommandDeps | null = null;

function selectedOf<K extends 'table' | 'tlc'>(kind: K): (K extends 'table' ? TableObject : TlcObject) | null {
  const v = deps?.view;
  if (!v?.client || deps!.homeOpen()) return null;
  const s = v.selection();
  if (isEmpty(s)) return null;
  for (const id of s.objects) {
    const o = v.doc.objects[id];
    if (o?.kind === kind && !o.locked) return o as K extends 'table' ? TableObject : TlcObject;
  }
  return null;
}

const int = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : fallback);

function commitDraft(label: string, d: Draft): string | undefined {
  const c = deps?.view.client;
  if (!c || d.empty) return undefined;
  return c.commit(label, d.ops) ? label : undefined;
}

function tlcDraft(): Draft {
  const v = deps!.view;
  return new Draft(v.doc, v.page()?.id ?? v.doc.pages[0].id);
}

function tableCommit(label: string, tb: TableObject, ops: ReturnType<typeof tableRowOps>): string | undefined {
  const c = deps?.view.client;
  if (!c || !ops.length) return undefined;
  return c.commit(label, ops) ? `${label} (${tb.id})` : undefined;
}

function styledSelection(): StyledObject[] {
  const v = deps?.view;
  if (!v?.client || deps!.homeOpen()) return [];
  const out: StyledObject[] = [];
  for (const id of v.selection().objects) {
    const o = v.doc.objects[id];
    if ((o?.kind === 'shape' || o?.kind === 'line' || o?.kind === 'orbital') && !o.locked) out.push(o);
  }
  return out;
}

function styleOps(objs: StyledObject[], a: ObjectStyleAnswer): Op[] {
  const ops: Op[] = [];
  const put = (id: string, key: string, value: unknown, now: unknown): void => {
    if (JSON.stringify(value ?? null) !== JSON.stringify(now ?? null)) ops.push({ op: 'set', path: objectPath(id, key), value });
  };
  for (const o of objs) {
    if (o.kind === 'shape' || o.kind === 'line') if (a.stroke !== undefined) put(o.id, 'stroke', a.stroke, o.stroke);
    if (o.kind === 'shape') {
      if (a.fill !== undefined) put(o.id, 'fill', a.fill, o.fill);
      if (a.opacity !== undefined) put(o.id, 'opacity', a.opacity >= 1 ? undefined : a.opacity, o.opacity);
      if (a.shadow !== undefined) put(o.id, 'shadow', a.shadow ?? undefined, o.shadow);
    }
    if (o.kind === 'orbital') {
      if (a.orbitalFill !== undefined) put(o.id, 'fill', a.orbitalFill, o.fill ?? 'filled');
      if (a.phase !== undefined) put(o.id, 'phase', a.phase || undefined, o.phase);
    }
  }
  return ops;
}

const num01 = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function styleFromParams(p: Record<string, unknown>): ObjectStyleAnswer {
  const out: ObjectStyleAnswer = {};
  if (p.stroke === false) out.stroke = null;
  else if (typeof p.stroke_color === 'string' || num01(p.stroke_width) !== undefined || typeof p.dash === 'string') {
    out.stroke = { color: typeof p.stroke_color === 'string' ? p.stroke_color : '#000000', width: Math.max(0.1, Math.min(20, num01(p.stroke_width) ?? 0.6)), dash: (['solid', 'dash', 'dot', 'dash_dot'].includes(String(p.dash)) ? p.dash : 'solid') as Dash };
  }
  if (p.fill === 'none') out.fill = null;
  else if (typeof p.fill === 'string' && typeof p.fill_to === 'string') out.fill = { type: 'linear', angle: num01(p.angle) ?? 90, stops: [{ pos: 0, color: p.fill }, { pos: 1, color: p.fill_to }] };
  else if (typeof p.fill === 'string') out.fill = { type: 'solid', color: p.fill };
  const op = num01(p.opacity);
  if (op !== undefined) out.opacity = Math.max(0, Math.min(1, op / 100));
  if (typeof p.shadow === 'boolean') out.shadow = p.shadow ? { dx: 2, dy: 2, color: '#00000040' } : null;
  if (p.orbital_fill === 'filled' || p.orbital_fill === 'hollow' || p.orbital_fill === 'shaded') out.orbitalFill = p.orbital_fill;
  if (typeof p.phase === 'boolean') out.phase = p.phase;
  return out;
}

async function objectStyle(p?: Record<string, unknown>): Promise<string | undefined> {
  const objs = styledSelection();
  const c = deps?.view.client;
  if (!objs.length || !c) return undefined;
  const answer = p && Object.keys(p).length ? styleFromParams(p) : await askObjectStyle(objs);
  if (!answer) return undefined;
  const ops = styleOps(objs, answer);
  if (!ops.length) return t('The selection already has that style.');
  return c.commit(t('Object Style'), ops) ? t(`Styled ${objs.length} objects`) : undefined;
}

function annotationDefs(): CommandDef[] {
  const table = (): TableObject | null => selectedOf('table');
  const tlc = (): TlcObject | null => selectedOf('tlc');
  const editable = (): boolean => isEditableTable(table());
  return [
    {
      id: 'object-style', label: () => t('Object Style...'), group: 'Object', icon: 'palette', mutates: true, when: 'Select a shape, line or orbital first',
      description: 'Outline (width 0.1 to 20 pt, solid, dashed, dotted or dash-dot, colour), fill (none, a colour or a two-colour linear gradient), opacity and drop shadow of the selected shapes and lines, and fill and phase of the selected orbitals. With parameters it applies them without the dialog.',
      params: {
        stroke: { type: 'boolean', description: 'false removes the outline' }, stroke_color: { type: 'string', format: 'color' }, stroke_width: { type: 'number', min: 0.1, max: 20 },
        dash: { type: 'string', enum: ['solid', 'dash', 'dot', 'dash_dot'] }, fill: { type: 'string', description: 'A colour, or none' }, fill_to: { type: 'string', format: 'color', description: 'Second colour: a linear gradient' },
        angle: { type: 'number', min: 0, max: 360 }, opacity: { type: 'number', min: 0, max: 100, description: 'Percent' }, shadow: { type: 'boolean' },
        orbital_fill: { type: 'string', enum: ['filled', 'hollow', 'shaded'] }, phase: { type: 'boolean' },
      },
      enabled: () => styledSelection().length > 0, run: (p) => objectStyle(p),
    },
    {
      id: 'edit-table-cell', label: () => t('Edit Table Cell'), group: 'Table', icon: 'table', when: NEED_TABLE,
      description: 'Types into a cell of the selected table on the canvas. Tab and Shift+Tab move between cells; with Auto-Grow on, Tab past the last cell or Enter in the last column adds a row. With text it sets the cell without opening the editor.',
      params: { row: { type: 'integer', min: 1, description: 'Row, 1 based (default 1)' }, column: { type: 'integer', min: 1, description: 'Column, 1 based (default 1)' }, text: { type: 'string', description: 'Text for the cell' } },
      enabled: editable,
      run: (p) => {
        const tb = table();
        if (!tb || !isEditableTable(tb)) return undefined;
        const ref = { row: int(p?.row, 1) - 1, col: int(p?.column, 1) - 1 };
        const row = tb.rows[ref.row];
        if (!row || ref.col < 0 || ref.col >= tb.cols.length) { toast(t('The table has no such cell.')); return undefined; }
        if (typeof p?.text === 'string') {
          return tableCommit(t('Edit Table Cell'), tb, [{ op: 'set', path: objectPath(tb.id, 'rows', { id: row.id }, 'cells', ref.col, 'runs'), value: p.text ? [{ t: p.text }] : [] }]);
        }
        return editTableCell(deps!.view, tb.id, ref) ? 'editing' : undefined;
      },
    },
    {
      id: 'table-add-row', label: () => t('Add Table Row'), group: 'Table', icon: 'plus', mutates: true, when: NEED_TABLE,
      description: 'Adds an empty row to the selected table, after the given row (default the last).',
      params: { after: { type: 'integer', min: 0, description: 'Row to add after, 1 based; 0 adds at the top' } },
      enabled: editable, run: (p) => { const tb = table(); return tb ? tableCommit(t('Add Table Row'), tb, tableRowOps(tb, int(p?.after, tb.rows.length) - 1)) : undefined; },
    },
    {
      id: 'table-add-column', label: () => t('Add Table Column'), group: 'Table', icon: 'plus', mutates: true, when: NEED_TABLE,
      description: 'Adds an empty column to the selected table, after the given column (default the last).',
      params: { after: { type: 'integer', min: 0, description: 'Column to add after, 1 based; 0 adds at the left' } },
      enabled: editable, run: (p) => { const tb = table(); return tb ? tableCommit(t('Add Table Column'), tb, tableColumnOps(tb, int(p?.after, tb.cols.length) - 1)) : undefined; },
    },
    {
      id: 'table-auto-grow', label: () => t('Auto-Grow Table'), group: 'Table', icon: 'table', mutates: true, when: NEED_TABLE,
      description: 'With Auto-Grow on, typing widens a column or heightens a row to fit, and Tab past the last cell or Enter in the last column adds a row.',
      params: { on: { type: 'boolean' } },
      enabled: editable, checked: () => !!table()?.auto_grow,
      run: (p) => {
        const tb = table();
        if (!tb) return undefined;
        const on = typeof p?.on === 'boolean' ? p.on : !tb.auto_grow;
        return tableCommit(on ? t('Auto-Grow Table On') : t('Auto-Grow Table Off'), tb, [{ op: 'set', path: objectPath(tb.id, 'auto_grow'), value: on ? true : undefined }]);
      },
    },
    {
      id: 'tlc-add-lane', label: () => t('Add TLC Lane'), group: 'TLC', icon: 'tlcPlate', mutates: true, when: NEED_TLC,
      description: 'Adds an empty lane to the selected TLC plate, after the given lane (default the last). The plate keeps its size.',
      params: { after: { type: 'integer', min: 0, description: 'Lane to add after, 1 based' } },
      enabled: () => !!tlc(), run: (p) => { const o = tlc(); if (!o) return undefined; const d = tlcDraft(); addLane(d, o.id, int(p?.after, o.lanes.length) - 1); return commitDraft(t('Add TLC Lane'), d); },
    },
    {
      id: 'tlc-duplicate-lane', label: () => t('Duplicate TLC Lane'), group: 'TLC', icon: 'duplicate', mutates: true, when: NEED_TLC,
      description: 'Copies a lane of the selected TLC plate with its spots and label, right after it (default the last lane).',
      params: { lane: { type: 'integer', min: 1, description: 'Lane to copy, 1 based' } },
      enabled: () => !!tlc(), run: (p) => { const o = tlc(); if (!o) return undefined; const d = tlcDraft(); addLane(d, o.id, int(p?.lane, o.lanes.length) - 1, true); return commitDraft(t('Duplicate TLC Lane'), d); },
    },
    {
      id: 'tlc-delete-lane', label: () => t('Delete TLC Lane'), group: 'TLC', icon: 'delete', mutates: true, when: NEED_TLC,
      description: 'Deletes a lane of the selected TLC plate with its spots (default the last lane). A plate keeps at least one lane.',
      params: { lane: { type: 'integer', min: 1, description: 'Lane to delete, 1 based' } },
      enabled: () => (tlc()?.lanes.length ?? 0) > 1, run: (p) => { const o = tlc(); if (!o) return undefined; const d = tlcDraft(); removeLane(d, o.id, int(p?.lane, o.lanes.length) - 1); return commitDraft(t('Delete TLC Lane'), d); },
    },
    {
      id: 'tlc-lane-label', label: () => t('Label TLC Lane'), group: 'TLC', icon: 'textBox', mutates: true, when: NEED_TLC,
      description: 'Sets the label under a lane of the selected TLC plate (empty text removes it). With the TLC tool, click under a lane to type its label.',
      params: { lane: { type: 'integer', required: true, min: 1 }, text: { type: 'string', required: true } },
      enabled: () => !!tlc(), run: (p) => { const o = tlc(); if (!o) return undefined; const d = tlcDraft(); setLaneLabel(d, o.id, int(p?.lane, 1) - 1, String(p?.text ?? '').trim()); return commitDraft(t('Label TLC Lane'), d); },
    },
    {
      id: 'tlc-show-rf', label: () => t('Show Rf Values'), group: 'TLC', icon: 'tlcPlate', mutates: true, when: NEED_TLC,
      description: 'Shows each spot\'s Rf to two decimals beside it on the selected TLC plate.',
      params: { on: { type: 'boolean' } },
      enabled: () => !!tlc(), checked: () => !!tlc()?.show_rf,
      run: (p) => {
        const o = tlc();
        const c = deps?.view.client;
        if (!o || !c) return undefined;
        const on = typeof p?.on === 'boolean' ? p.on : !o.show_rf;
        c.commit(on ? t('Show Rf Values') : t('Hide Rf Values'), [{ op: 'set', path: objectPath(o.id, 'show_rf'), value: on ? true : undefined }]);
        return { on, rf: rfTable(o) };
      },
    },
    {
      id: 'tlc-rf-values', label: () => t('TLC Rf Values'), group: 'TLC', icon: 'tlcPlate', when: NEED_TLC,
      description: 'Answers with the Rf of every spot of the selected TLC plate by lane, the same table the plate keeps in its data as rf.',
      enabled: () => !!tlc(), run: () => { const o = tlc(); return o ? { plate: o.id, lanes: rfTable(o) } : undefined; },
    },
  ];
}

export function registerAnnotationCommands(d: AnnotationCommandDeps): () => void {
  deps = d;
  const off = commands.register(...annotationDefs());
  return () => { off(); deps = null; };
}
