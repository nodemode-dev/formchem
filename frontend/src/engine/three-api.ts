import { get, post, request, upload } from '../io/api';
import { live } from '../io/live';
import { docUrl } from './client';
import type { DocumentClient } from './client-api';
import type { Id, Model3dObject } from './model';
import type { Transaction } from './ops';

export type ForceField = 'MMFF94' | 'MMFF94s' | 'UFF';
export const FORCE_FIELDS: readonly ForceField[] = ['MMFF94', 'MMFF94s', 'UFF'];
export type MolFormat = 'mol' | 'mol3000' | 'sdf' | 'pdb' | 'xyz';
export type StructureFormat = 'pdb' | 'cif' | 'sdf' | 'mol';
export type ChargeKind = 'gasteiger' | 'mmff';

export interface Warning3d { code?: string; text: string; atoms?: string[] }
export interface Changed3d { changed: boolean; tx: Transaction | null; rev: number }

export interface ConformerInfo {
  id: Id;
  energy: number | null;
  relative: number | null;
  method: string;
  converged: boolean | null;
  rmsd: number | null;
  population: number | null;
}

export interface MinimiseReport {
  method: string;
  asked: string;
  fallback: string | null;
  before: number | null;
  after: number | null;
  gradient: number | null;
  iterations: number | null;
  converged: boolean | null;
  built: boolean;
}

export interface BuildAnswer extends Changed3d { conformer: ConformerInfo | null; minimise: MinimiseReport | null; method: string; engine: string; warnings: Warning3d[] }
export interface ConformersAnswer extends Changed3d { conformers: ConformerInfo[]; active: Id | null; embedded: number | null; kept: number | null; method: string; engine: string; warnings: Warning3d[] }
export interface EnergyTerm { key: string; label: string; energy: number }
export interface EnergyTerms { method: string; engine: string; unit: string; total: number | null; sum: number | null; terms: EnergyTerm[]; note: string | null }
export interface Constraint3d { kind: 'distance' | 'angle' | 'dihedral'; atoms: string[]; value: number; measured?: number }
export interface MinimiseAnswer extends Changed3d { conformer: ConformerInfo | null; report: MinimiseReport | null; engine: string; warnings: Warning3d[]; terms: EnergyTerms | null; constraints: Constraint3d[]; frozen: number }
export interface MinimiseOpts { conformer?: Id; method?: ForceField; only?: string[]; fixed?: string[]; constraints?: Constraint3d[]; max_iters?: number; gradient?: number }

export interface ScanPoint { angle: number; measured: number | null; energy: number; relative: number; converged: boolean | null }
export interface ScanAnswer extends Changed3d { points: ScanPoint[]; minimum: { angle: number; energy: number } | null; maximum: { angle: number; energy: number } | null; method: string; engine: string; warnings: Warning3d[]; relaxed: boolean; csv: string }

export interface SurfaceMetric { area: number; volume: number }
export interface SurfaceMetrics { vdw: SurfaceMetric; sas: SurfaceMetric; ses: SurfaceMetric; probe: number; resolution: string; solvent: string | null; radii: string; method: string; engine: string }
export interface Solvent { key: string; name: string; probe: number }
export interface RectifyAnswer extends Changed3d { before: number; after: number; rmsd: number; method: string; engine: string; warnings: Warning3d[] }
export interface RotateAnswer extends Changed3d { turned: number; dihedral: number | null; energy: number | null; moved: number; method: string; engine: string }
export interface CrystalAnswer { text: string; cells: number[]; molecules: number; z: number | null; group: string; operations: number; parts: number[]; disordered: number; method: string; warnings: Warning3d[] }
export interface VariantAnswer { text: string; altlocs: string[]; altloc: string | null; assemblies: { id: string; chains: string[]; copies: number }[]; assembly: string; models: number }

