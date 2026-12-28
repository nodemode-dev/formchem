import type { Derived, FormChemDocument, Id, Page, Reaction, ReactionStep, Stoich, StoichComponent } from '../engine/model';
import { isFragment } from '../engine/model';
import { fragmentCounts, hillFormula } from './formula';
import { isTextLabel } from './label-text';

export type StoichRole = 'reactant' | 'agent' | 'product';
export type AmountSource = 'mass' | 'volume' | 'equiv' | 'scale' | 'yield' | null;

export interface StepRef { page: Id; reaction: Id; step: Id }

export interface StepEntry { ref: StepRef; step: ReactionStep; index: number; reactionIndex: number }

export interface StoichRow {
  id: Id;
  role: StoichRole;
  name: string;
  formula: string;
  coef: number;
  typed: StoichComponent;
  mw: number | null;
  mwFrom: 'typed' | 'engine' | 'local' | null;
  purity: number;
  mmol: number | null;
  equiv: number | null;
  massMg: number | null;
  volumeMl: number | null;
  density: number | null;
  concM: number | null;
  source: AmountSource;
  limiting: boolean;
}

export interface StoichResult {
  rows: StoichRow[];
  limiting: Id | null;
  limitingAuto: boolean;
  basis: Id | null;
  refMmol: number | null;
  scaleMmol: number | null;
  product: Id | null;
  theoMmol: number | null;
  theoMg: number | null;
  isolatedMg: number | null;
  yieldPct: number | null;
}

const WEIGHTS: Readonly<Record<string, number>> = Object.freeze({
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Ne: 20.18,
  Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, Ar: 39.95, K: 39.098, Ca: 40.078,
  Sc: 44.956, Ti: 47.867, V: 50.942, Cr: 51.996, Mn: 54.938, Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38,
  Ga: 69.723, Ge: 72.63, As: 74.922, Se: 78.971, Br: 79.904, Kr: 83.798, Rb: 85.468, Sr: 87.62, Y: 88.906, Zr: 91.224,
  Nb: 92.906, Mo: 95.95, Ru: 101.07, Rh: 102.91, Pd: 106.42, Ag: 107.87, Cd: 112.41, In: 114.82, Sn: 118.71, Sb: 121.76,
  Te: 127.6, I: 126.9, Xe: 131.29, Cs: 132.91, Ba: 137.33, La: 138.91, Ce: 140.12, Nd: 144.24, Sm: 150.36, Eu: 151.96,
  Gd: 157.25, Yb: 173.05, Hf: 178.49, Ta: 180.95, W: 183.84, Re: 186.21, Os: 190.23, Ir: 192.22, Pt: 195.08, Au: 196.97,
  Hg: 200.59, Tl: 204.38, Pb: 207.2, Bi: 208.98, Th: 232.04, U: 238.03,
});

const pos = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const nonNeg = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

export function averageMass(counts: Record<string, number>): number | null {
  let sum = 0;
  for (const [el, n] of Object.entries(counts)) {
    const w = WEIGHTS[el];
    if (w === undefined) return null;
    sum += w * n;
  }
  return sum > 0 ? sum : null;
}

export function reactionSteps(doc: FormChemDocument): StepEntry[] {
  const out: StepEntry[] = [];
  for (const page of doc.pages) {
    (page.reactions ?? []).forEach((r: Reaction, ri: number) => {
      (r.steps ?? []).forEach((s, si) => {
        out.push({ ref: { page: page.id, reaction: r.id, step: s.id }, step: s, index: si, reactionIndex: ri });
      });
    });
  }
  return out;
}

export function findStep(doc: FormChemDocument, ref: StepRef | null): ReactionStep | null {
  if (!ref) return null;
  const page: Page | undefined = doc.pages.find((p) => p.id === ref.page);
  const r = page?.reactions?.find((x) => x.id === ref.reaction);
  return r?.steps?.find((s) => s.id === ref.step) ?? null;
}

