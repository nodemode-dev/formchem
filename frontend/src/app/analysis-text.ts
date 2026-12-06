import type { LipinskiRule, Properties, PropertyKey, RuleSet } from '../engine/analysis-api';
import type { IsotopePattern } from '../engine/client-api';
import { t } from '../i18n';

export type RowKey = PropertyKey | 'elemental' | 'lipinski' | 'veber' | 'ghose';

export interface PropertyRowDef {
  key: RowKey;
  label: string;
  digits?: number;
  unit?: string;
  method: string;
  width: number;
}

export const PROPERTY_ROWS: readonly PropertyRowDef[] = [
  { key: 'formula', label: 'Formula', method: 'Hill order with charge, abbreviations expanded', width: 12 },
  { key: 'mw', label: 'Molecular weight', digits: 2, method: 'Standard atomic weights (CIAAW conventional values)', width: 8 },
  { key: 'exact_mass', label: 'Exact mass', digits: 4, method: 'Monoisotopic mass from the most abundant isotope of each element', width: 10 },
  { key: 'mz', label: 'm/z', digits: 4, method: 'Exact mass divided by the absolute charge, electron mass corrected', width: 10 },
  { key: 'elemental', label: 'Elemental analysis', method: 'Mass percent of each element, two decimals', width: 18 },
  { key: 'clogp', label: 'cLogP', digits: 2, method: 'Atom contributions (Wildman and Crippen 1999)', width: 6 },
  { key: 'tpsa', label: 'tPSA', digits: 2, unit: 'Å²', method: 'Topological polar surface area, N and O fragments (Ertl 2000)', width: 9 },
  { key: 'mr', label: 'Molar refractivity', digits: 2, unit: 'cm³/mol', method: 'Atom contributions (Wildman and Crippen 1999)', width: 13 },
  { key: 'hbd', label: 'H-bond donors', method: 'Lipinski counting: N-H and O-H groups', width: 3 },
  { key: 'hba', label: 'H-bond acceptors', method: 'Lipinski counting: N and O atoms', width: 3 },
  { key: 'rotatable', label: 'Rotatable bonds', method: 'Non-ring single bonds between non-terminal heavy atoms, amide C-N excluded', width: 3 },
  { key: 'lipinski', label: 'Lipinski rule of five', method: 'MW at most 500, cLogP at most 5, donors at most 5, acceptors at most 10', width: 16 },
  { key: 'veber', label: 'Veber rules', method: 'Veber: rotatable bonds at most 10, tPSA at most 140', width: 16 },
  { key: 'ghose', label: 'Ghose filter', method: 'Ghose 1999 qualifying ranges', width: 16 },
];

export function ruleSetText(r: RuleSet | null | undefined): string {
  if (!r) return '';
  if (!r.violations) return t('Pass (0 violations)');
  return `${r.violations} ${r.violations === 1 ? t('violation') : t('violations')}${r.failed.length ? ` (${r.failed.join(', ')})` : ''}`;
}

const LIMITS: ReadonlyArray<[string, PropertyKey, number]> = [['MW', 'mw', 500], ['cLogP', 'clogp', 5], ['HBD', 'hbd', 5], ['HBA', 'hba', 10]];

export function lipinskiRules(p: Properties): { violations: number; rules: LipinskiRule[] } | null {
  if (p.lipinski && (p.lipinski.rules.length || p.lipinski.violations)) return p.lipinski;
  const rules: LipinskiRule[] = [];
  for (const [rule, key, limit] of LIMITS) {
    const v = p.values[key]?.value;
    if (typeof v !== 'number') return null;
    rules.push({ rule, value: v, limit, pass: v <= limit });
  }
  return { violations: rules.filter((r) => !r.pass).length, rules };
}

export function lipinskiText(p: Properties): string {
  const l = lipinskiRules(p);
  if (!l) return '';
  if (!l.violations) return t('Pass (0 violations)');
  const which = l.rules.filter((r) => !r.pass).map((r) => r.rule).join(', ');
  return `${l.violations} ${l.violations === 1 ? t('violation') : t('violations')}${which ? ` (${which})` : ''}`;
}

export function elementalText(ea: Record<string, number>): string {
  return Object.entries(ea).map(([el, pct]) => `${el} ${pct.toFixed(2)}%`).join(', ');
}

export function rowValue(def: PropertyRowDef, p: Properties): string {
  if (def.key === 'elemental') return elementalText(p.elemental);
  if (def.key === 'lipinski') return lipinskiText(p);
  if (def.key === 'veber' || def.key === 'ghose') return ruleSetText(p[def.key]);
  const v = p.values[def.key]?.value;
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'string') return v;
  const n = def.digits !== undefined ? v.toFixed(def.digits) : String(Math.round(v));
  const unit = p.values[def.key]?.unit ?? def.unit;
  return unit ? `${n} ${unit}` : n;
}

export function rowMethod(def: PropertyRowDef, p: Properties | null): string {
  if (def.key === 'lipinski') return p?.lipinski?.method ?? def.method;
  if (def.key === 'veber' || def.key === 'ghose') return p?.[def.key]?.method ?? def.method;
  if (def.key === 'elemental') return def.method;
  return p?.values[def.key]?.method ?? def.method;
}

export function isotopeLines(p: IsotopePattern | null | undefined, methods = false): string[] {
  if (!p?.peaks.length) return [];
  const peaks = p.peaks.map((k) => `${k.mz.toFixed(4)} (${k.abundance.toFixed(1)}%)`).join(', ');
  const lines = [methods ? `${t('Isotope pattern')}: ${peaks} [${p.method}]` : `${t('Isotope pattern')}: ${peaks}`];
  for (const a of p.adducts) lines.push(`${a.ion}: ${a.mz.toFixed(4)}`);
  return lines;
}

export interface AnalysisTextOptions { title?: string; methods?: boolean; smiles?: string; isotopes?: IsotopePattern | null }

export function formatAnalysisText(p: Properties, opts: AnalysisTextOptions = {}): string {
  const lines: string[] = [];
  if (opts.title) lines.push(opts.title);
  if (opts.smiles) lines.push(`SMILES: ${opts.smiles}`);
  for (const def of PROPERTY_ROWS) {
    const v = rowValue(def, p);
    if (!v) continue;
    lines.push(opts.methods ? `${t(def.label)}: ${v} [${rowMethod(def, p)}]` : `${t(def.label)}: ${v}`);
  }
  lines.push(...isotopeLines(opts.isotopes, opts.methods));
  for (const w of p.warnings) lines.push(`${t('Note')}: ${w.text}`);
  return lines.join('\n');
}
