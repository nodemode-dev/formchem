import { get, post } from '../io/api';
import type { IsotopePattern, MarkushReply, PerFragmentReply } from './client-api';
import type { Expansion, FormChemDocument, Fragment, Id } from './model';
import type { Op } from './ops';

export const ANALYSIS = '/api/analysis';

export interface Source {
  fragment: Fragment;
  expansions?: Record<Id, Expansion>;
  members?: Record<Id, Fragment>;
}

export interface EngineTx { label: string; ops: Op[] }

export interface EngineWarning { code?: string; text: string; atoms?: Id[]; bonds?: Id[] }

export type Severity = 'error' | 'warning' | 'info';

export interface CheckIssue {
  code: string;
  severity: Severity;
  text: string;
  atoms: Id[];
  bonds: Id[];
  fix?: EngineTx | null;
  fixCommand?: 'wedges' | 'expand';
}

export interface CheckResult { issues: CheckIssue[]; counts: Record<Severity, number> }

export interface PropertyValue { value: number | string | null; method?: string; unit?: string; note?: string }

export type PropertyKey =
  | 'formula' | 'mw' | 'exact_mass' | 'mz' | 'charge' | 'clogp' | 'tpsa' | 'mr' | 'hbd' | 'hba' | 'rotatable' | 'heavy_atoms' | 'rings' | 'aromatic_rings' | 'fsp3' | 'stereocentres';

export interface LipinskiRule { rule: string; value: number | null; limit: number; pass: boolean }

export interface RuleSet { name: string; method?: string; violations: number; pass: boolean; failed: string[] }

export interface Properties {
  values: Partial<Record<PropertyKey, PropertyValue>>;
  elemental: Record<string, number>;
  lipinski: { violations: number; rules: LipinskiRule[]; method?: string } | null;
  veber?: RuleSet | null;
  ghose?: RuleSet | null;
  warnings: EngineWarning[];
}

export interface StereoInfo { cip: Record<Id, string>; centres: Id[]; undefined_centres: Id[] }

export interface Abbreviation { label: string; reversed: string; smiles: string; category: string; source: 'builtin' | 'user' }

export interface SubstructureHit { object: Id; atoms: Id[]; bonds: Id[]; map: Record<Id, Id> }

export interface SubstructureResult { hits: SubstructureHit[]; count: number; byObject: Record<Id, number>; truncated: boolean; warnings: EngineWarning[] }

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const ids = (v: unknown): Id[] => (Array.isArray(v) ? v.filter((x): x is Id => typeof x === 'string') : []);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function sourceFor(doc: FormChemDocument, fid: Id): Source | null {
  const frag = doc.objects[fid];
  if (frag?.kind !== 'fragment') return null;
  const src: Source = { fragment: frag };
  if (doc.expansions && Object.keys(doc.expansions).length) src.expansions = doc.expansions;
  if (frag.rgroups) {
    const members: Record<Id, Fragment> = {};
    for (const def of Object.values(frag.rgroups)) {
      for (const m of def.members) {
        const o = doc.objects[m];
        if (o?.kind === 'fragment') members[m] = o;
      }
    }
    if (Object.keys(members).length) src.members = members;
  }
  return src;
}

function txOf(v: unknown): EngineTx | null {
  if (!isRec(v) || !Array.isArray(v.ops)) return null;
  return { label: typeof v.label === 'string' ? v.label : '', ops: v.ops as Op[] };
}

function warningsOf(v: unknown): EngineWarning[] {
  if (!Array.isArray(v)) return [];
  const out: EngineWarning[] = [];
  for (const w of v) {
    if (typeof w === 'string') out.push({ text: w });
    else if (isRec(w) && typeof w.text === 'string') out.push({ code: typeof w.code === 'string' ? w.code : undefined, text: w.text, atoms: ids(w.atoms), bonds: ids(w.bonds) });
  }
  return out;
}