export interface MeasureAnswer { kind: 'distance' | 'angle' | 'dihedral'; value: number; unit: string; atoms: string[]; conformer: Id | null; method: string }

export interface ChargesAnswer { kind: string; method: string; engine: string; charges: Record<string, number>; h: Record<string, number[]>; range: [number, number]; label: string; warnings: Warning3d[] }

export interface BlockAtom { id: string; parent?: string }
export interface MolblockAnswer { format: string; text: string; conformer: Id | null; energy: number | null; method: string; atoms: BlockAtom[] }

export interface LigandInfo { het: string; chain: string; resseq: number; name: string; atoms: number; key: string }
export interface ChainInfo { id: string; residues: number; polymer: string; sequence: string }
export interface StructureSummary { models: number; atoms: number; residues: number; chains: ChainInfo[]; ligands: LigandInfo[]; waters: number; warnings: Warning3d[] }
export interface ParseAnswer { format: string; name: string; title: string; idCode: string; summary: StructureSummary }
export interface OpenAnswer extends Changed3d { media: Id | null; format: string; summary: StructureSummary | null; object: Model3dObject | null }
export interface LigandAnswer extends Changed3d { fragment: Id | null; ligand: LigandInfo | null; bonds: string; smiles: string; engine: string; warnings: Warning3d[] }
export interface FileAnswer { format: string; text: string; filename: string; count: number; conformer: string | null }

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const seg = encodeURIComponent;

const base = (doc: Id, tail: string): string => docUrl(doc, `3d/${tail}`);
const withClient = (body: Rec): Rec => (live.clientId ? { ...body, client: live.clientId } : body);

function warning(w: unknown): Warning3d | null {
  if (typeof w === 'string') return w ? { text: w } : null;
  if (!isRec(w)) return null;
  const text = str(w.text, str(w.code));
  return text ? { code: str(w.code) || undefined, text, atoms: list(w.atoms).map(String) } : null;
}

const warnings = (v: unknown): Warning3d[] => list(v).map(warning).filter((w): w is Warning3d => w !== null);

function changed(r: Rec): Changed3d {
  return { changed: r.changed === true, tx: isRec(r.tx) ? (r.tx as unknown as Transaction) : null, rev: num(r.rev) ?? -1 };
}

function conformer(v: unknown): ConformerInfo | null {
  if (!isRec(v) || typeof v.id !== 'string') return null;
  return {
    id: v.id,
    energy: num(v.energy),
    relative: num(v.relative),
    method: str(v.method),
    converged: bool(v.converged),
    rmsd: num(v.rmsd_to_lowest),
    population: num(v.population),
  };
}

function minimiseReport(v: unknown): MinimiseReport | null {
  if (!isRec(v)) return null;
  return {
    method: str(v.method),
    asked: str(v.asked),
    fallback: typeof v.fallback === 'string' ? v.fallback : null,
    before: num(v.energy_before),
    after: num(v.energy_after),
    gradient: num(v.rms_gradient),
    iterations: num(v.iterations),
    converged: bool(v.converged),
    built: v.built === true,
  };
}

function energyTerms(v: Rec): EnergyTerms {
  return {
    method: str(v.method), engine: str(v.engine), unit: str(v.unit, 'kcal/mol'), total: num(v.total), sum: num(v.sum),
    terms: list(v.terms).filter(isRec).map((x) => ({ key: str(x.key), label: str(x.label), energy: num(x.energy) ?? 0 })),
    note: typeof v.note === 'string' ? v.note : null,
  };
}

function summary(v: unknown): StructureSummary {
  const s = isRec(v) ? v : {};
  return {
    models: num(s.models) ?? 1,
    atoms: num(s.atoms) ?? 0,
    residues: num(s.residues) ?? 0,
    chains: list(s.chains).filter(isRec).map((c) => ({ id: str(c.id), residues: num(c.residues) ?? 0, polymer: str(c.polymer), sequence: str(c.sequence) })),
    ligands: list(s.ligands).filter(isRec).map((l) => ({ het: str(l.het), chain: str(l.chain), resseq: num(l.resseq) ?? 0, name: str(l.name), atoms: num(l.atoms) ?? 0, key: str(l.key, str(l.het)) })),
    waters: num(s.waters) ?? 0,
    warnings: warnings(s.warnings),
  };
}

