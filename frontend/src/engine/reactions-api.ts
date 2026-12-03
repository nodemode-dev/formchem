import { del, get, post } from '../io/api';
import { live } from '../io/live';
import { docUrl } from './client';
import type { Id, Reaction } from './model';
import type { Transaction } from './ops';

export interface StepRef { page: Id; reaction: Id; step: Id }

export type ReactionFormat = 'smiles' | 'rxn' | 'rxnv3000';
export type MapMode = 'discard' | 'keep' | 'alter';

export interface Changed { changed: boolean; tx: Transaction | null; rev: number }

export interface PerceiveSummary { page: Id; reactions: number; steps: number; explicit: number; stale: Id[] | number; changed: boolean }
export interface PerceiveAnswer extends Changed { summary: PerceiveSummary[]; pages: Array<{ page: Id; reactions: Reaction[] }> }

export interface MappingInfo {
  mode: string;
  mapped?: number;
  unmapped?: number;
  cleared?: number;
  quality?: string;
  centres?: { broken: number; formed: number; order: number };
  warnings?: Array<string | { text?: string; code?: string }>;
}
export interface MapAnswer extends Changed { mapping: MappingInfo }

export interface ElementBalance { element: string; left: number; right: number; diff: number }
export interface SpeciesRow { id: Id; role: string; coefficient: number; formula: string; mw: number | null; charge: number }
export interface CoProduct { name: string; smiles: string; coefficient: number }
export interface Suggestion { coefficients?: Record<Id, number>; co_products?: Array<{ add: CoProduct[]; coefficients: Record<Id, number> }> }
export interface CheckAnswer {
  rev: number;
  reaction: Id;
  step: Id;
  balanced: boolean;
  species: SpeciesRow[];
  elements: ElementBalance[];
  charge: { left: number; right: number; diff: number };
  mass: { left: number; right: number; diff: number };
  suggestion: Suggestion | null;
  warnings: Array<string | { text?: string; code?: string }>;
}
export interface BalanceAnswer extends Changed { coefficients: Record<Id, number>; check: CheckAnswer }

export interface ExportAnswer { format: ReactionFormat; text: string; warnings: Array<string | { text?: string; code?: string }>; engine?: string; path?: string }
export interface ImportAnswer extends Changed { page: Id; format: string; objects: Id[]; reaction: Reaction | null; warnings: Array<string | { text?: string; code?: string }> }
export interface StoichTableAnswer extends Changed { table: Id | null }

const seg = encodeURIComponent;
const stepUrl = (doc: Id, s: StepRef, tail: string): string => docUrl(doc, `reactions/${seg(s.reaction)}/steps/${seg(s.step)}/${tail}`);
const withClient = (body: Record<string, unknown> = {}): Record<string, unknown> => (live.clientId ? { ...body, client: live.clientId } : body);

export const warningText = (w: string | { text?: string; code?: string }): string => (typeof w === 'string' ? w : w.text ?? w.code ?? '');

export const reactionsApi = {
  perceive: (doc: Id, page?: Id): Promise<PerceiveAnswer> => post<PerceiveAnswer>(docUrl(doc, 'reactions/perceive'), withClient(page ? { page } : {})),
  map: (doc: Id, s: StepRef, mode: MapMode = 'discard'): Promise<MapAnswer> => post<MapAnswer>(stepUrl(doc, s, 'map'), withClient({ mode })),
  clearMap: (doc: Id, s: StepRef): Promise<MapAnswer> => del<MapAnswer>(`${stepUrl(doc, s, 'map')}?centres=true${live.clientId ? `&client=${seg(live.clientId)}` : ''}`),
  check: (doc: Id, s: StepRef): Promise<CheckAnswer> => get<CheckAnswer>(stepUrl(doc, s, 'check')),
  balance: (doc: Id, s: StepRef, coefficients?: Record<Id, number>): Promise<BalanceAnswer> => post<BalanceAnswer>(stepUrl(doc, s, 'balance'), withClient(coefficients ? { coefficients } : {})),
  exportText: (doc: Id, s: StepRef, format: ReactionFormat): Promise<ExportAnswer> => get<ExportAnswer>(`${stepUrl(doc, s, 'export')}?format=${format}`),
  exportFile: (doc: Id, s: StepRef, format: ReactionFormat, path: string): Promise<ExportAnswer> => post<ExportAnswer>(stepUrl(doc, s, 'export'), { format, path }),
  importText: (doc: Id, text: string, page?: Id): Promise<ImportAnswer> => post<ImportAnswer>(docUrl(doc, 'reactions/import'), withClient(page ? { text, page } : { text })),
  stoichTable: (doc: Id, s: StepRef): Promise<StoichTableAnswer> => post<StoichTableAnswer>(stepUrl(doc, s, 'stoich-table'), withClient()),
};