const SEVERITIES: readonly Severity[] = ['error', 'warning', 'info'];

function issueOf(v: unknown): CheckIssue | null {
  if (!isRec(v)) return null;
  const text = typeof v.text === 'string' ? v.text : typeof v.message === 'string' ? v.message : '';
  if (!text) return null;
  const sev = SEVERITIES.includes(v.severity as Severity) ? (v.severity as Severity) : v.severity === 'warn' ? 'warning' : 'info';
  const out: CheckIssue = { code: typeof v.code === 'string' ? v.code : 'issue', severity: sev, text, atoms: ids(v.atoms), bonds: ids(v.bonds), fix: txOf(v.fix) };
  if (v.fix === 'wedges' || v.fix === 'expand') out.fixCommand = v.fix;
  return out;
}

const UNITS: Readonly<Record<string, string>> = { A2: 'Å²', 'cm3/mol': 'cm³/mol' };

function rowsOf(rows: unknown): Rec {
  const out: Rec = {};
  if (!Array.isArray(rows)) return out;
  for (const row of rows) {
    if (!isRec(row) || typeof row.key !== 'string') continue;
    const value = typeof row.value === 'number' || typeof row.value === 'string' ? row.value : null;
    const pv: PropertyValue = { value };
    const method = typeof row.method === 'string' ? row.method : '';
    const note = typeof row.note === 'string' ? row.note : '';
    if (method || note) pv.method = note && method ? `${note} (${method})` : note || method;
    if (typeof row.unit === 'string' && row.unit) pv.unit = UNITS[row.unit] ?? row.unit;
    if (note) pv.note = note;
    out[row.key] = pv;
  }
  return out;
}

const RULE_NAMES: Readonly<Record<string, string>> = { mw: 'MW', clogp: 'cLogP', hbd: 'HBD', hba: 'HBA', tpsa: 'TPSA', rotatable_bonds: 'Rotatable bonds' };

const PROPERTY_ALIASES: Readonly<Record<PropertyKey, readonly string[]>> = {
  formula: ['formula'],
  mw: ['mw', 'molecular_weight'],
  exact_mass: ['exact_mass', 'monoisotopic_mass'],
  mz: ['mz'],
  charge: ['charge', 'formal_charge'],
  clogp: ['clogp', 'logp', 'crippen_logp'],
  tpsa: ['tpsa', 'psa'],
  mr: ['mr', 'molar_refractivity'],
  hbd: ['hbd', 'donors', 'h_donors'],
  hba: ['hba', 'acceptors', 'h_acceptors'],
  rotatable: ['rotatable', 'rotatable_bonds', 'rot_bonds'],
  heavy_atoms: ['heavy_atoms'],
  rings: ['rings', 'ring_count'],
  aromatic_rings: ['aromatic_rings', 'aromatic_ring_count'],
  fsp3: ['fsp3', 'fraction_csp3'],
  stereocentres: ['stereocentres', 'stereocenters'],
};

function valueOf(raw: unknown, methods: Rec): PropertyValue | null {
  if (typeof raw === 'number' || typeof raw === 'string') return { value: raw };
  if (!isRec(raw)) return null;
  const value = typeof raw.value === 'number' || typeof raw.value === 'string' ? raw.value : null;
  const out: PropertyValue = { value };
  const method = typeof raw.method === 'string' ? raw.method : typeof methods.method === 'string' ? methods.method : undefined;
  if (method) out.method = method;
  if (typeof raw.unit === 'string') out.unit = raw.unit;
  if (typeof raw.note === 'string') out.note = raw.note;
  return out;
}

