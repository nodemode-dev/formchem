import { fragmentBounds, isFragment, newId, resolveStyle, type FormChemDocument, type Id, type Stoich, type StoichComponent, type TableObject, type TableRow } from '../engine/model';
import type { Op, Path } from '../engine/ops';
import { findStep, fixed, sig, type StepRef, type StoichResult, type StoichRole } from './stoich';

export type ComponentField = 'equiv' | 'mass_mg' | 'volume_ml' | 'density_g_ml' | 'conc_m' | 'purity_pct' | 'mw' | 'label';
export type StepField = 'scale_mmol' | 'limiting' | 'product' | 'isolated_mg';

const AMOUNTS: readonly ComponentField[] = ['equiv', 'mass_mg', 'volume_ml'];

export const stepPath = (ref: StepRef): Path => ['pages', { id: ref.page }, 'reactions', { id: ref.reaction }, 'steps', { id: ref.step }];
const stoichPath = (ref: StepRef): Path => [...stepPath(ref), 'stoich'];

const blank = (v: unknown): boolean => v === null || v === undefined || v === '';

function clean(comp: StoichComponent): StoichComponent {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(comp)) if (!blank(v)) out[k] = v;
  return out as StoichComponent;
}

export function componentEdit(doc: FormChemDocument, ref: StepRef, comp: Id, field: ComponentField, value: number | string | null): Op[] {
  const step = findStep(doc, ref);
  if (!step) return [];
  const data: Stoich | undefined = step.stoich;
  const current: StoichComponent = data?.components?.[comp] ?? {};
  if ((current as Record<string, unknown>)[field] === (blank(value) ? undefined : value)) return [];
  const next: Record<string, unknown> = { ...current, [field]: blank(value) ? undefined : value };
  if (!blank(value) && AMOUNTS.includes(field)) for (const other of AMOUNTS) if (other !== field) next[other] = undefined;
  const cleaned = clean(next as StoichComponent);
  const empty = Object.keys(cleaned).length === 0;
  if (!data) return empty ? [] : [{ op: 'set', path: stoichPath(ref), value: { components: { [comp]: cleaned } } }];
  if (!data.components) return empty ? [] : [{ op: 'set', path: [...stoichPath(ref), 'components'], value: { [comp]: cleaned } }];
  const base: Path = [...stoichPath(ref), 'components', comp];
  if (!data.components[comp] || empty) return [empty ? { op: 'set', path: base } : { op: 'set', path: base, value: cleaned }];
  const ops: Op[] = [];
  for (const key of new Set([...Object.keys(current), ...Object.keys(cleaned)])) {
    const before = (current as Record<string, unknown>)[key];
    const after = (cleaned as Record<string, unknown>)[key];
    if (before === after) continue;
    ops.push(after === undefined ? { op: 'set', path: [...base, key] } : { op: 'set', path: [...base, key], value: after });
  }
  return ops;
}

export function stepEdit(doc: FormChemDocument, ref: StepRef, field: StepField, value: number | string | null, opts: { limiting?: Id | null } = {}): Op[] {
  const step = findStep(doc, ref);
  if (!step) return [];
  const data = step.stoich;
  const now = (data as Record<string, unknown> | undefined)?.[field];
  if (now === (blank(value) ? undefined : value)) return [];
  if (!data) return blank(value) ? [] : [{ op: 'set', path: stoichPath(ref), value: { components: {}, [field]: value } }];
  const ops: Op[] = [blank(value) ? { op: 'set', path: [...stoichPath(ref), field] } : { op: 'set', path: [...stoichPath(ref), field], value }];
  const lim = opts.limiting;
  if (field === 'scale_mmol' && !blank(value) && lim && data.components?.[lim]) {
    const comp = data.components[lim];
    for (const key of ['mass_mg', 'volume_ml', 'equiv'] as const) if (comp[key] !== undefined) ops.push({ op: 'set', path: [...stoichPath(ref), 'components', lim, key] });
  }
  return ops;
}

export interface TableText {
  header: string[];
  roles: Record<StoichRole, string>;
  theoretical: string;
  isolated: string;
}

const TABLE_COLS = [96, 52, 48, 40, 46, 52, 50];
const ROW_H = 18;