export const threeApi = {
  async build(doc: Id, object: Id, opts: { minimise?: boolean; method?: ForceField } = {}): Promise<BuildAnswer> {
    const r = await post<Rec>(base(doc, 'build'), withClient({ object, ...opts }));
    const rep = isRec(r.report) ? r.report : {};
    return { ...changed(r), conformer: conformer(r.conformer), minimise: minimiseReport(rep.minimise), method: str(rep.method, str(r.method)), engine: str(rep.engine, str(r.engine)), warnings: warnings(rep.warnings) };
  },

  async conformers(doc: Id, object: Id, opts: { n?: number; window?: number; keep?: number; rmsd?: number; method?: ForceField; seed?: number; threads?: number; job?: string } = {}): Promise<ConformersAnswer> {
    const r = await post<Rec>(base(doc, 'conformers'), withClient({ object, ...opts }));
    const rep = isRec(r.report) ? r.report : {};
    return {
      ...changed(r),
      conformers: list(r.conformers).map(conformer).filter((c): c is ConformerInfo => !!c),
      active: typeof r.active === 'string' ? r.active : null,
      embedded: num(rep.embedded),
      kept: num(rep.kept),
      method: str(rep.method),
      engine: str(rep.engine),
      warnings: warnings(rep.warnings),
    };
  },

  async active(doc: Id, object: Id, id: Id): Promise<Changed3d> {
    return changed(await post<Rec>(base(doc, 'active'), withClient({ object, conformer: id })));
  },

  async minimise(doc: Id, object: Id, opts: MinimiseOpts = {}): Promise<MinimiseAnswer> {
    const r = await post<Rec>(base(doc, 'minimise'), withClient({ object, ...opts }));
    const rep = isRec(r.report) ? r.report : {};
    const held = list(rep.constraints).filter(isRec).map((c): Constraint3d => ({ kind: c.kind === 'angle' || c.kind === 'dihedral' ? c.kind : 'distance', atoms: list(c.atoms).map(String), value: num(c.value) ?? 0, measured: num(c.measured) ?? undefined }));
    return { ...changed(r), conformer: conformer(r.conformer), report: minimiseReport(rep), engine: str(rep.engine), warnings: warnings(rep.warnings), terms: isRec(rep.terms) ? energyTerms(rep.terms) : null, constraints: held, frozen: num(rep.frozen) ?? 0 };
  },

  async energy(doc: Id, object: Id, opts: { conformer?: Id; method?: ForceField } = {}): Promise<EnergyTerms> {
    const q = [`object=${seg(object)}`];
    if (opts.conformer) q.push(`conformer=${seg(opts.conformer)}`);
    if (opts.method) q.push(`method=${seg(opts.method)}`);
    return energyTerms(await get<Rec>(`${base(doc, 'energy')}?${q.join('&')}`));
  },

  async surface(doc: Id, object: Id, opts: { conformer?: Id; probe?: number; solvent?: string; resolution?: string } = {}, signal?: AbortSignal): Promise<SurfaceMetrics> {
    const q = [`object=${seg(object)}`, `resolution=${seg(opts.resolution ?? 'medium')}`];
    if (opts.conformer) q.push(`conformer=${seg(opts.conformer)}`);
    if (opts.solvent) q.push(`solvent=${seg(opts.solvent)}`);
    else if (opts.probe !== undefined) q.push(`probe=${opts.probe}`);
    const r = await get<Rec>(`${base(doc, 'surface')}?${q.join('&')}`, signal);
    const m = (v: unknown): SurfaceMetric => (isRec(v) ? { area: num(v.area) ?? 0, volume: num(v.volume) ?? 0 } : { area: 0, volume: 0 });
    return { vdw: m(r.vdw), sas: m(r.sas), ses: m(r.ses), probe: num(r.probe) ?? 1.4, resolution: str(r.resolution), solvent: typeof r.solvent === 'string' ? r.solvent : null, radii: str(r.radii), method: str(r.volume_method), engine: str(r.engine) };
  },

  async solvents(): Promise<Solvent[]> {
    const r = await get<Rec>('/api/3d/solvents');
    return list(r.solvents).filter(isRec).map((s) => ({ key: str(s.key), name: str(s.name), probe: num(s.probe) ?? 1.4 }));
  },

  async rectify(doc: Id, object: Id, opts: { conformer?: Id; method?: ForceField } = {}): Promise<RectifyAnswer> {
    const r = await post<Rec>(base(doc, 'rectify'), withClient({ object, ...opts }));
    const rep = isRec(r.report) ? r.report : {};
    return { ...changed(r), before: num(rep.hydrogens_before) ?? 0, after: num(rep.hydrogens_after) ?? 0, rmsd: num(rep.heavy_rmsd) ?? 0, method: str(rep.method), engine: str(rep.engine), warnings: warnings(rep.warnings) };
  },

  async rotate(doc: Id, object: Id, atoms: string[], opts: { angle?: number; value?: number; side?: 'smaller' | 'other'; conformer?: Id; method?: ForceField }): Promise<RotateAnswer> {
    const r = await post<Rec>(base(doc, 'rotate'), withClient({ object, atoms, ...opts }));
    const rep = isRec(r.report) ? r.report : {};
    return { ...changed(r), turned: num(rep.turned) ?? 0, dihedral: num(rep.dihedral), energy: num(rep.energy), moved: num(rep.moved) ?? 0, method: str(rep.method), engine: str(rep.engine) };
  },

  async cancel(job: string): Promise<boolean> {
    const r = await post<Rec>('/api/3d/cancel', { job });
    return r.cancelled === true;
  },

  async crystal(doc: Id, object: Id, cells: [number, number, number], hide: number[] = []): Promise<CrystalAnswer> {
    const r = await get<Rec>(`${base(doc, 'crystal')}?object=${seg(object)}&cells=${cells.join(',')}${hide.length ? `&hide=${hide.join(',')}` : ''}`);
    return {
      text: str(r.text), cells: list(r.cells).map((v) => num(v) ?? 1), molecules: num(r.molecules_in_cell) ?? 0, z: num(r.z), group: str(r.space_group),
      operations: num(r.operations) ?? 1, parts: list(r.parts).map((v) => num(v) ?? 0), disordered: num(r.disordered_sites) ?? 0, method: str(r.method), warnings: warnings(r.warnings),
    };
  },

  async variant(doc: Id, object: Id, opts: { altloc?: string; assembly?: string } = {}): Promise<VariantAnswer> {
    const q = [`object=${seg(object)}`];
    if (opts.altloc) q.push(`altloc=${seg(opts.altloc)}`);
    if (opts.assembly) q.push(`assembly=${seg(opts.assembly)}`);
    const r = await get<Rec>(`${base(doc, 'variant')}?${q.join('&')}`);
    return {
      text: str(r.text), altlocs: list(r.altlocs).map(String), altloc: typeof r.altloc === 'string' ? r.altloc : null,
      assemblies: list(r.assemblies).filter(isRec).map((a) => ({ id: str(a.id), chains: list(a.chains).map(String), copies: num(a.copies) ?? 1 })),
      assembly: str(r.assembly, 'asym'), models: num(r.models) ?? 1,
    };
  },

  async fetchPdb(doc: Id, id: string, place: { page: Id; x: number; y: number }, format: 'cif' | 'pdb' = 'cif'): Promise<OpenAnswer & { url: string }> {
    const r = await post<Rec>(base(doc, 'fetch'), withClient({ id, format, consent: true, place: true, ...place }));
    const src = isRec(r.source) ? r.source : {};
    return {
      ...changed(r), media: typeof r.id === 'string' ? r.id : null, format: str(r.format), summary: isRec(r.summary) ? summary(r.summary) : null,
      object: isRec(r.object) ? (r.object as unknown as Model3dObject) : null, url: str(src.url),
    };
  },

  async scan(doc: Id, object: Id, atoms: string[], opts: { start: number; end: number; step: number; method?: ForceField; conformer?: Id; store?: boolean; relaxed?: boolean }, signal?: AbortSignal): Promise<ScanAnswer> {
    const r = await post<Rec>(base(doc, 'scan'), withClient({ object, atoms, ...opts }), signal);
    const pt = (v: unknown): { angle: number; energy: number } | null => (isRec(v) && num(v.angle) !== null && num(v.energy) !== null ? { angle: num(v.angle) as number, energy: num(v.energy) as number } : null);
    return {
      ...changed(r),
      points: list(r.points).filter(isRec).map((p) => ({ angle: num(p.angle) ?? 0, measured: num(p.measured), energy: num(p.energy) ?? 0, relative: num(p.relative) ?? 0, converged: bool(p.converged) })),
      minimum: pt(r.minimum),
      maximum: pt(r.maximum),
      method: str(r.method),
      engine: str(r.engine),
      warnings: warnings(r.warnings),
      relaxed: r.relaxed !== false,
      csv: str(r.csv),
    };
  },

  async measure(doc: Id, object: Id, atoms: string[], conformer?: Id): Promise<MeasureAnswer> {
    const r = await get<Rec>(`${base(doc, 'measure')}?object=${seg(object)}&atoms=${atoms.map(seg).join(',')}${conformer ? `&conformer=${seg(conformer)}` : ''}`);
    const kind = r.kind === 'angle' || r.kind === 'dihedral' ? r.kind : 'distance';
    return { kind, value: num(r.value) ?? 0, unit: str(r.unit), atoms: list(r.atoms).map(String), conformer: typeof r.conformer === 'string' ? r.conformer : null, method: str(r.method) };
  },

  async charges(doc: Id, object: Id, kind: ChargeKind = 'gasteiger'): Promise<ChargesAnswer> {
    const r = await get<Rec>(`${base(doc, 'charges')}?object=${seg(object)}&kind=${kind}`);
    const ch: Record<string, number> = {};
    if (isRec(r.charges)) for (const [k, v] of Object.entries(r.charges)) if (num(v) !== null) ch[k] = v as number;
    const h: Record<string, number[]> = {};
    if (isRec(r.h)) for (const [k, v] of Object.entries(r.h)) h[k] = list(v).map((x) => num(x) ?? 0);
    const range = list(r.range).map((x) => num(x) ?? 0);
    return {
      kind: str(r.kind, kind),
      method: str(r.method),
      engine: str(r.engine),
      charges: ch,
      h,
      range: range.length === 2 ? [range[0], range[1]] : [-0.5, 0.5],
      label: str(r.label, 'approximate, from empirical charges'),
      warnings: warnings(r.warnings),
    };
  },

  async molblock(doc: Id, object: Id, opts: { conformer?: Id | 'all'; format?: MolFormat } = {}, signal?: AbortSignal): Promise<MolblockAnswer> {
    const q = [`object=${seg(object)}`, `format=${opts.format ?? 'mol'}`, 'as=json'];
    if (opts.conformer) q.push(`conformer=${seg(opts.conformer)}`);
    const r = await get<Rec>(`${base(doc, 'molblock')}?${q.join('&')}`, signal);
    return {
      format: str(r.format, opts.format ?? 'mol'),
      text: str(r.text),
      conformer: typeof r.conformer === 'string' ? r.conformer : null,
      energy: num(r.energy),
      method: str(r.method),
      atoms: list(r.atoms).filter(isRec).map((a) => (typeof a.parent === 'string' ? { id: str(a.id), parent: a.parent } : { id: str(a.id) })),
    };
  },

  async structure(doc: Id, object: Id): Promise<{ format: string; media: Id | null; summary: StructureSummary }> {
    const r = await get<Rec>(`${base(doc, 'structure')}?object=${seg(object)}`);
    return { format: str(r.format), media: typeof r.media === 'string' ? r.media : null, summary: summary(r.summary) };
  },

  async mediaText(doc: Id, media: Id): Promise<string> {
    const res = await request(docUrl(doc, `media/${seg(media)}`));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  },

  async parse(file: File): Promise<ParseAnswer> {
    const r = await upload<Rec>('/api/3d/parse', [file], 'file');
    return { format: str(r.format), name: str(r.name, file.name), title: str(r.title), idCode: str(r.id_code), summary: summary(r.summary) };
  },

  async open(doc: Id, file: File, place: { page: Id; x: number; y: number } | null): Promise<OpenAnswer> {
    const fd = new FormData();
    fd.append('file', file, file.name);
    fd.append('as', 'model');
    if (place) {
      fd.append('place', '1');
      fd.append('page', place.page);
      fd.append('x', String(place.x));
      fd.append('y', String(place.y));
    }
    if (live.clientId) fd.append('client', live.clientId);
    const res = await request(base(doc, 'open'), { method: 'POST', body: fd });
    const r = (await res.json().catch(() => ({}))) as Rec;
    if (!res.ok) throw new Error(str(r.detail, `HTTP ${res.status}`));
    return {
      ...changed(r),
      media: typeof r.id === 'string' ? r.id : null,
      format: str(r.format),
      summary: isRec(r.summary) ? summary(r.summary) : null,
      object: isRec(r.object) ? (r.object as unknown as Model3dObject) : null,
    };
  },

  async extractLigand(doc: Id, object: Id, opts: { ligand?: string; page?: Id; x?: number; y?: number } = {}): Promise<LigandAnswer> {
    const r = await post<Rec>(base(doc, 'extract-ligand'), withClient({ object, ...opts }));
    const l = isRec(r.ligand) ? r.ligand : null;
    return {
      ...changed(r),
      fragment: typeof r.fragment === 'string' ? r.fragment : null,
      ligand: l ? { het: str(l.het), chain: str(l.chain), resseq: num(l.resseq) ?? 0, name: str(l.name), atoms: num(l.atoms) ?? 0, key: str(l.key, str(l.het)) } : null,
      bonds: str(r.bonds),
      smiles: str(r.smiles),
      engine: str(r.engine),
      warnings: warnings(r.warnings),
    };
  },

  async file(doc: Id, object: Id, format: MolFormat, conformer?: Id | 'all'): Promise<FileAnswer> {
    const q = [`object=${seg(object)}`, `format=${format}`, 'as=json'];
    if (conformer) q.push(`conformer=${seg(conformer)}`);
    const r = await get<Rec>(`${base(doc, 'molblock')}?${q.join('&')}`);
    return { format: str(r.format, format), text: str(r.text), filename: str(r.filename), count: num(r.count) ?? 1, conformer: typeof r.conformer === 'string' ? r.conformer : null };
  },
};

export function untilRev(client: DocumentClient, rev: number, ms = 4000): Promise<boolean> {
  if (rev < 0 || client.rev >= rev) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (ok: boolean): void => { window.clearTimeout(timer); off(); resolve(ok); };
    const off = client.on(() => { if (client.rev >= rev) done(true); });
    const timer = window.setTimeout(() => done(client.rev >= rev), ms);
  });
}

export const methodLabel = (method: string, engine: string): string => [method, engine].filter(Boolean).join(', ');