export function propertiesOf(v: unknown): Properties {
  const r = isRec(v) ? v : {};
  const methods = isRec(r.methods) ? r.methods : {};
  const values: Partial<Record<PropertyKey, PropertyValue>> = {};
  const rows = rowsOf(r.rows);
  const flat: Rec = { ...r, ...(isRec(r.values) ? r.values : {}), ...rows };
  for (const [key, names] of Object.entries(PROPERTY_ALIASES) as [PropertyKey, readonly string[]][]) {
    for (const n of names) {
      const pv = valueOf(flat[n], {});
      if (!pv) continue;
      const m = methods[key] ?? methods[n];
      if (!pv.method && typeof m === 'string') pv.method = m;
      values[key] = pv;
      break;
    }
  }
  const elemental: Record<string, number> = {};
  if (isRec(r.elemental_analysis)) for (const [el, pct] of Object.entries(r.elemental_analysis)) { const n = num(pct); if (n !== null) elemental[el] = n; }
  let lipinski: Properties['lipinski'] = null;
  if (isRec(r.lipinski)) {
    const L = r.lipinski;
    const rules: LipinskiRule[] = [];
    const list = Array.isArray(L.rules) ? L.rules : [];
    for (const x of list) {
      if (!isRec(x)) continue;
      const rule = typeof x.rule === 'string' ? x.rule : typeof x.key === 'string' ? RULE_NAMES[x.key] ?? x.key : null;
      if (rule) rules.push({ rule, value: num(x.value), limit: num(x.limit) ?? 0, pass: x.pass !== false && x.ok !== false });
    }
    const violations = num(L.violations) ?? rules.filter((x) => !x.pass).length;
    lipinski = { violations, rules, method: typeof L.method === 'string' ? L.method : undefined };
  }
  return { values, elemental, lipinski, veber: ruleSetOf(r.veber), ghose: ruleSetOf(r.ghose), warnings: warningsOf(r.warnings) };
}

const RULE_KEYS: Readonly<Record<string, string>> = { mw: 'MW', clogp: 'cLogP', mr: 'MR', tpsa: 'tPSA', rotatable_bonds: 'rotatable bonds', total_atoms: 'atoms', hbd: 'HBD', hba: 'HBA' };

function ruleSetOf(v: unknown): RuleSet | null {
  if (!isRec(v)) return null;
  const rules = Array.isArray(v.rules) ? v.rules.filter(isRec) : [];
  const failed = rules.filter((x) => x.ok === false).map((x) => (typeof x.key === 'string' ? RULE_KEYS[x.key] ?? x.key : '')).filter(Boolean);
  const violations = num(v.violations) ?? failed.length;
  return { name: typeof v.name === 'string' ? v.name : '', method: typeof v.method === 'string' ? v.method : undefined, violations, pass: v.pass !== false && violations === 0, failed };
}

export function stereoOf(v: unknown): StereoInfo {
  const r = isRec(v) ? v : {};
  const cip: Record<Id, string> = {};
  for (const src of [r.cip, r.atoms, r.bonds]) if (isRec(src)) for (const [id, code] of Object.entries(src)) if (typeof code === 'string') cip[id] = code;
  const units = Array.isArray(r.centres) ? r.centres.filter(isRec) : [];
  if (!units.length) return { cip, centres: ids(r.centres ?? r.centers), undefined_centres: ids(r.undefined_centres ?? r.undefined) };
  const atomOf = (u: Rec): Id[] => (typeof u.atom === 'string' ? [u.atom] : []);
  return { cip, centres: units.flatMap(atomOf), undefined_centres: units.filter((u) => u.state !== 'defined').flatMap(atomOf) };
}

function perFragment<T>(res: unknown, read: (v: unknown) => T): Record<Id, T> {
  const out: Record<Id, T> = {};
  const frags = isRec(res) && isRec(res.fragments) ? res.fragments : {};
  for (const [fid, v] of Object.entries(frags)) out[fid] = read(v);
  return out;
}

function checkOf(v: unknown): CheckResult {
  const r = isRec(v) ? v : {};
  const issues = (Array.isArray(r.issues) ? r.issues : []).map(issueOf).filter((x): x is CheckIssue => !!x);
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const i of issues) counts[i.severity]++;
  return { issues, counts };
}