export function stepFor(doc: FormChemDocument, ids: readonly Id[] | null, pageId?: Id | null): StepEntry | null {
  const all = reactionSteps(doc);
  if (!all.length) return null;
  if (ids?.length) {
    const want = new Set(ids);
    const hit = all.find((e) => want.has(e.step.arrow) || [...e.step.reactants, ...e.step.products, ...e.step.agents, ...(e.step.conditions ?? [])].some((id) => want.has(id)));
    if (hit) return hit;
  }
  return all.find((e) => e.ref.page === pageId) ?? all[0];
}

function objectText(doc: FormChemDocument, id: Id): string {
  const o = doc.objects[id] as { runs?: { t?: string }[] } | undefined;
  return Array.isArray(o?.runs) ? o.runs.map((r) => r.t ?? '').join('').replace(/\s+/g, ' ').trim() : '';
}

interface Identity { name: string; formula: string; mw: number | null; mwFrom: 'engine' | 'local' | null }

function identify(doc: FormChemDocument, id: Id, derived: Derived | null, engineMw: Readonly<Record<Id, number>> | undefined): Identity {
  const o = doc.objects[id];
  if (!isFragment(o)) {
    const text = objectText(doc, id);
    const mw = pos(engineMw?.[id]);
    return { name: o?.name || text || id, formula: '', mw, mwFrom: mw ? 'engine' : null };
  }
  const d = derived?.fragments[id];
  const counts = fragmentCounts(o, { expansions: doc.expansions, derived });
  const formula = d?.formula || hillFormula(counts);
  const generic = Object.values(o.atoms).some((a) => (a.element === '*' || a.element === 'R#' || isTextLabel(a)) && !a.expansion);
  const fromEngine = pos(d?.mw) ?? pos(engineMw?.[id]);
  const local = generic ? null : averageMass(counts.counts);
  const mw = fromEngine ?? local;
  return { name: o.name || formula || id, formula, mw, mwFrom: fromEngine ? 'engine' : local ? 'local' : null };
}

function directMmol(t: StoichComponent, mw: number | null, purity: number): { mmol: number; source: AmountSource } | null {
  const f = purity / 100;
  const mass = pos(t.mass_mg);
  if (mass !== null && mw) return { mmol: (mass * f) / mw, source: 'mass' };
  const vol = pos(t.volume_ml);
  if (vol === null) return null;
  const conc = pos(t.conc_m);
  if (conc !== null) return { mmol: conc * vol, source: 'volume' };
  const density = pos(t.density_g_ml);
  if (density !== null && mw) return { mmol: (vol * density * 1000 * f) / mw, source: 'volume' };
  return null;
}

function least(rows: readonly StoichRow[]): StoichRow | undefined {
  let found: StoichRow | undefined;
  for (const r of rows) if (r.mmol !== null && (!found || r.mmol / r.coef < ((found.mmol as number) / found.coef) * (1 - 1e-9))) found = r;
  return found;
}

