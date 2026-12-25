import initRDKitModule, { type MainModule, type Mol } from '@rdkit/rdkit';
import wasmUrl from '@rdkit/rdkit/RDKit_minimal.wasm?url';
import { fragmentCounts, hillFormula } from '../chem/formula';
import { isTextLabel } from '../chem/label-text';
import { valenceState } from '../chem/valence';
import { ELEMENTS, newId, type Atom, type BondOrder, type BondStereo, type ChemWarning, type Derived, type DerivedFragment, type Expansion, type FormChemDocument, type Fragment, type Id, type Radical, type ValenceError } from './model';

type Rec = Record<string, unknown>;
type Point = [number, number];

const MOL_BOND = 1.5;
const PAGE_BOND = 14.4;
const ORIGIN: Point = [72, 72];
const ELECTRON = 0.000548579909;
const MAX_ATOMS = 999;
const MAX_HITS = 1000;
const CACHE = 512;
const ORDER_CODE = new Map<unknown, number>([[1, 1], [2, 2], [3, 3], [1.5, 4], ['dative', 9]]);
const CODE_ORDER: Record<number, BondOrder> = { 1: 1, 2: 2, 3: 3, 4: 1.5, 9: 'dative' };
const WEDGE_CODE: Partial<Record<BondStereo, number>> = { wedge: 1, hollow: 1, hash: 6, wavy: 4 };
const RADICAL_CODE: Partial<Record<Radical, number>> = { singlet: 1, doublet: 2, triplet: 3 };
const CODE_RADICAL: Record<number, Radical> = { 1: 'singlet', 2: 'doublet', 3: 'triplet' };
const CHARGE_CODE: Record<number, number> = { 1: 3, 2: 2, 3: 1, 5: -1, 6: -2, 7: -3 };
const TEXT_FORMATS = new Set(['smiles', 'cxsmiles', 'molfile', 'mol', 'sdf']);
const OUT_FORMATS = new Set(['smiles', 'cxsmiles', 'molfile', 'molfile3000', 'sdf', 'inchi', 'inchikey']);
const NO_COORDS = JSON.stringify({ CX_ALL_BUT_COORDS: true });
const KEEP_H = JSON.stringify({ removeHs: false });
const KEEP_WEDGES = JSON.stringify({ useMolBlockWedging: true });

let loading: Promise<MainModule> | null = null;
let engineName = 'RDKit.js';

function rdkit(): Promise<MainModule> {
  loading ??= initRDKitModule({ locateFile: () => wasmUrl }).then((R) => {
    engineName = `RDKit.js ${R.version()} (in the window)`;
    return R;
  }).catch((e: unknown) => {
    loading = null;
    throw e;
  });
  return loading;
}

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const note = (code: string, text: string, atoms: Id[] = []): ChemWarning => (atoms.length ? { code, text, atoms } : { code, text });
const p3 = (v: number): string => String(v).padStart(3);
const coord = (v: number): string => v.toFixed(4).padStart(10);
const int = (s: string): number => Number.parseInt(s.trim(), 10) || 0;
const round = (v: number, digits: number): number => Number(v.toFixed(digits));