let abbreviationCache: Promise<Abbreviation[]> | null = null;

export const analysisApi = {
  abbreviations(fresh = false): Promise<Abbreviation[]> {
    if (!abbreviationCache || fresh) {
      abbreviationCache = get<{ abbreviations?: unknown }>(`${ANALYSIS}/abbreviations`).then((r) => {
        const list = Array.isArray(r.abbreviations) ? r.abbreviations : [];
        return list.filter(isRec).filter((a) => typeof a.label === 'string').map((a) => ({
          label: a.label as string,
          reversed: typeof a.reversed === 'string' ? a.reversed : (a.label as string),
          smiles: typeof a.smiles === 'string' ? a.smiles : '',
          category: typeof a.category === 'string' ? a.category : '',
          source: a.source === 'user' ? 'user' : 'builtin',
        }));
      });
      abbreviationCache.catch(() => { abbreviationCache = null; });
    }
    return abbreviationCache;
  },

  async properties(src: Source, signal?: AbortSignal): Promise<Properties> {
    const res = await post<unknown>(`${ANALYSIS}/properties`, src, signal);
    const all = perFragment(res, propertiesOf);
    return all[src.fragment.id] ?? Object.values(all)[0] ?? propertiesOf({});
  },

  async cip(src: Source, signal?: AbortSignal): Promise<StereoInfo> {
    const res = await post<unknown>(`${ANALYSIS}/cip`, src, signal);
    const all = perFragment(res, stereoOf);
    return all[src.fragment.id] ?? Object.values(all)[0] ?? stereoOf({});
  },

  async stereoGroups(src: Source, change: { set?: { kind: 'abs' | 'and' | 'or'; atoms: Id[]; n?: number }; chiral?: 'absolute' | 'relative' | 'racemic' | null }): Promise<{ tx: EngineTx | null; cxsmiles: string; warnings: EngineWarning[] }> {
    const r = await post<Rec>(`${ANALYSIS}/stereo-groups`, { ...src, ...change });
    return { tx: txOf(r.tx), cxsmiles: typeof r.cxsmiles === 'string' ? r.cxsmiles : '', warnings: warningsOf(r.warnings) };
  },

  async wedges(src: Source, atoms?: Id[]): Promise<{ tx: EngineTx | null; changed: Id[]; cip: Record<Id, string>; warnings: EngineWarning[] }> {
    const r = await post<Rec>(`${ANALYSIS}/wedges`, atoms ? { ...src, atoms } : src);
    return { tx: txOf(r.tx), changed: ids(r.changed), cip: stereoOf(r).cip, warnings: warningsOf(r.warnings) };
  },

  async check(src: Source, query = false, signal?: AbortSignal): Promise<CheckResult> {
    const res = await post<unknown>(`${ANALYSIS}/check`, query ? { ...src, query: true } : src, signal);
    const all = perFragment(res, checkOf);
    return all[src.fragment.id] ?? Object.values(all)[0] ?? checkOf({});
  },

  async expand(src: Source | { doc: Id; object: Id }, atoms?: Id[], bondLength?: number): Promise<{ tx: EngineTx | null; expanded: Record<Id, Id[]>; warnings: EngineWarning[] }> {
    const body: Rec = { ...src };
    if (atoms) body.atoms = atoms;
    if (bondLength) body.bond_length = bondLength;
    const r = await post<Rec>(`${ANALYSIS}/expand`, body);
    const expanded: Record<Id, Id[]> = {};
    if (isRec(r.expanded)) for (const [k, v] of Object.entries(r.expanded)) expanded[k] = ids(v);
    return { tx: txOf(r.tx), expanded, warnings: warningsOf(r.warnings) };
  },

  async contract(src: Source, atoms: Id[], label?: string): Promise<{ tx: EngineTx | null; atom: Id | null; label: string; warnings: EngineWarning[] }> {
    const r = await post<Rec>(`${ANALYSIS}/contract`, label ? { ...src, atoms, label } : { ...src, atoms });
    return { tx: txOf(r.tx), atom: typeof r.atom === 'string' ? r.atom : null, label: typeof r.label === 'string' ? r.label : label ?? '', warnings: warningsOf(r.warnings) };
  },

  async hydrogens(src: Source, mode: 'add' | 'remove', atoms?: Id[]): Promise<{ tx: EngineTx | null; count: number; kept: Id[]; warnings: EngineWarning[] }> {
    const r = await post<Rec>(`${ANALYSIS}/${mode === 'add' ? 'add-h' : 'remove-h'}`, atoms?.length ? { ...src, atoms } : src);
    let count = 0;
    if (mode === 'add' && isRec(r.added)) for (const v of Object.values(r.added)) count += ids(v).length;
    if (mode === 'remove') count = ids(r.removed).length;
    return { tx: txOf(r.tx), count, kept: ids(r.kept), warnings: warningsOf(r.warnings) };
  },

  async isotopePattern(src: Source, signal?: AbortSignal): Promise<IsotopePattern | null> {
    const res = await post<PerFragmentReply<IsotopePattern>>(`${ANALYSIS}/isotope-pattern`, src, signal);
    const all = isRec(res) && isRec(res.fragments) ? res.fragments : {};
    const one = all[src.fragment.id] ?? Object.values(all)[0];
    return one && Array.isArray((one as IsotopePattern).peaks) ? (one as IsotopePattern) : null;
  },

  async markush(src: Source, limit = 1000): Promise<MarkushReply> {
    const r = await post<Rec>(`${ANALYSIS}/markush`, { ...src, limit });
    const structures = (Array.isArray(r.structures) ? r.structures : []).filter(isRec).filter((s) => typeof s.smiles === 'string').map((s) => ({
      smiles: s.smiles as string,
      formula: typeof s.formula === 'string' ? s.formula : '',
      choice: isRec(s.choice) ? (s.choice as Record<string, string[]>) : {},
    }));
    return { count: num(r.count) ?? structures.length, structures, truncated: r.truncated === true, warnings: warningsOf(r.warnings) as MarkushReply['warnings'] };
  },

  async smarts(src: Source, atoms?: Id[]): Promise<{ smarts: string; warnings: EngineWarning[] }> {
    const r = await post<Rec>(`${ANALYSIS}/smarts/export`, atoms?.length ? { ...src, atoms } : src);
    return { smarts: typeof r.smarts === 'string' ? r.smarts : '', warnings: warningsOf(r.warnings) };
  },

  async substructure(query: Fragment | { smarts: string }, targets: Record<Id, Fragment>, opts: { maxHits?: number; chirality?: boolean } = {}, signal?: AbortSignal): Promise<SubstructureResult> {
    const body: Rec = 'smarts' in query ? { smarts: query.smarts, fragments: targets } : { query, fragments: targets };
    if (opts.maxHits) body.max_hits = opts.maxHits;
    if (opts.chirality) body.chirality = true;
    const r = await post<Rec>(`${ANALYSIS}/substructure`, body, signal);
    const hits: SubstructureHit[] = [];
    for (const h of Array.isArray(r.hits) ? r.hits : []) {
      if (!isRec(h) || typeof h.object !== 'string') continue;
      const map: Record<Id, Id> = {};
      if (isRec(h.map)) for (const [k, v] of Object.entries(h.map)) if (typeof v === 'string') map[k] = v;
      hits.push({ object: h.object, atoms: ids(h.atoms), bonds: ids(h.bonds), map });
    }
    const byObject: Record<Id, number> = {};
    if (isRec(r.by_object)) for (const [k, v] of Object.entries(r.by_object)) { const n = num(v); if (n !== null) byObject[k] = n; }
    return { hits, count: num(r.count) ?? hits.length, byObject, truncated: r.truncated === true, warnings: warningsOf(r.warnings) };
  },
};
