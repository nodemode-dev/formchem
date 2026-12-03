import type { Derived, FormChemDocument, Id } from './model';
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