function freed<T>(mols: (Mol | null | undefined)[], fn: () => T): T {
  try {
    return fn();
  } finally {
    for (const m of mols) m?.delete();
  }
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const isDummy = (a: Atom): boolean => !!a.expansion || !!a.generic || !ELEMENTS.includes(a.element) || isTextLabel(a);

interface Written { block: string; atoms: Id[]; bonds: Id[]; dummies: Id[]; skipped: Id[] }

function scaleOf(frag: Fragment): number {
  const lengths: number[] = [];
  for (const b of Object.values(frag.bonds)) {
    const p = frag.atoms[b.a], q = frag.atoms[b.b];
    if (p && q) lengths.push(Math.hypot(p.x - q.x, p.y - q.y));
  }
  return (median(lengths.filter((d) => d > 1e-6)) || PAGE_BOND) / MOL_BOND;
}

function propLines(tag: string, entries: [number, number][]): string[] {
  const out: string[] = [];
  for (let i = 0; i < entries.length; i += 8) {
    const part = entries.slice(i, i + 8);
    out.push(`M  ${tag}${p3(part.length)}${part.map(([a, v]) => ` ${p3(a)} ${p3(v)}`).join('')}`);
  }
  return out;
}

function write(frag: Fragment, coords?: Record<Id, Point>, aliases = false): Written {
  const atoms = Object.keys(frag.atoms);
  if (atoms.length > MAX_ATOMS) throw new Error(`more than ${MAX_ATOMS} atoms`);
  const index = new Map(atoms.map((id, i) => [id, i + 1]));
  const k = scaleOf(frag);
  const atomLines: string[] = [];
  const chg: [number, number][] = [], iso: [number, number][] = [], rad: [number, number][] = [];
  const dummies: Id[] = [];
  const labels: string[] = [];
  atoms.forEach((id, i) => {
    const a = frag.atoms[id];
    const [x, y] = coords?.[id] ?? [a.x, a.y];
    const dummy = isDummy(a);
    if (dummy) dummies.push(id);
    const fields = [0, 0, 0, 0, 0, 0, 0, 0, a.map ?? 0, 0, 0];
    atomLines.push(`${coord(x / k)}${coord(-y / k)}${coord(0)} ${(dummy ? '*' : a.element).padEnd(3)} 0${fields.map(p3).join('')}`);
    if (dummy) {
      const label = a.label ?? a.generic;
      if (aliases && label) labels.push(`A  ${p3(i + 1)}`, label);
      return;
    }
    if (a.charge) chg.push([i + 1, a.charge]);
    if (a.isotope) iso.push([i + 1, a.isotope]);
    const r = a.radical ? RADICAL_CODE[a.radical] : undefined;
    if (r) rad.push([i + 1, r]);
  });
  const bondLines: string[] = [];
  const bonds: Id[] = [], skipped: Id[] = [];
  for (const [id, b] of Object.entries(frag.bonds)) {
    const ia = index.get(b.a), ib = index.get(b.b);
    const type = ORDER_CODE.get(b.order ?? 1);
    if (!ia || !ib || type === undefined) { skipped.push(id); continue; }
    const stereo = b.stereo ?? 'none';
    const code = type === 1 ? WEDGE_CODE[stereo] ?? 0 : type === 2 && stereo === 'either' ? 3 : 0;
    bondLines.push(`${p3(ia)}${p3(ib)}${p3(type)}${p3(code)}  0  0  0`);
    bonds.push(id);
  }
  const counts = `${p3(atoms.length)}${p3(bonds.length)}  0  0${p3(frag.chiral === 'absolute' ? 1 : 0)}  0  0  0  0  0999 V2000`;
  const block = ['', '  FormChem', '', counts, ...atomLines, ...bondLines, ...propLines('CHG', chg), ...propLines('ISO', iso), ...propLines('RAD', rad), ...labels, 'M  END', ''].join('\n');
  return { block, atoms, bonds, dummies, skipped };
}

function freshId(prefix: string, used: Set<Id>): Id {
  for (;;) {
    const id = newId(prefix);
    if (!used.has(id)) { used.add(id); return id; }
  }
}

function read(block: string, bondLength: number, origin: Point, used: Set<Id>, name?: string): Fragment {
  const lines = block.split(/\r?\n/);
  const counts = lines[3] ?? '';
  if (counts.includes('V3000')) throw new Error(`more than ${MAX_ATOMS} atoms`);
  const na = int(counts.slice(0, 3)), nb = int(counts.slice(3, 6));
  const raw: { sym: string; x: number; y: number; charge: number; map: number }[] = [];
  for (let i = 0; i < na; i++) {
    const line = lines[4 + i] ?? '';
    raw.push({ sym: line.slice(31, 34).trim(), x: Number.parseFloat(line.slice(0, 10)), y: Number.parseFloat(line.slice(10, 20)), charge: CHARGE_CODE[int(line.slice(36, 39))] ?? 0, map: int(line.slice(60, 63)) });
  }
  const rawBonds: { a: number; b: number; type: number; stereo: number }[] = [];
  for (let j = 0; j < nb; j++) {
    const line = lines[4 + na + j] ?? '';
    rawBonds.push({ a: int(line.slice(0, 3)) - 1, b: int(line.slice(3, 6)) - 1, type: int(line.slice(6, 9)), stereo: int(line.slice(9, 12)) });
  }
  const props: Record<string, Map<number, number>> = { CHG: new Map(), ISO: new Map(), RAD: new Map(), RGP: new Map() };
  const aliases = new Map<number, string>();
  for (let i = 4 + na + nb; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('M  END')) break;
    if (line.startsWith('A  ')) { aliases.set(int(line.slice(3, 6)) - 1, (lines[i + 1] ?? '').trim()); i++; continue; }
    const tag = line.slice(3, 6);
    const map = line.startsWith('M  ') ? props[tag] : undefined;
    if (!map) continue;
    const n = int(line.slice(6, 9));
    for (let e = 0; e < n; e++) {
      const at = 9 + 8 * e;
      map.set(int(line.slice(at + 1, at + 4)) - 1, int(line.slice(at + 5, at + 8)));
    }
  }
  const lengths = rawBonds.map((b) => (raw[b.a] && raw[b.b] ? Math.hypot(raw[b.a].x - raw[b.b].x, raw[b.a].y - raw[b.b].y) : 0)).filter((d) => d > 1e-6);
  const k = bondLength / (median(lengths) || MOL_BOND);
  const xs = raw.map((a) => a.x * k), ys = raw.map((a) => -a.y * k);
  const dx = origin[0] - (xs.length ? Math.min(...xs) : 0), dy = origin[1] - (ys.length ? Math.min(...ys) : 0);
  const frag: Fragment = { id: freshId('f', used), kind: 'fragment', atoms: {}, bonds: {} };
  if (name) frag.name = name;
  const ids: Id[] = [];
  raw.forEach((r, i) => {
    const id = freshId('a', used);
    ids.push(id);
    const atom: Atom = { id, element: ELEMENTS.includes(r.sym) ? r.sym : r.sym === 'R#' ? 'R#' : '*', x: round(xs[i] + dx, 3), y: round(ys[i] + dy, 3) };
    const charge = props.CHG.get(i) ?? r.charge;
    if (charge) atom.charge = charge;
    const isotope = props.ISO.get(i);
    if (isotope) atom.isotope = isotope;
    const radical = CODE_RADICAL[props.RAD.get(i) ?? 0];
    if (radical) atom.radical = radical;
    const rgroup = props.RGP.get(i);
    if (atom.element === 'R#') atom.rgroup = Math.max(1, Math.min(32, rgroup ?? 1));
    const alias = aliases.get(i);
    if (alias) atom.label = alias;
    if (alias && isTextLabel(atom)) atom.data = { alias };
    if (r.map) atom.map = r.map;
    frag.atoms[id] = atom;
  });
  for (const b of rawBonds) {
    if (!ids[b.a] || !ids[b.b]) continue;
    const id = freshId('b', used);
    const order = CODE_ORDER[b.type] ?? 1;
    const bond: Fragment['bonds'][string] = { id, a: ids[b.a], b: ids[b.b], order };
    const stereo: BondStereo | undefined = order === 1 ? ({ 1: 'wedge', 6: 'hash', 4: 'wavy' } as Record<number, BondStereo>)[b.stereo] : order === 2 && b.stereo === 3 ? 'either' : undefined;
    if (stereo) bond.stereo = stereo;
    frag.bonds[id] = bond;
  }
  if (int(counts.slice(12, 15)) === 1) frag.chiral = 'absolute';
  return frag;
}

