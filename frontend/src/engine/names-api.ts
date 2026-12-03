import { get, post } from '../io/api';
import type { Expansion, Fragment, Id } from './model';

export type NameConfidence = 'high' | 'medium' | 'low' | 'none';
export type NameKind = 'trivial' | 'systematic';

export interface NameNote { code?: string; text: string; position?: number }

export interface StructureFromName {
  name: string;
  smiles: string | null;
  inchikey: string | null;
  confidence: NameConfidence;
  method: string;
  engine: string;
  version: string;
  warnings: NameNote[];
  error?: NameNote;
  fragment: Fragment | null;
  formula: string | null;
  layout?: string;
}

export interface NameItem { text: string; kind: NameKind; confidence: NameConfidence; method: string }

export interface NamesOfStructure {
  names: NameItem[];
  engine: string;
  version: string;
  inchikey: string | null;
  warnings: NameNote[];
  reason?: string;
}

export interface NameInsertResult extends Omit<StructureFromName, 'fragment' | 'formula'> {
  changed: boolean;
  tx: unknown;
  rev: number;
  objects: Id[];
}

export interface NameEngineInfo { id: string; label: string; version: string; available: boolean; stats?: Record<string, number | null> }

export interface NameSource { fragment?: Fragment; expansions?: Record<Id, Expansion>; smiles?: string }

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const CONFIDENCE: readonly NameConfidence[] = ['high', 'medium', 'low', 'none'];
const confidence = (v: unknown): NameConfidence => (CONFIDENCE.includes(v as NameConfidence) ? (v as NameConfidence) : 'none');

function notes(v: unknown): NameNote[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isRec).filter((n) => typeof n.text === 'string').map((n) => ({
    text: n.text as string,
    ...(typeof n.code === 'string' ? { code: n.code } : {}),
    ...(typeof n.position === 'number' ? { position: n.position } : {}),
  }));
}

function structure(raw: unknown): StructureFromName {
  const r = isRec(raw) ? raw : {};
  const frag = isRec(r.fragment) && isRec(r.fragment.atoms) ? (r.fragment as unknown as Fragment) : null;
  const error = notes(isRec(r.error) ? [r.error] : [])[0];
  return {
    name: str(r.name),
    smiles: typeof r.smiles === 'string' ? r.smiles : null,
    inchikey: typeof r.inchikey === 'string' ? r.inchikey : null,
    confidence: confidence(r.confidence),
    method: str(r.method),
    engine: str(r.engine),
    version: str(r.version),
    warnings: notes(r.warnings),
    ...(error ? { error } : {}),
    fragment: frag,
    formula: typeof r.formula === 'string' ? r.formula : null,
    ...(typeof r.layout === 'string' ? { layout: r.layout } : {}),
  };
}

function names(raw: unknown): NamesOfStructure {
  const r = isRec(raw) ? raw : {};
  const list = Array.isArray(r.names) ? r.names.filter(isRec) : [];
  return {
    names: list.filter((n) => typeof n.text === 'string' && n.text).map((n) => ({
      text: n.text as string,
      kind: n.kind === 'trivial' ? 'trivial' : 'systematic',
      confidence: confidence(n.confidence),
      method: str(n.method),
    })),
    engine: str(r.engine),
    version: str(r.version),
    inchikey: typeof r.inchikey === 'string' ? r.inchikey : null,
    warnings: notes(r.warnings),
    ...(typeof r.reason === 'string' && r.reason ? { reason: r.reason } : {}),
  };
}

export const NAMES = '/api/names';

export const namesApi = {
  toStructure: (name: string, opts: { bondLength?: number; engine?: string } = {}, signal?: AbortSignal): Promise<StructureFromName> =>
    post<unknown>(`${NAMES}/to-structure`, { name, ...(opts.bondLength ? { bond_length: opts.bondLength } : {}), ...(opts.engine ? { engine: opts.engine } : {}) }, signal).then(structure),
  toName: (source: NameSource, signal?: AbortSignal): Promise<NamesOfStructure> =>
    post<unknown>(`${NAMES}/to-name`, source, signal).then(names),
  insert: (docId: Id, name: string, at?: { x: number; y: number; page?: Id }): Promise<NameInsertResult> =>
    post<NameInsertResult>(`/api/documents/${encodeURIComponent(docId)}/names/insert`, { name, ...(at ?? {}) }),
  engines: (): Promise<NameEngineInfo[]> =>
    get<{ engines?: NameEngineInfo[] }>(`${NAMES}/engines`).then((r) => (Array.isArray(r.engines) ? r.engines : [])),
};
