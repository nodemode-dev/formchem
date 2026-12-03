import type { FormChemDocument, Id, ReactionStep, Stoich, StoichComponent } from '../../engine/model';

export type StoichRole = 'reactant' | 'agent' | 'product';
export type StoichField = 'equiv' | 'mmol' | 'mass' | 'volume';

export interface StoichRow {
  id: Id;
  role: StoichRole;
  label: string;
  formula?: string;
  mw?: number;
  equiv?: number;
  mmol?: number;
  mass_mg?: number;
  volume_ml?: number;
  density?: number;
  conc?: number;
  purity: number;
  given: ReadonlySet<StoichField>;
  limiting: boolean;
  theo_mmol?: number;
  theo_mg?: number;
}

export interface StoichGrid {
  rows: StoichRow[];
  limiting?: Id;
  refMmol?: number;
  product?: Id;
  theoMmol?: number;
  theoMg?: number;
  isolatedMg?: number;
  yieldPct?: number;
}

export interface SpeciesInfo { mw?: number; formula?: string; name?: string }

export function findStep(doc: FormChemDocument, reaction: Id, step: Id): ReactionStep | undefined {
  for (const p of doc.pages) {
    const r = p.reactions?.find((x) => x.id === reaction);
    const s = r?.steps.find((x) => x.id === step);
    if (s) return s;
  }
  return undefined;
}

const finite = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n);
const pos = (n: number | undefined): n is number => finite(n) && n > 0;

function directMmol(c: StoichComponent, mw: number | undefined, purity: number): number | undefined {
  if (finite(c.mass_mg) && pos(mw)) return (c.mass_mg * purity) / mw;
  if (finite(c.volume_ml) && pos(c.conc_m)) return c.conc_m * c.volume_ml;
  if (finite(c.volume_ml) && pos(c.density_g_ml) && pos(mw)) return (c.volume_ml * c.density_g_ml * 1000 * purity) / mw;
  return undefined;
}

export function computeStoich(step: ReactionStep, info: (id: Id) => SpeciesInfo): StoichGrid {
  const st: Stoich = step.stoich ?? { components: {} };
  const comps = st.components ?? {};
  const coef = (id: Id): number => (pos(step.coefficients?.[id]) ? step.coefficients![id] : 1);
  const order: [Id, StoichRole][] = [];
  const seen = new Set<Id>();
  const push = (id: Id, role: StoichRole): void => {
    if (seen.has(id)) return;
    seen.add(id);
    order.push([id, role]);
  };
  for (const id of step.reactants) push(id, 'reactant');
  for (const id of step.agents) push(id, 'agent');
  for (const id of step.products) push(id, 'product');
  for (const id of Object.keys(comps)) push(id, 'agent');

  const rows: StoichRow[] = order.map(([id, role]) => {
    const c = comps[id] ?? {};
    const sp = info(id);
    const mw = pos(c.mw) ? c.mw : sp.mw;
    const purity = (pos(c.purity_pct) ? Math.min(c.purity_pct, 100) : 100) / 100;
    const given = new Set<StoichField>();
    if (finite(c.equiv)) given.add('equiv');
    if (finite(c.mass_mg)) given.add('mass');
    if (finite(c.volume_ml)) given.add('volume');
    let mmol = directMmol(c, mw, purity);
    if (role === 'product' && id === st.product && mmol === undefined && finite(st.isolated_mg) && pos(mw)) {
      mmol = st.isolated_mg / mw;
      given.add('mass');
    }
    return {
      id, role, label: c.label ?? sp.name ?? sp.formula ?? id, formula: sp.formula, mw, mmol,
      equiv: c.equiv, density: c.density_g_ml, conc: c.conc_m, purity, given, limiting: false,
    };
  });

  const reactants = rows.filter((r) => r.role === 'reactant');
  let limiting = st.limiting && rows.some((r) => r.id === st.limiting) ? st.limiting : undefined;
  if (!limiting) {
    let best = Infinity;
    for (const r of reactants) {
      if (!finite(r.mmol)) continue;
      const v = r.mmol / coef(r.id);
      if (v < best) {
        best = v;
        limiting = r.id;
      }
    }
  }
  if (!limiting) limiting = reactants.find((r) => r.equiv === 1)?.id ?? reactants[0]?.id;
  const lim = rows.find((r) => r.id === limiting);
  let refMmol = lim?.mmol;
  if (!finite(refMmol) && pos(st.scale_mmol)) refMmol = st.scale_mmol * (pos(lim?.equiv) ? lim!.equiv! : 1);
  const unitMmol = finite(refMmol) && lim ? refMmol / (pos(lim.equiv) ? lim.equiv! : 1) : undefined;
  if (lim) {
    lim.limiting = true;
    if (!finite(lim.mmol) && finite(refMmol)) lim.mmol = refMmol;
  }

  for (const r of rows) {
    if (r.role !== 'product' && !finite(r.mmol) && finite(r.equiv) && finite(unitMmol)) r.mmol = r.equiv * unitMmol;
    if (finite(r.mmol)) {
      const c = comps[r.id] ?? {};
      r.mass_mg = finite(c.mass_mg) ? c.mass_mg : pos(r.mw) ? (r.mmol * r.mw) / r.purity : undefined;
      r.volume_ml = finite(c.volume_ml) ? c.volume_ml : pos(r.conc) ? r.mmol / r.conc : pos(r.density) && finite(r.mass_mg) ? r.mass_mg / (r.density * 1000) : undefined;
      if (r.role !== 'product' && !finite(r.equiv) && finite(refMmol) && refMmol > 0) r.equiv = (r.mmol / refMmol) * (pos(lim?.equiv) ? lim!.equiv! : 1);
    }
    if (r.role === 'product' && finite(refMmol) && lim) {
      r.theo_mmol = (refMmol / coef(lim.id)) * coef(r.id);
      if (pos(r.mw)) r.theo_mg = r.theo_mmol * r.mw;
    }
  }

  const grid: StoichGrid = { rows, limiting, refMmol };
  const product = rows.find((r) => r.id === st.product) ?? rows.find((r) => r.role === 'product');
  if (product) {
    grid.product = product.id;
    grid.theoMmol = product.theo_mmol;
    grid.theoMg = product.theo_mg;
    const isolated = finite(st.isolated_mg) ? st.isolated_mg : product.given.has('mass') ? product.mass_mg : undefined;
    grid.isolatedMg = isolated;
    if (finite(isolated) && pos(product.theo_mg)) grid.yieldPct = (isolated / product.theo_mg) * 100;
  }
  return grid;
}

export function sig(n: number | undefined, digits = 3): string {
  if (!finite(n)) return '';
  if (n === 0) return '0';
  return String(Number(n.toPrecision(digits)));
}