function molOf(R: MainModule, w: Written): Mol | null {
  const m = R.get_mol(w.block, KEEP_H);
  if (m && m.is_valid()) return m;
  m?.delete();
  return null;
}

function bareOf(R: MainModule, m: Mol): Mol | null {
  const bare = R.get_mol(m.remove_hs());
  if (bare && bare.is_valid()) return bare;
  bare?.delete();
  return null;
}

interface MolJson { atoms: Rec[]; bonds: Rec[]; extensions: Rec[]; defaults: { impHs: number } }

function jsonOf(m: Mol): MolJson {
  const raw = JSON.parse(m.get_json()) as Rec;
  const mol = (Array.isArray(raw.molecules) && isRec(raw.molecules[0]) ? raw.molecules[0] : {}) as Rec;
  const defaults = isRec(raw.defaults) && isRec(raw.defaults.atom) ? raw.defaults.atom : {};
  const list = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);
  return { atoms: list(mol.atoms), bonds: list(mol.bonds), extensions: list(mol.extensions), defaults: { impHs: typeof defaults.impHs === 'number' ? defaults.impHs : 0 } };
}

function representation(j: MolJson): Rec {
  return j.extensions.find((e) => e.name === 'rdkitRepresentation') ?? {};
}

function cipOf(m: Mol, w: Written, frag: Fragment): Record<Id, string> {
  const out: Record<Id, string> = {};
  const tags = JSON.parse(m.get_stereo_tags()) as { CIP_atoms?: [number, string][]; CIP_bonds?: [number, number, string][] };
  for (const [i, code] of tags.CIP_atoms ?? []) if (w.atoms[i]) out[w.atoms[i]] = code.replace(/[()]/g, '');
  for (const [i, j, code] of tags.CIP_bonds ?? []) {
    const a = w.atoms[i], b = w.atoms[j];
    const bid = w.bonds.find((id) => { const bd = frag.bonds[id]; return (bd.a === a && bd.b === b) || (bd.a === b && bd.b === a); });
    if (bid) out[bid] = code.replace(/[()]/g, '');
  }
  return out;
}

const weights = new Map<string, { average: number; mono: number }>();

function elementWeight(R: MainModule, el: string): { average: number; mono: number } {
  let w = weights.get(el);
  if (!w) {
    const m = R.get_mol(`[${el}]`);
    const d = m ? JSON.parse(m.get_descriptors()) as Rec : {};
    m?.delete();
    w = { average: typeof d.amw === 'number' ? d.amw : 0, mono: typeof d.exactmw === 'number' ? d.exactmw : 0 };
    weights.set(el, w);
  }
  return w;
}

function masses(R: MainModule, frag: Fragment, expansions: Record<Id, Expansion> | undefined, implicit: Record<Id, number>) {
  const fc = fragmentCounts(frag, { expansions, derived: { doc: '', rev: 0, fragments: { [frag.id]: { rev: 0, implicit_h: implicit } } } });
  let average = 0, mono = 0;
  const parts: Record<string, number> = {};
  for (const [el, n] of Object.entries(fc.counts)) {
    const w = elementWeight(R, el);
    average += w.average * n;
    mono += w.mono * n;
    parts[el] = w.average * n;
  }
  mono -= fc.charge * ELECTRON;
  const elemental: Record<string, number> = {};
  if (average > 0) for (const el of Object.keys(parts)) elemental[el] = round((parts[el] / average) * 100, 2);
  return { formula: hillFormula(fc), average, mono, charge: fc.charge, elemental };
}

function valenceErrors(frag: Fragment): ValenceError[] {
  const out: ValenceError[] = [];
  for (const id of Object.keys(frag.atoms)) {
    const v = valenceState(frag, id);
    if (v.error) out.push({ atom: id, valence: v.explicit + v.radical, allowed: [...(v.allowed ?? [])] });
  }
  return out;
}

