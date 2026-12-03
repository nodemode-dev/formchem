import { get, post } from '../io/api';
import { ANALYSIS, type EngineTx, type EngineWarning } from './analysis-api';
import type { Id } from './model';
import type { Op } from './ops';

export interface StandardiseStep { step: string; label: string; method: string; byDefault: boolean }

export interface StepOutcome { step: string; label: string; changed: boolean; detail: string; smiles: string; error: string }

export interface StandardiseResult {
  steps: StepOutcome[];
  before: string;
  after: string;
  changed: boolean;
  removed: Id[];
  tx: EngineTx | null;
  warnings: EngineWarning[];
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export const STANDARDISE_STEPS: readonly string[] = ['cleanup', 'normalise', 'salts', 'largest', 'reionise', 'neutralise', 'tautomer', 'isotopes', 'stereo', 'strip_h'];

let cached: Promise<StandardiseStep[]> | null = null;

export const standardiseApi = {
  steps(): Promise<StandardiseStep[]> {
    cached ??= get<Rec>(`${ANALYSIS}/standardise`).then((r) =>
      (Array.isArray(r.steps) ? r.steps : []).filter(isRec).map((s) => ({ step: str(s.step), label: str(s.label), method: str(s.method), byDefault: s.default === true })),
    ).catch((e: unknown) => { cached = null; throw e; });
    return cached;
  },

  async run(doc: Id, objects: Id[], steps: string[] | null, signal?: AbortSignal): Promise<StandardiseResult> {
    const r = await post<Rec>(`${ANALYSIS}/standardise`, steps ? { doc, objects, steps } : { doc, objects }, signal);
    const tx = isRec(r.tx) && Array.isArray(r.tx.ops) ? { label: str(r.tx.label), ops: r.tx.ops as Op[] } : null;
    return {
      steps: (Array.isArray(r.steps) ? r.steps : []).filter(isRec).map((s) => ({
        step: str(s.step), label: str(s.label), changed: s.changed === true, detail: str(s.detail), smiles: str(s.smiles), error: str(s.error),
      })),
      before: str(r.before),
      after: str(r.after),
      changed: r.changed === true,
      removed: Array.isArray(r.removed) ? r.removed.filter((x): x is Id => typeof x === 'string') : [],
      tx,
      warnings: (Array.isArray(r.warnings) ? r.warnings : []).filter(isRec).filter((w) => typeof w.text === 'string').map((w) => ({ code: str(w.code) || undefined, text: str(w.text) })),
    };
  },
};
