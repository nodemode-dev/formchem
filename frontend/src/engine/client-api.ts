import type { ChemWarning, Derived, FormChemDocument, Id, StereoGroup } from './model';
import type { Op, Transaction } from './ops';

export type DocEvent =
  | { type: 'tx'; tx: Transaction; local: boolean }
  | { type: 'reset' }
  | { type: 'derived'; derived: Derived }
  | { type: 'preview' }
  | { type: 'saved'; path: string | null }
  | { type: 'dirty'; dirty: boolean }
  | { type: 'rejected'; tx: Transaction; errors: string[] };

export interface DocumentClient {
  readonly id: Id;
  readonly doc: FormChemDocument;
  readonly view: FormChemDocument;
  readonly derived: Derived | null;
  readonly path: string | null;
  readonly dirty: boolean;
  readonly rev: number;
  on(fn: (e: DocEvent) => void): () => void;
  commit(label: string, ops: Op[], opts?: { coalesce?: string }): Transaction | null;
  preview(ops: Op[] | null): void;
  undo(): Promise<boolean>;
  redo(): Promise<boolean>;
  canUndo(): boolean;
  canRedo(): boolean;
  save(path?: string): Promise<string | null>;
  close(): Promise<void>;
}

export interface PerFragmentReply<T> { fragments: Record<Id, T | { error: string }>; engine: string }

export interface PropRow { key: string; label: string; value: number | string | null; unit: string; method: string; note: string }
export interface RuleVerdict { name: string; method: string; rules: { key: string; value: number | null; limit: number; ok: boolean }[]; violations: number; pass: boolean }
export interface FragmentProps {
  rows: PropRow[];
  values: Record<string, number | string | null>;
  lipinski: RuleVerdict;
  veber: RuleVerdict;
  elemental_analysis: Record<string, number>;
  excluded: Id[];
  engine: string;
  warnings: ChemWarning[];
}

export interface StereoUnit { atom?: Id; bond?: Id; label: string | null; state: 'defined' | 'undefined' | 'unknown'; group?: string }
export interface StereoReport {
  atoms: Record<Id, string>;
  bonds: Record<Id, string>;
  centres: StereoUnit[];
  double_bonds: StereoUnit[];
  axes: StereoUnit[];
  chiral: string | null;
  stereo_groups: StereoGroup[];
  smiles: string;
  cxsmiles: string;
  warnings: ChemWarning[];
}

export interface CheckIssueReply { code: string; severity: 'error' | 'warning' | 'info'; text: string; atoms?: Id[]; bonds?: Id[]; fix?: 'wedges' | 'expand' }
export interface CheckReply { issues: CheckIssueReply[]; counts: { error: number; warning: number; info: number }; engine: string }

export interface IsotopePeak { mass: number; mz: number; abundance: number; fraction: number }
export interface IsotopeAdduct { ion: string; charge: number; mz: number }
export interface IsotopePattern {
  formula: string;
  charge: number;
  monoisotopic: number;
  average: number;
  peaks: IsotopePeak[];
  adducts: IsotopeAdduct[];
  threshold: number;
  merge: number;
  method: string;
  warnings: ChemWarning[];
}

export interface EngineTxReply { label: string; ops: Op[] }
export interface MarkushReply {
  count: number;
  structures: { smiles: string; formula: string; choice: Record<string, string[]> }[];
  truncated: boolean;
  warnings: ChemWarning[];
}
export interface SmartsReply { smarts: string; warnings: ChemWarning[]; engine: string }