function compute(R: MainModule, frag: Fragment, expansions?: Record<Id, Expansion>): Omit<DerivedFragment, 'rev'> {
  const errors = valenceErrors(frag);
  const empty = { smiles: '', cxsmiles: '', inchi: '', inchikey: '', formula: '', mw: 0, exact_mass: 0, elemental_analysis: {}, implicit_h: {}, valence_errors: errors, aromatic_rings: [], cip: {}, warnings: [] as ChemWarning[] };
  if (!Object.keys(frag.atoms).length) return empty;
  const w = write(frag);
  const m = molOf(R, w);
  if (!m) return { ...empty, warnings: [note('engine_error', `${engineName} could not read this fragment; check its valences and charges.`, errors.map((e) => e.atom))] };
  const bare = bareOf(R, m);
  return freed([m, bare], () => {
    const j = jsonOf(m);
    const implicit: Record<Id, number> = {};
    j.atoms.forEach((a, i) => {
      const id = w.atoms[i];
      if (id && !w.dummies.includes(id)) implicit[id] = typeof a.impHs === 'number' ? a.impHs : j.defaults.impHs;
    });
    const rep = representation(j);
    const aromatic = new Set(Array.isArray(rep.aromaticAtoms) ? rep.aromaticAtoms as number[] : []);
    const rings = (Array.isArray(rep.atomRings) ? rep.atomRings as number[][] : []).filter((r) => r.every((i) => aromatic.has(i))).map((r) => r.map((i) => w.atoms[i]));
    const mass = masses(R, frag, expansions, implicit);
    const inchi = bare && !w.dummies.length ? bare.get_inchi() : '';
    const warnings: ChemWarning[] = [];
    if (w.dummies.length) warnings.push(note('incomplete', `${w.dummies.length} label(s), abbreviation(s) or R-group(s) are written as * in the SMILES and leave no InChI.`, w.dummies));
    if (w.skipped.length) warnings.push(note('unsupported_bond', `${w.skipped.length} bond(s) of an order ${engineName} does not read are left out.`));
    const out: Omit<DerivedFragment, 'rev'> = {
      smiles: bare?.get_smiles() ?? '',
      cxsmiles: bare?.get_cxsmiles(NO_COORDS) ?? '',
      inchi,
      inchikey: inchi ? R.get_inchikey_for_inchi(inchi) : '',
      formula: mass.formula,
      mw: round(mass.average, 4),
      exact_mass: round(mass.mono, 6),
      elemental_analysis: mass.elemental,
      implicit_h: implicit,
      valence_errors: errors,
      aromatic_rings: rings,
      cip: cipOf(m, w, frag),
      warnings,
    };
    if (mass.charge) out.mz = round(mass.mono / Math.abs(mass.charge), 6);
    return out;
  });
}

const derivedCache = new Map<string, Omit<DerivedFragment, 'rev'>>();

function cached(R: MainModule, frag: Fragment, expansions?: Record<Id, Expansion>): Omit<DerivedFragment, 'rev'> {
  const used = new Set(Object.values(frag.atoms).map((a) => a.expansion).filter((e): e is Id => !!e));
  const key = JSON.stringify([frag.atoms, frag.bonds, frag.chiral ?? null, [...used].map((e) => expansions?.[e] ?? null)]);
  let hit = derivedCache.get(key);
  if (hit) derivedCache.delete(key);
  else hit = compute(R, frag, expansions);
  derivedCache.set(key, hit);
  if (derivedCache.size > CACHE) derivedCache.delete(derivedCache.keys().next().value as string);
  return structuredClone(hit);
}

export async function fillDerived(doc: FormChemDocument, d: Derived): Promise<Derived> {
  const R = await rdkit();
  const fragments: Derived['fragments'] = {};
  for (const [fid, given] of Object.entries(d.fragments)) {
    const frag = doc.objects[fid];
    if (frag?.kind !== 'fragment') { fragments[fid] = given; continue; }
    try {
      fragments[fid] = { ...given, ...cached(R, frag as Fragment, doc.expansions), rev: given.rev ?? d.rev };
    } catch {
      fragments[fid] = given;
    }
  }
  return { ...d, fragments };
}

function detect(text: string): string {
  const head = text.trimStart().slice(0, 4096);
  if (head.startsWith('$')) return 'other';
  if (text.includes('$$$$') || text.split('M  END').length > 2) return 'sdf';
  if (text.includes('M  END') || head.includes('V2000') || head.includes('V3000')) return 'molfile';
  if (head.startsWith('<') || head.startsWith('InChI=') || head.startsWith('>')) return 'other';
  return 'smiles';
}

function smilesLines(text: string): { smiles: string; name: string }[] {
  const out: { smiles: string; name: string }[] = [];
  for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const m = /^(\S+)(\s+\|[^|]*\|)?\s*(.*)$/.exec(line);
    if (m) out.push({ smiles: m[1] + (m[2] ?? ''), name: m[3] ?? '' });
  }
  return out;
}

