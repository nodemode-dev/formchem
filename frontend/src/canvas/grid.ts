import { resolveStyle, type FormChemDocument, type GridSpec, type GridStrength, type GridType, type Point, type Units } from '../engine/model';
import { local, setLocal } from '../ui/prefs/store';
import type { ToolContext } from './types';

export type GridLattice = 'square' | 'tri' | 'hex';
export type GridMarks = 'lines' | 'dots' | 'crosses';
export type FullGridSpec = Required<GridSpec>;

export interface Grid {
  type: GridType;
  lattice: GridLattice;
  marks: GridMarks;
  spacing: number;
  bond: boolean;
  major: number;
  strength: GridStrength;
}

export const GRID_TYPES: readonly GridType[] = ['lines', 'dots', 'crosses', 'isometric', 'isometric-dots', 'hex', 'hex-dots'];
export const GRID_STRENGTHS: readonly GridStrength[] = ['faint', 'normal', 'strong'];
export const GRID_UNITS: readonly Units[] = ['pt', 'mm', 'cm', 'in'];
export const PT_PER: Readonly<Record<Units, number>> = { pt: 1, mm: 72 / 25.4, cm: 72 / 2.54, in: 72 };

export const SPACING_MIN = 1;
export const SPACING_MAX = 288;
export const MAJOR_MAX = 50;
export const SQUARE_SPACING = 7.2;

export const SHOW_GRID_KEY = 'formchem.showGrid';
export const SNAP_KEY = 'formchem.snapToGrid';
export const GRID_DEFAULT_KEY = 'formchem.gridDefault';
export const SNAP_ATOMS_KEY = 'formchem.snapAtomsToGrid';

const SQ3 = Math.sqrt(3);
const SETTLE = 0.02;
const DIR_TOL = 1;

export const latticeOf = (t: GridType): GridLattice => (t.startsWith('isometric') ? 'tri' : t.startsWith('hex') ? 'hex' : 'square');
export const marksOf = (t: GridType): GridMarks => (t === 'dots' || t.endsWith('-dots') ? 'dots' : t === 'crosses' ? 'crosses' : 'lines');
export const bondFamily = (t: GridType): boolean => latticeOf(t) !== 'square';
export const defaultSpacing = (t: GridType): number | 'bond' => (bondFamily(t) ? 'bond' : SQUARE_SPACING);

export const DEFAULT_GRID: Readonly<FullGridSpec> = Object.freeze({ type: 'lines', spacing: SQUARE_SPACING, major: 5, strength: 'normal' });

export const isGridType = (v: unknown): v is GridType => typeof v === 'string' && (GRID_TYPES as readonly string[]).includes(v);
export const isGridStrength = (v: unknown): v is GridStrength => typeof v === 'string' && (GRID_STRENGTHS as readonly string[]).includes(v);

export const clampSpacing = (pt: number): number => Math.min(SPACING_MAX, Math.max(SPACING_MIN, Math.round(pt * 10000) / 10000));

export function cleanSpec(raw: unknown): FullGridSpec {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const type = isGridType(r.type) ? r.type : DEFAULT_GRID.type;
  const sp = r.spacing;
  const spacing = sp === 'bond' ? 'bond' : typeof sp === 'number' && Number.isFinite(sp) && sp > 0 ? clampSpacing(sp) : defaultSpacing(type);
  const mj = r.major;
  const major = typeof mj === 'number' && Number.isFinite(mj) ? Math.min(MAJOR_MAX, Math.max(0, Math.round(mj))) : DEFAULT_GRID.major;
  const strength = isGridStrength(r.strength) ? r.strength : DEFAULT_GRID.strength;
  return { type, spacing, major, strength };
}

export const sameSpec = (a: GridSpec | undefined, b: GridSpec | undefined): boolean =>
  !!a && !!b && a.type === b.type && a.spacing === b.spacing && a.major === b.major && a.strength === b.strength;

export function withType(spec: FullGridSpec, type: GridType): FullGridSpec {
  const family = bondFamily(type) === bondFamily(spec.type);
  return { ...spec, type, spacing: family ? spec.spacing : defaultSpacing(type) };
}

const listeners = new Set<() => void>();
let preview: FullGridSpec | null = null;
let wired = false;

function emit(): void {
  for (const fn of [...listeners]) fn();
}

function wire(): void {
  if (wired) return;
  wired = true;
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === SNAP_KEY || e.key === SNAP_ATOMS_KEY || e.key === GRID_DEFAULT_KEY || e.key === SHOW_GRID_KEY) emit();
  });
}