export function computeStoich(
  doc: FormChemDocument,
  step: ReactionStep,
  derived: Derived | null,
  engineMw?: Readonly<Record<Id, number>>,
): StoichResult {
  const data: Stoich = step.stoich ?? { components: {} };
  const comps = data.components ?? {};
  const coefOf = (id: Id): number => pos(step.coefficients?.[id]) ?? 1;
  const seen = new Set<Id>();
  const rows: StoichRow[] = [];
  const add = (ids: readonly Id[], role: StoichRole): void => {
    for (const id of ids) {
      if (seen.has(id) || !doc.objects[id]) continue;
      seen.add(id);
      const typed = comps[id] ?? {};
      const ident = identify(doc, id, derived, engineMw);
      const typedMw = pos(typed.mw);
      rows.push({
        id, role, name: typed.label?.trim() || ident.name, formula: ident.formula, coef: coefOf(id), typed,
        mw: typedMw ?? ident.mw, mwFrom: typedMw ? 'typed' : ident.mwFrom,
        purity: Math.min(100, pos(typed.purity_pct) ?? 100),
        mmol: null, equiv: null, massMg: null, volumeMl: null,
        density: pos(typed.density_g_ml), concM: pos(typed.conc_m), source: null, limiting: false,
      });
    }
  };
  add(step.reactants, 'reactant');
  add(step.agents, 'agent');
  add(step.products, 'product');

  const inputs = rows.filter((r) => r.role !== 'product');
  for (const r of inputs) {
    const d = directMmol(r.typed, r.mw, r.purity);
    if (d) { r.mmol = d.mmol; r.source = d.source; }
  }

  const reactants = rows.filter((r) => r.role === 'reactant');
  const chosen = data.limiting ? inputs.find((r) => r.id === data.limiting) : undefined;
  const scale = pos(data.scale_mmol);
  const basis = chosen ?? (scale !== null ? reactants.find((r) => r.mmol === null) : undefined)
    ?? least(reactants.filter((r) => pos(r.typed.equiv) === null)) ?? least(reactants) ?? reactants[0];
  const measured = basis && basis.mmol !== null ? basis : inputs.find((r) => r.mmol !== null);
  const ref = scale ?? (measured ? (measured.mmol as number) / (pos(measured.typed.equiv) ?? 1) : null);
  if (basis && scale !== null) { basis.mmol = scale * (pos(basis.typed.equiv) ?? 1); basis.source = 'scale'; }

  for (const r of inputs) {
    const eq = pos(r.typed.equiv);
    if (r.mmol === null && eq !== null && ref !== null) { r.mmol = eq * ref; r.source = 'equiv'; }
    r.equiv = eq ?? (r.mmol !== null && ref ? r.mmol / ref : null);
    const f = r.purity / 100;
    r.massMg = pos(r.typed.mass_mg) ?? (r.mmol !== null && r.mw ? (r.mmol * r.mw) / f : null);
    r.volumeMl = pos(r.typed.volume_ml) ?? (r.mmol !== null && r.concM ? r.mmol / r.concM
      : r.massMg !== null && r.density ? r.massMg / r.density / 1000 : null);
  }

  const lim = chosen ?? least(reactants) ?? basis;
  if (lim) lim.limiting = true;

  const products = rows.filter((r) => r.role === 'product');
  const limCoef = lim?.coef ?? 1;
  for (const p of products) {
    p.equiv = p.coef / limCoef;
    p.mmol = lim && lim.mmol !== null ? (lim.mmol * p.coef) / limCoef : null;
    p.massMg = p.mmol !== null && p.mw ? p.mmol * p.mw : null;
    p.source = p.mmol !== null ? 'yield' : null;
  }
  const product = (data.product && products.find((p) => p.id === data.product)) || products[0];
  const isolated = nonNeg(data.isolated_mg);
  const theoMg = product?.massMg ?? null;
  return {
    rows,
    limiting: lim?.id ?? null,
    limitingAuto: !chosen,
    basis: basis?.id ?? null,
    refMmol: ref,
    scaleMmol: scale,
    product: product?.id ?? null,
    theoMmol: product?.mmol ?? null,
    theoMg,
    isolatedMg: isolated,
    yieldPct: isolated !== null && theoMg ? (isolated / theoMg) * 100 : null,
  };
}

export function sig(n: number | null | undefined, digits = 3): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  if (n === 0) return '0';
  const mag = Math.floor(Math.log10(Math.abs(n)));
  const decimals = Math.max(0, digits - 1 - mag);
  return n.toFixed(Math.min(decimals, 6));
}

export function fixed(n: number | null | undefined, decimals: number): string {
  return typeof n === 'number' && Number.isFinite(n) ? n.toFixed(decimals) : '';
}

export function typedText(n: number | undefined): string {
  return typeof n === 'number' && Number.isFinite(n) ? String(+n.toPrecision(10)) : '';
}

export function parseAmount(text: string): number | null | undefined {
  const s = text.trim().replace(/\s+/g, '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