function stepBox(doc: FormChemDocument, ids: Id[]): { x: number; y: number; bottom: number } | null {
  let x = Infinity, y = Infinity, bottom = -Infinity;
  const take = (x0: number, y0: number, y1: number): void => { x = Math.min(x, x0); y = Math.min(y, y0); bottom = Math.max(bottom, y1); };
  for (const id of ids) {
    const o = doc.objects[id] as unknown as Record<string, unknown> | undefined;
    if (!o) continue;
    if (isFragment(o)) {
      const b = fragmentBounds(o);
      if (b) take(b.x, b.y, b.y + b.h);
    } else if (typeof o.x1 === 'number' && typeof o.y1 === 'number' && typeof o.x2 === 'number' && typeof o.y2 === 'number') {
      take(Math.min(o.x1, o.x2), Math.min(o.y1, o.y2), Math.max(o.y1, o.y2));
    } else if (typeof o.x === 'number' && typeof o.y === 'number') {
      take(o.x, o.y, o.y + (typeof o.h === 'number' ? o.h : 12));
    }
  }
  return Number.isFinite(x) && Number.isFinite(bottom) ? { x, y, bottom } : null;
}

const cell = (text: string): { runs: { t: string }[] } => ({ runs: text ? [{ t: text }] : [] });

const sameRuns = (a: TableRow, b: TableRow): boolean => JSON.stringify(a.cells.map((c) => c.runs ?? [])) === JSON.stringify(b.cells.map((c) => c.runs ?? []));

function refreshed(table: TableObject, fresh: TableRow[]): Op[] {
  const rows = fresh.map((row, n) => {
    const old = table.rows[n];
    if (!old || old.cells.length !== row.cells.length) return row;
    return sameRuns(old, row) ? old : { ...old, cells: row.cells.map((c, i) => ({ ...old.cells[i], ...c })) };
  });
  return rows.length === table.rows.length && rows.every((r, n) => r === table.rows[n]) ? [] : [{ op: 'set', path: ['objects', table.id, 'rows'], value: rows }];
}

export const windowTable = (table: TableObject): boolean => table.cols.length === TABLE_COLS.length;

export function stoichTableOps(doc: FormChemDocument, ref: StepRef, result: StoichResult, text: TableText, bound?: TableObject): { ops: Op[]; id: Id } | null {
  const step = findStep(doc, ref);
  const page = doc.pages.find((p) => p.id === ref.page);
  if (!step || !page) return null;
  const rows: TableRow[] = [{ id: newId('l'), h: ROW_H, cells: text.header.map(cell) }];
  for (const r of result.rows) {
    rows.push({ id: newId('l'), h: ROW_H, cells: [r.name, text.roles[r.role], fixed(r.mw, 2), sig(r.equiv, 3), sig(r.mmol, 3), sig(r.massMg, 3), sig(r.volumeMl, 3)].map(cell) });
  }
  if (result.product && result.theoMg !== null) rows.push({ id: newId('l'), h: ROW_H, cells: [text.theoretical, '', '', '', sig(result.theoMmol, 3), sig(result.theoMg, 3), ''].map(cell) });
  if (result.isolatedMg !== null) rows.push({ id: newId('l'), h: ROW_H, cells: [text.isolated, '', '', '', '', sig(result.isolatedMg, 3), result.yieldPct !== null ? `${fixed(result.yieldPct, 1)} %` : ''].map(cell) });
  if (bound) return { id: bound.id, ops: refreshed(bound, rows) };
  const box = stepBox(doc, [step.arrow, ...step.reactants, ...step.agents, ...step.products, ...(step.conditions ?? [])]);
  const gap = 2 * resolveStyle(doc).bond_length;
  const margin = page.margins ?? 36;
  const id = newId('o');
  const table: TableObject = {
    id, kind: 'table', name: 'Stoichiometry',
    x: box ? +box.x.toFixed(3) : margin, y: box ? +(box.bottom + gap).toFixed(3) : margin,
    cols: [...TABLE_COLS], rows, padding: 3, header: true, borders: 'all',
    stoich: { reaction: ref.reaction, step: ref.step },
  };
  return { id, ops: [{ op: 'set', path: ['objects', id], value: table }, { op: 'ins', path: ['pages', { id: page.id }, 'order'], value: id }] };
}