function placed(m: Mol, molfile: boolean, row: { x: number; y: number; length: number; used: Set<Id> }, name: string): Fragment {
  const fresh = !m.has_coords() || m.has_coords() === 3;
  if (fresh) {
    m.set_new_coords();
    m.straighten_depiction();
  }
  const block = molfile && !fresh ? m.get_molblock(KEEP_WEDGES) : m.get_molblock();
  const frag = read(block, row.length, [row.x, row.y], row.used, name || undefined);
  const xs = Object.values(frag.atoms).map((a) => a.x);
  row.x = (xs.length ? Math.max(...xs) : row.x) + 2 * row.length;
  return frag;
}

function parse(R: MainModule, body: Rec): Rec | undefined {
  if (typeof body.base64 === 'string' && body.base64) return undefined;
  const text = typeof body.text === 'string' ? body.text : '';
  if (!text.trim()) return undefined;
  const asked = typeof body.format === 'string' ? body.format : null;
  if (asked && !TEXT_FORMATS.has(asked)) return undefined;
  const format = asked === 'mol' ? 'molfile' : asked ?? detect(text);
  if (format === 'other') return undefined;
  const length = typeof body.bond_length === 'number' && body.bond_length > 0 ? body.bond_length : PAGE_BOND;
  const origin = Array.isArray(body.origin) && body.origin.length === 2 && body.origin.every((v) => typeof v === 'number') ? body.origin as Point : ORIGIN;
  const row = { x: origin[0], y: origin[1], length, used: new Set<Id>() };
  const fragments: Fragment[] = [];
  const warnings: ChemWarning[] = [];
  const molfile = format === 'molfile' || format === 'sdf';
  const records = molfile
    ? (format === 'sdf' ? text.split(/^\$\$\$\$\s*$/m) : [text]).filter((r) => r.includes('M  END')).map((r) => ({ input: r.slice(0, r.indexOf('M  END') + 6), name: r.replace(/^\r?\n/, '').split(/\r?\n/)[0]?.trim() ?? '' }))
    : smilesLines(text).map((l) => ({ input: l.smiles, name: l.name }));
  if (!molfile && records.some((r) => r.input.includes('>'))) return undefined;
  let generated = 0;
  records.forEach((r, n) => {
    const m = molfile ? R.get_mol(r.input, KEEP_H) : R.get_mol(r.input);
    if (!m || !m.is_valid()) {
      m?.delete();
      warnings.push(note('parse_failed', `${molfile ? `record ${n + 1}` : `line ${n + 1}`}: ${engineName} could not read it.`));
      return;
    }
    freed([m], () => {
      if (!m.has_coords() && m.get_num_atoms() > 1) generated++;
      fragments.push(placed(m, molfile, row, r.name));
    });
  });
  if (generated) warnings.push(note('coordinates_generated', `${generated} structure${generated > 1 ? 's' : ''} got a generated 2D layout (SMILES has no coordinates).`));
  return { format: format === 'smiles' && records.some((r) => r.input.includes('|')) ? 'cxsmiles' : format, fragments, warnings, engine: engineName };
}

function fragmentOf(v: unknown, fallbackId = 'f'): Fragment | null {
  if (!isRec(v) || !isRec(v.atoms) || !isRec(v.bonds)) return null;
  return { ...(v as unknown as Fragment), id: typeof v.id === 'string' ? v.id : fallbackId, kind: 'fragment' };
}

function expansionsOf(body: Rec): Record<Id, Expansion> | undefined {
  return isRec(body.expansions) ? body.expansions as Record<Id, Expansion> : undefined;
}

function textOf(R: MainModule, frag: Fragment, to: string): { text: string; warnings: ChemWarning[] } {
  const w = write(frag, undefined, to === 'molfile');
  const m = molOf(R, w);
  if (!m) throw new Error(`${engineName} could not read this structure; check its valences and charges.`);
  const bare = bareOf(R, m);
  return freed([m, bare], () => {
    const warnings: ChemWarning[] = w.dummies.length ? [note('incomplete', `${w.dummies.length} label(s) or R-group(s) are written as *.`, w.dummies)] : [];
    if (to === 'molfile') return { text: m.get_molblock(KEEP_WEDGES), warnings };
    if (to === 'molfile3000') return { text: m.get_v3Kmolblock(KEEP_WEDGES), warnings };
    if (!bare) throw new Error(`${engineName} could not read this structure.`);
    if (to === 'smiles') return { text: bare.get_smiles(), warnings };
    if (to === 'cxsmiles') return { text: bare.get_cxsmiles(NO_COORDS), warnings };
    const inchi = w.dummies.length ? '' : bare.get_inchi();
    if (!inchi) throw new Error('This structure has no InChI.');
    return { text: to === 'inchikey' ? R.get_inchikey_for_inchi(inchi) : inchi, warnings };
  });
}

function merged(list: Fragment[]): Fragment {
  const out: Fragment = { id: 'fmerged', kind: 'fragment', atoms: {}, bonds: {} };
  for (const f of list) {
    Object.assign(out.atoms, f.atoms);
    Object.assign(out.bonds, f.bonds);
    if (f.chiral === 'absolute') out.chiral = 'absolute';
  }
  return out;
}