export function onGridChange(fn: () => void): () => void {
  wire();
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export const gridShown = (): boolean => local(SHOW_GRID_KEY) === '1';

export function setGridShown(on: boolean): boolean {
  setLocal(SHOW_GRID_KEY, on ? '1' : '0');
  emit();
  return on;
}

export const snapOn = (): boolean => local(SNAP_KEY) === '1';

export function setSnap(on: boolean): boolean {
  setLocal(SNAP_KEY, on ? '1' : '0');
  emit();
  return on;
}

export const snapAtomsOn = (): boolean => local(SNAP_ATOMS_KEY) === '1';

export function setSnapAtoms(on: boolean): boolean {
  setLocal(SNAP_ATOMS_KEY, on ? '1' : '0');
  emit();
  return on;
}

export function windowGrid(): FullGridSpec {
  const raw = local(GRID_DEFAULT_KEY);
  if (!raw) return { ...DEFAULT_GRID };
  try { return cleanSpec(JSON.parse(raw)); } catch { return { ...DEFAULT_GRID }; }
}

export function setWindowGrid(spec: GridSpec): FullGridSpec {
  const clean = cleanSpec(spec);
  setLocal(GRID_DEFAULT_KEY, JSON.stringify(clean));
  emit();
  return clean;
}

export function setGridPreview(spec: GridSpec | null): void {
  const next = spec ? cleanSpec(spec) : null;
  if (next === preview || (next && preview && sameSpec(next, preview))) return;
  preview = next;
  emit();
}

export const docHasGrid = (doc: FormChemDocument): boolean => !!doc.style?.grid && typeof doc.style.grid === 'object';

export function docSpec(doc: FormChemDocument, withPreview = true): FullGridSpec {
  if (withPreview && preview) return { ...preview };
  return docHasGrid(doc) ? cleanSpec(doc.style.grid) : windowGrid();
}

export function resolveSpec(spec: FullGridSpec, bondLength: number): Grid {
  const bond = spec.spacing === 'bond';
  const raw = bond ? bondLength : (spec.spacing as number);
  return {
    type: spec.type,
    lattice: latticeOf(spec.type),
    marks: marksOf(spec.type),
    spacing: clampSpacing(Number.isFinite(raw) && raw > 0 ? raw : SQUARE_SPACING),
    bond,
    major: spec.major >= 2 && latticeOf(spec.type) !== 'hex' ? spec.major : 0,
    strength: spec.strength,
  };
}

export const resolveGrid = (doc: FormChemDocument, withPreview = true): Grid => resolveSpec(docSpec(doc, withPreview), resolveStyle(doc).bond_length);

export function formatLength(pt: number, unit: Units): string {
  const v = pt / PT_PER[unit];
  const digits = unit === 'pt' || unit === 'mm' ? 2 : 4;
  return String(Math.round(v * 10 ** digits) / 10 ** digits);
}

type Want = 'any' | 'vertex' | 'centre' | 0 | 1;

const hexClass = (a: number, b: number): number => (((a - b) % 3) + 3) % 3;

function accepts(g: Grid, a: number, b: number, want: Want): boolean {
  if (g.lattice !== 'hex' || want === 'any') return true;
  const c = hexClass(a, b);
  if (want === 'vertex') return c !== 2;
  if (want === 'centre') return c === 2;
  return c === want;
}

export function nearestPoint(g: Grid, p: Point, want: Want = 'vertex'): Point {
  const s = g.spacing;
  if (g.lattice === 'square') return [Math.round(p[0] / s) * s, Math.round(p[1] / s) * s];
  const w = (s * SQ3) / 2;
  const a0 = Math.round(p[0] / w);
  let best: Point = p;
  let bd = Infinity;
  for (let a = a0 - 2; a <= a0 + 2; a++) {
    const b0 = Math.round((p[1] - (a * s) / 2) / s);
    for (let b = b0 - 2; b <= b0 + 2; b++) {
      if (!accepts(g, a, b, want)) continue;
      const x = a * w, y = (a * s) / 2 + b * s;
      const d = (x - p[0]) ** 2 + (y - p[1]) ** 2;
      if (d < bd) { bd = d; best = [x, y]; }
    }
  }
  return best;
}

export function latticeClass(g: Grid, p: Point): number {
  if (g.lattice !== 'hex') return -1;
  const s = g.spacing, w = (s * SQ3) / 2;
  const a = Math.round(p[0] / w);
  const b = Math.round((p[1] - (a * s) / 2) / s);
  const x = a * w, y = (a * s) / 2 + b * s;
  return Math.hypot(x - p[0], y - p[1]) <= SETTLE * s ? hexClass(a, b) : -1;
}

export function onGrid(g: Grid, p: Point, tol = SETTLE): boolean {
  const q = nearestPoint(g, p);
  return Math.hypot(q[0] - p[0], q[1] - p[1]) <= tol * g.spacing;
}

function hexClassFor(dir: number): 0 | 1 | null {
  const d = ((dir % 360) + 360) % 360;
  const near = (a: number): boolean => Math.abs((((d - a) % 360) + 540) % 360 - 180) <= DIR_TOL;
  if ([330, 90, 210].some(near)) return 0;
  if ([30, 150, 270].some(near)) return 1;
  return null;
}

function active(ctx: ToolContext, free?: boolean, atoms = false): Grid | null {
  if (free || !snapOn() || (atoms && !snapAtomsOn())) return null;
  try { return resolveSpec(docSpec(ctx.client.doc, false), ctx.style().bond_length); } catch { return null; }
}

export const snapActive = (ctx: ToolContext, free?: boolean): boolean => active(ctx, free, true) !== null;

export function latticeGrid(ctx: ToolContext, free?: boolean): Grid | null {
  const g = active(ctx, free, true);
  if (!g || g.lattice === 'square') return null;
  return Math.abs(g.spacing - ctx.style().bond_length) <= 1e-6 * g.spacing ? g : null;
}

const LATTICE_DIRS: Readonly<Record<'all' | 0 | 1, readonly number[]>> = { all: [30, 90, 150, 210, 270, 330], 0: [330, 90, 210], 1: [30, 150, 270] };

export function latticeDirections(g: Grid, from: Point): readonly number[] {
  const c = latticeClass(g, from);
  return c === 0 || c === 1 ? LATTICE_DIRS[c] : LATTICE_DIRS.all;
}

export function latticeAngle(ctx: ToolContext, from: Point, raw: number, free?: boolean): number | null {
  const g = latticeGrid(ctx, free);
  if (!g) return null;
  let best = raw, bd = Infinity;
  for (const a of latticeDirections(g, from)) {
    const d = Math.abs((((raw - a) % 360) + 540) % 360 - 180);
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}

export function snapPoint(ctx: ToolContext, p: Point, free?: boolean): Point {
  const g = active(ctx, free);
  return g ? nearestPoint(g, p) : p;
}

export function snapAtomPoint(ctx: ToolContext, p: Point, free?: boolean): Point {
  const g = active(ctx, free, true);
  return g ? nearestPoint(g, p) : p;
}

export function snapStart(ctx: ToolContext, p: Point, dir: number | null, free?: boolean): Point {
  const g = active(ctx, free, true);
  if (!g) return p;
  const want = g.lattice === 'hex' && dir !== null ? hexClassFor(dir) : null;
  return nearestPoint(g, p, want ?? 'vertex');
}

export function settlePoint(ctx: ToolContext, p: Point, free?: boolean): Point {
  const g = active(ctx, free, true);
  if (!g) return p;
  const q = nearestPoint(g, p);
  return Math.hypot(q[0] - p[0], q[1] - p[1]) <= SETTLE * g.spacing ? q : p;
}

export function snapRingCentre(ctx: ToolContext, p: Point, free?: boolean): { centre: Point; turn: number } | null {
  const g = active(ctx, free, true);
  if (!g) return null;
  if (g.lattice === 'square') return { centre: nearestPoint(g, p), turn: 0 };
  return { centre: nearestPoint(g, p, g.lattice === 'hex' ? 'centre' : 'any'), turn: 30 };
}

export function snapShift(ctx: ToolContext, ref: Point, dx: number, dy: number, opts: { free?: boolean; keepClass?: boolean; atoms?: boolean } = {}): [number, number] {
  const g = active(ctx, opts.free, !!opts.atoms);
  if (!g) return [dx, dy];
  const cls = opts.keepClass ? latticeClass(g, ref) : -1;
  const want: Want = cls === 0 || cls === 1 ? cls : 'vertex';
  const q = nearestPoint(g, [ref[0] + dx, ref[1] + dy], want);
  return [q[0] - ref[0], q[1] - ref[1]];
}
