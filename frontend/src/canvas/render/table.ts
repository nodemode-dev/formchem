import { computeStoich, findStep, sig, type StoichResult } from '../../chem/stoich';
import type { Align, FormChemDocument, Id, Run, TableObject } from '../../engine/model';
import { fmt, type Box } from './geom';
import { measure } from './measure';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import type { NodeSpec } from './svg';
import { textView } from './text';

interface GridCell { runs: Run[]; align?: Align; formula?: boolean }
interface GridRow { h: number; cells: (GridCell | null)[] }
interface Grid { x: number; y: number; cols: number[]; rows: GridRow[]; header: boolean; borders: 'all' | 'outer' | 'none'; pad: number }

export const STOICH_COLUMNS = ['Compound', 'Role', 'MW', 'Equiv', 'mmol', 'Mass (mg)', 'Volume (mL)'];

function gridSpecs(g: Grid, ctx: ObjectCtx): ObjectView {
  const specs: NodeSpec[] = [];
  const W = g.cols.reduce((n, c) => n + c, 0);
  const H = g.rows.reduce((n, r) => n + r.h, 0);
  const lw = ctx.style.line_width, c = ctx.colour;
  const line = (x1: number, y1: number, x2: number, y2: number, w = lw): NodeSpec => ({
    tag: 'line', a: { x1: fmt(x1), y1: fmt(y1), x2: fmt(x2), y2: fmt(y2), stroke: c, 'stroke-width': fmt(w), 'stroke-linecap': 'square', class: 'fc-ln' },
  });
  let y = g.y;
  g.rows.forEach((row, ri) => {
    let x = g.x;
    row.cells.forEach((cell, ci) => {
      const w = g.cols[ci] ?? 0;
      if (cell && cell.runs.some((r) => r.t)) {
        const runs = g.header && ri === 0 ? cell.runs.map((r) => (r.b === undefined ? { ...r, b: true } : r)) : cell.runs;
        const tv = textView({ x: x + g.pad, y: y + g.pad, w: Math.max(1, w - 2 * g.pad), runs, align: cell.align, formula: cell.formula }, ctx.style, c);
        specs.push(...tv.specs);
      }
      x += w;
    });
    y += row.h;
  });
  if (g.borders !== 'none') specs.push({ tag: 'rect', a: { x: fmt(g.x), y: fmt(g.y), width: fmt(W), height: fmt(H), fill: 'none', stroke: c, 'stroke-width': fmt(lw), class: 'fc-ln' } });
  if (g.borders === 'all') {
    let x = g.x;
    for (let i = 0; i < g.cols.length - 1; i++) specs.push(line((x += g.cols[i]), g.y, x, g.y + H));
    let yy = g.y;
    for (let i = 0; i < g.rows.length - 1; i++) specs.push(line(g.x, (yy += g.rows[i].h), g.x + W, yy));
  }
  if (g.header && g.rows.length > 1 && g.borders !== 'all') specs.push(line(g.x, g.y + g.rows[0].h, g.x + W, g.y + g.rows[0].h, lw * 1.5));
  const box: Box = { x: g.x - lw / 2, y: g.y - lw / 2, w: W + lw, h: H + lw };
  return { specs, box };
}

const cell = (t: string, opts: { i?: boolean; align?: Align; formula?: boolean } = {}): GridCell =>
  ({ runs: [opts.i ? { t, i: true } : { t }], align: opts.align, formula: opts.formula });

function numCell(v: number | null, given: boolean): GridCell {
  return cell(sig(v), { i: !given && v !== null, align: 'r' });
}

function stoichRows(grid: StoichResult): GridCell[][] {
  const out: GridCell[][] = [STOICH_COLUMNS.map((t, i) => cell(t, { align: i >= 2 ? 'r' : 'l' }))];
  for (const r of grid.rows) {
    const role = r.role === 'reactant' ? (r.limiting ? 'limiting' : 'reactant') : r.role === 'agent' ? 'reagent' : 'product';
    out.push([
      cell(r.name, { formula: r.name === r.formula }),
      cell(role),
      cell(r.mw !== null ? r.mw.toFixed(2) : '', { align: 'r' }),
      r.role === 'product' ? cell('') : numCell(r.equiv, r.typed.equiv !== undefined),
      numCell(r.mmol, false),
      numCell(r.massMg, r.typed.mass_mg !== undefined),
      numCell(r.volumeMl, r.typed.volume_ml !== undefined),
    ]);
  }
  if (grid.theoMg !== null || grid.theoMmol !== null) {
    out.push([cell('Theoretical yield'), cell(''), cell(''), cell(''), cell(sig(grid.theoMmol), { i: true, align: 'r' }), cell(sig(grid.theoMg), { i: true, align: 'r' }), cell('')]);
  }
  if (grid.yieldPct !== null) {
    out.push([cell('Yield'), cell(''), cell(''), cell(''), cell(''), cell(sig(grid.isolatedMg), { align: 'r' }), cell(`${grid.yieldPct.toFixed(1)} %`, { i: true, align: 'r' })]);
  }
  return out;
}

function stoichGrid(obj: TableObject, ctx: ObjectCtx): Grid | null {
  if (!obj.stoich) return null;
  const page = ctx.doc.pages.find((p) => p.reactions?.some((r) => r.id === obj.stoich!.reaction));
  const step = page ? findStep(ctx.doc, { page: page.id, ...obj.stoich }) : null;
  if (!step) return null;
  const cells = stoichRows(computeStoich(ctx.doc, step, ctx.derived));
  const pad = obj.padding ?? 3;
  const font = ctx.style.caption_font;
  const rowH = font.size * 1.2 + 2 * pad;
  let cols = obj.cols;
  if (cols.length !== STOICH_COLUMNS.length) {
    cols = STOICH_COLUMNS.map((_, ci) => {
      let w = 0;
      cells.forEach((row, ri) => {
        const t = row[ci]?.runs.map((r) => r.t).join('') ?? '';
        w = Math.max(w, measure.width(t, font.size, font.family, ri === 0 || !!font.bold, !!row[ci]?.runs[0]?.i));
      });
      return Math.max(20, w + 2 * pad + 2);
    });
  }
  return { x: obj.x, y: obj.y, cols, rows: cells.map((r) => ({ h: rowH, cells: r })), header: true, borders: obj.borders ?? 'all', pad };
}

function tableView(obj: TableObject, ctx: ObjectCtx): ObjectView {
  const g = stoichGrid(obj, ctx) ?? {
    x: obj.x, y: obj.y, cols: obj.cols,
    rows: obj.rows.map((r) => ({ h: r.h, cells: r.cells.map((c) => (c.runs ? { runs: c.runs } : null)) })),
    header: !!obj.header, borders: obj.borders ?? 'all', pad: obj.padding ?? 3,
  };
  return gridSpecs(g, ctx);
}

function tableDeps(obj: TableObject, doc: FormChemDocument): unknown[] {
  if (!obj.stoich) return [];
  const page = doc.pages.find((p) => p.reactions?.some((r) => r.id === obj.stoich!.reaction));
  const step = page ? findStep(doc, { page: page.id, ...obj.stoich }) : null;
  if (!step) return [null];
  const ids: Id[] = [...step.reactants, ...step.agents, ...step.products];
  return [step, ...ids.map((id) => doc.objects[id])];
}

export const tableKind: ObjectKindDef<'table'> = { view: tableView, deps: tableDeps, derived: true };