function exportText(R: MainModule, body: Rec): Rec | undefined {
  const format = typeof body.format === 'string' ? body.format : '';
  if (!OUT_FORMATS.has(format)) return undefined;
  if (Array.isArray(body.reactions) && body.reactions.some((r) => isRec(r) && Array.isArray(r.steps) && r.steps.length)) return undefined;
  const given = Array.isArray(body.fragments) ? body.fragments : isRec(body.fragments) ? Object.values(body.fragments) : [];
  const frags = given.map((f) => fragmentOf(f)).filter((f): f is Fragment => !!f && Object.keys(f.atoms).length > 0);
  if (!frags.length) return undefined;
  const outs = format === 'sdf' ? frags.map((f) => textOf(R, f, 'molfile')) : [textOf(R, merged(frags), format)];
  const report = outs.flatMap((o) => o.warnings).map((w) => ({ ...w, count: w.atoms?.length ?? 1, severity: 'warn' }));
  return { format, text: outs.map((o) => (format === 'sdf' ? `${o.text}$$$$\n` : o.text)).join(''), report };
}

function convert(R: MainModule, body: Rec): Rec | undefined {
  const frag = fragmentOf(body.fragment);
  const to = typeof body.to === 'string' ? body.to : '';
  if (!frag || !OUT_FORMATS.has(to) || to === 'sdf') return undefined;
  const out = textOf(R, frag, to);
  return { to, text: out.text, warnings: out.warnings, engine: engineName };
}

function fit(moving: Point[], fixed: Point[]): (p: Point) => Point {
  const n = moving.length;
  const cm: Point = [moving.reduce((s, p) => s + p[0], 0) / n, moving.reduce((s, p) => s + p[1], 0) / n];
  const cf: Point = [fixed.reduce((s, p) => s + p[0], 0) / n, fixed.reduce((s, p) => s + p[1], 0) / n];
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    const ax = moving[i][0] - cm[0], ay = moving[i][1] - cm[1], bx = fixed[i][0] - cf[0], by = fixed[i][1] - cf[1];
    sxx += ax * bx + ay * by;
    sxy += ax * by - ay * bx;
  }
  const t = n > 1 ? Math.atan2(sxy, sxx) : 0;
  const c = Math.cos(t), s = Math.sin(t);
  return ([x, y]) => [cf[0] + c * (x - cm[0]) - s * (y - cm[1]), cf[1] + s * (x - cm[0]) + c * (y - cm[1])];
}

function layout(R: MainModule, body: Rec): Rec | undefined {
  const frag = fragmentOf(body.fragment);
  if (!frag) return undefined;
  const length = typeof body.bond_length === 'number' && body.bond_length > 0 ? body.bond_length : PAGE_BOND;
  const only = Array.isArray(body.ids) ? new Set(body.ids.filter((v): v is Id => typeof v === 'string')) : null;
  const w = write(frag);
  const m = molOf(R, w);
  if (!m) throw new Error(`${engineName} could not read this structure; check its valences and charges.`);
  const before = freed([m], () => {
    const cip = cipOf(m, w, frag);
    m.set_new_coords();
    m.straighten_depiction();
    const conf = JSON.parse(m.get_json()) as { molecules?: { conformers?: { coords?: number[][] }[] }[] };
    const pts = conf.molecules?.[0]?.conformers?.[0]?.coords ?? [];
    return { cip, pts: pts.map(([x, y]) => [x * (length / MOL_BOND), -y * (length / MOL_BOND)] as Point) };
  });
  const ids = w.atoms;
  const anchor = ids.map((id, i) => i).filter((i) => !only || !only.has(ids[i]));
  const use = anchor.length ? anchor : ids.map((_, i) => i);
  const place = fit(use.map((i) => before.pts[i]), use.map((i) => [frag.atoms[ids[i]].x, frag.atoms[ids[i]].y] as Point));
  const coords: Record<Id, Point> = {};
  ids.forEach((id, i) => {
    if (only && !only.has(id)) return;
    const [x, y] = place(before.pts[i]);
    coords[id] = [round(x, 3), round(y, 3)];
  });
  const stereo: Record<Id, string> = {};
  const warnings: ChemWarning[] = [];
  if (Object.values(frag.bonds).some((b) => (b.stereo ?? 'none') !== 'none')) {
    const moved = write(frag, coords);
    const m2 = molOf(R, moved);
    const after = m2 ? freed([m2], () => cipOf(m2, moved, frag)) : {};
    const swap: Partial<Record<BondStereo, BondStereo>> = { wedge: 'hash', hollow: 'hash', hash: 'wedge' };
    for (const b of Object.values(frag.bonds)) {
      const flip = b.stereo ? swap[b.stereo] : undefined;
      const c0 = before.cip[b.a], c1 = after[b.a];
      if (flip && c0 && c1 && (c0 === 'R' || c0 === 'S') && c0 !== c1) stereo[b.id] = flip;
    }
    for (const [id, code] of Object.entries(before.cip)) {
      if (frag.bonds[id] && (code === 'E' || code === 'Z') && after[id] !== code) warnings.push({ code: 'stereo_changed', text: "The new layout changes this double bond's E/Z configuration.", bonds: [id] });
    }
  }
  return { coords, stereo, warnings, engine: engineName };
}

function descriptorRows(R: MainModule, frag: Fragment, expansions?: Record<Id, Expansion>): Rec {
  const w = write(frag);
  const m = molOf(R, w);
  if (!m) throw new Error(`${engineName} could not read this structure; check its valences and charges.`);
  const bare = bareOf(R, m);
  return freed([m, bare], () => {
    const d = JSON.parse((bare ?? m).get_descriptors()) as Record<string, number>;
    const derived = cached(R, frag, expansions);
    const j = jsonOf(m);
    const charge = j.atoms.reduce((s, a) => s + (typeof a.chg === 'number' ? a.chg : 0), 0);
    const parent = new Map<number, number>();
    const root = (i: number): number => { while (parent.has(i) && parent.get(i) !== i) i = parent.get(i)!; return i; };
    j.atoms.forEach((_, i) => parent.set(i, i));
    for (const b of j.bonds) if (Array.isArray(b.atoms)) parent.set(root(b.atoms[0] as number), root(b.atoms[1] as number));
    const pieces = new Set(j.atoms.map((_, i) => root(i))).size;
    const values: Record<string, number | string | null> = {
      formula: derived.formula ?? '', mw: round(derived.mw ?? 0, 2), exact_mass: round(derived.exact_mass ?? 0, 4),
      clogp: round(d.CrippenClogP, 2), mr: round(d.CrippenMR, 2), tpsa: round(d.tpsa, 2), tpsa_sp: null,
      hbd: d.lipinskiHBD, hba: d.lipinskiHBA, hbd_refined: d.NumHBD, hba_refined: d.NumHBA, rotatable_bonds: d.NumRotatableBonds,
      heavy_atoms: d.NumHeavyAtoms, total_atoms: d.NumAtoms, rings: d.NumRings, aromatic_rings: d.NumAromaticRings, fraction_csp3: round(d.FractionCSP3, 3),
      formal_charge: charge, stereocentres: d.NumAtomStereoCenters, undefined_stereocentres: d.NumUnspecifiedAtomStereoCenters, pieces,
    };
    const via = (call: string): string => `${engineName}: ${call}`;
    const rows = [
      ['formula', 'Formula', '', via('formula from the drawn atoms (Hill order)'), 'Hill order with charge'],
      ['mw', 'Molecular weight', 'g/mol', via("RDKit's atomic weights"), 'RDKit atomic weights, two decimals'],
      ['exact_mass', 'Exact mass', 'Da', via('most abundant isotopes'), 'monoisotopic, electron mass removed per charge'],
      ['clogp', 'cLogP', '', via('CrippenClogP'), 'Wildman and Crippen 1999 atom contributions; typical error 0.5 to 0.7 log units'],
      ['mr', 'Molar refractivity', 'cm3/mol', via('CrippenMR'), 'Wildman and Crippen 1999 atom contributions'],
      ['tpsa', 'TPSA', 'A2', via('tpsa'), 'Ertl 2000 fragment contributions, N and O only'],
      ['tpsa_sp', 'TPSA with S and P', 'A2', via('not in RDKit.js'), 'not computed in the window'],
      ['hbd', 'H-bond donors', '', via('lipinskiHBD'), 'Lipinski: N-H and O-H'],
      ['hba', 'H-bond acceptors', '', via('lipinskiHBA'), 'Lipinski: every N and O'],
      ['hbd_refined', 'H-bond donors (refined)', '', via('NumHBD'), 'pattern rules'],
      ['hba_refined', 'H-bond acceptors (refined)', '', via('NumHBA'), 'pattern rules, no amide N or nitro O'],
      ['rotatable_bonds', 'Rotatable bonds', '', via('NumRotatableBonds'), "RDKit's default rotatable bond rule"],
      ['heavy_atoms', 'Heavy atoms', '', via('NumHeavyAtoms'), 'atoms other than hydrogen'],
      ['rings', 'Rings', '', via('NumRings'), 'smallest set of smallest rings'],
      ['aromatic_rings', 'Aromatic rings', '', via('NumAromaticRings'), 'RDKit default aromaticity model'],
      ['fraction_csp3', 'Fraction Csp3', '', via('FractionCSP3'), 'sp3 carbons over all carbons'],
      ['formal_charge', 'Formal charge', '', via('sum of formal charges'), 'sum of formal charges'],
      ['stereocentres', 'Stereocentres', '', via('NumAtomStereoCenters'), 'tetrahedral centres, defined and undefined'],
      ['undefined_stereocentres', 'Undefined stereocentres', '', via('NumUnspecifiedAtomStereoCenters'), 'centres without a configuration'],
      ['pieces', 'Pieces', '', via('connected components'), 'disconnected components'],
    ].map(([key, label, unit, method, n]) => ({ key, label, value: values[key] ?? null, unit, method, note: n }));
    const num = (k: string): number | null => (typeof values[k] === 'number' ? values[k] as number : null);
    const rule = (list: [string, number][], name: string, method: string, allowed: number) => {
      const r = list.map(([key, limit]) => ({ key, value: num(key), limit, ok: num(key) !== null && (num(key) as number) <= limit }));
      const bad = r.filter((x) => !x.ok).length;
      return { name, method, rules: r, violations: bad, pass: bad <= allowed };
    };
    const ghose = [['mw', 160, 480], ['clogp', -0.4, 5.6], ['mr', 40, 130], ['total_atoms', 20, 70]].map(([key, lo, hi]) => {
      const v = num(key as string);
      return { key, value: v, min: lo, max: hi, ok: v !== null && v >= (lo as number) && v <= (hi as number) };
    });
    const ghoseBad = ghose.filter((x) => !x.ok).length;
    const warnings: ChemWarning[] = w.dummies.length ? [note('incomplete', `${w.dummies.length} label(s) or R-group(s) are not counted; descriptors treat them as dummy atoms.`, w.dummies)] : [];
    return {
      rows, values,
      lipinski: rule([['mw', 500], ['clogp', 5], ['hbd', 5], ['hba', 10]], 'Lipinski', 'Lipinski rule of five: MW <= 500, cLogP <= 5, HBD <= 5, HBA <= 10; one violation allowed', 1),
      veber: rule([['rotatable_bonds', 10], ['tpsa', 140]], 'Veber', 'Veber: rotatable bonds <= 10, TPSA <= 140', 0),
      ghose: { name: 'Ghose', method: 'Ghose 1999 qualifying range: MW 160 to 480, cLogP -0.4 to 5.6, molar refractivity 40 to 130, 20 to 70 atoms counting hydrogens', rules: ghose, violations: ghoseBad, pass: ghoseBad === 0 },
      elemental_analysis: derived.elemental_analysis ?? {},
      excluded: w.dummies,
      engine: engineName,
      warnings,
    };
  });
}

function properties(R: MainModule, body: Rec): Rec | undefined {
  const frag = fragmentOf(body.fragment);
  if (!frag) return undefined;
  const expansions = expansionsOf(body);
  const out: Record<Id, Rec> = {};
  const all = [frag, ...(isRec(body.members) ? Object.values(body.members).map((m) => fragmentOf(m)).filter((m): m is Fragment => !!m) : [])];
  for (const f of all) {
    try {
      out[f.id] = descriptorRows(R, f, expansions);
    } catch (e) {
      out[f.id] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  return { fragments: out, engine: engineName };
}

function substructure(R: MainModule, body: Rec): Rec | undefined {
  if (body.doc !== undefined || !isRec(body.fragments)) return undefined;
  const smarts = typeof body.smarts === 'string' ? body.smarts.trim() : null;
  const pattern = smarts ? null : fragmentOf(body.query, 'query');
  if (!smarts && !pattern) return undefined;
  const limit = typeof body.max_hits === 'number' && body.max_hits > 0 ? Math.min(body.max_hits, 100000) : MAX_HITS;
  const qw = pattern ? write(pattern) : null;
  const q = smarts ? R.get_qmol(smarts) : molOf(R, qw!);
  if (!q || !q.is_valid()) {
    q?.delete();
    throw new Error(smarts ? 'The SMARTS could not be read.' : `${engineName} could not read the query structure.`);
  }
  return freed([q], () => {
    const hits: Rec[] = [];
    const byObject: Record<Id, number> = {};
    let truncated = false;
    const details = JSON.stringify({ useChirality: body.chirality === true, maxMatches: limit + 1 });
    for (const [fid, raw] of Object.entries(body.fragments as Rec)) {
      const frag = fragmentOf(isRec(raw) ? { id: fid, ...raw } : raw, fid);
      if (!frag || !Object.keys(frag.atoms).length) continue;
      const w = write(frag);
      const m = molOf(R, w);
      if (!m) continue;
      freed([m], () => {
        const found = JSON.parse(m.get_substruct_matches(q, details)) as unknown;
        for (const hit of Array.isArray(found) ? found : []) {
          if (hits.length >= limit) { truncated = true; break; }
          const atoms = (hit.atoms as number[]).map((i) => w.atoms[i]);
          const map: Record<Id, Id> = {};
          if (qw) atoms.forEach((tid, i) => { if (qw.atoms[i]) map[qw.atoms[i]] = tid; });
          hits.push({ object: fid, atoms, bonds: (hit.bonds as number[]).map((i) => w.bonds[i]).filter(Boolean), map });
          byObject[fid] = (byObject[fid] ?? 0) + 1;
        }
      });
    }
    return { hits, count: hits.length, by_object: byObject, truncated, warnings: [], engine: engineName };
  });
}

function derive(R: MainModule, body: Rec): Rec | undefined {
  const frag = fragmentOf(body.fragment);
  if (!frag) return undefined;
  return { ...cached(R, frag, expansionsOf(body)), rev: typeof body.rev === 'number' ? body.rev : 0 };
}

const ROUTES: Record<string, (R: MainModule, body: Rec) => Rec | undefined> = {
  '/api/chem/parse': parse,
  '/api/chem/derive': derive,
  '/api/chem/convert': convert,
  '/api/chem/export': exportText,
  '/api/chem/layout': layout,
  '/api/analysis/properties': properties,
  '/api/analysis/substructure': substructure,
};

export async function answer<T>(url: string, body: unknown, engine: () => Promise<T>, fail: (message: string) => Error): Promise<T> {
  const route = ROUTES[url];
  if (!route || !isRec(body)) return engine();
  let R: MainModule;
  try {
    R = await rdkit();
  } catch {
    return engine();
  }
  let out: Rec | undefined;
  try {
    out = route(R, body);
  } catch (e) {
    throw fail(e instanceof Error ? e.message : String(e));
  }
  return out === undefined ? engine() : out as T;
}
