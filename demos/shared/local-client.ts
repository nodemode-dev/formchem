import type { DocEvent, DocumentClient } from '../../frontend/src/engine/client-api';
import { newId, nowIso, type Derived, type FormChemDocument, type Id } from '../../frontend/src/engine/model';
import { applyOps, applyTransaction, coalesce, makeTransaction, OpError, redoOf, undoOf, type Op, type Transaction } from '../../frontend/src/engine/ops';

const HISTORY = 200;

const errorsOf = (e: unknown): string[] => (e instanceof OpError ? e.errors : [e instanceof Error ? e.message : String(e)]);

export class LocalDocumentClient implements DocumentClient {
  readonly id: Id;
  private current: FormChemDocument;
  private previewDoc: FormChemDocument | null = null;
  private done: Transaction[] = [];
  private undone: Transaction[] = [];
  private revision = 0;
  private readonly listeners = new Set<(e: DocEvent) => void>();

  constructor(doc: FormChemDocument) {
    this.id = doc.id || newId('d');
    this.current = doc;
  }

  get doc(): FormChemDocument { return this.current; }
  get view(): FormChemDocument { return this.previewDoc ?? this.current; }
  get derived(): Derived | null { return null; }
  get path(): string | null { return null; }
  get dirty(): boolean { return this.done.length > 0; }
  get rev(): number { return this.revision; }
  get title(): string { return this.current.title; }

  on(fn: (e: DocEvent) => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  commit(label: string, ops: Op[], opts: { coalesce?: string } = {}): Transaction | null {
    if (!Array.isArray(ops) || !ops.length) return null;
    let tx: Transaction | null = null;
    try {
      tx = makeTransaction(this.current, label, ops, { origin: 'user', coalesce: opts.coalesce });
      const res = applyTransaction(this.current, tx);
      this.current = res.doc;
      tx = res.tx;
    } catch (e) {
      const failed = tx ?? { id: newId('x'), label, origin: 'user' as const, ops, inverse: [], at: nowIso() };
      this.emit({ type: 'rejected', tx: failed, errors: errorsOf(e) });
      return null;
    }
    const prev = this.done[this.done.length - 1];
    const merged = prev ? coalesce(prev, tx) : null;
    if (merged) this.done[this.done.length - 1] = merged;
    else this.done.push(tx);
    if (this.done.length > HISTORY) this.done.shift();
    this.undone = [];
    this.revision++;
    const hadPreview = this.previewDoc !== null;
    this.previewDoc = null;
    this.emit({ type: 'tx', tx, local: true });
    if (hadPreview) this.emit({ type: 'preview' });
    this.emit({ type: 'dirty', dirty: true });
    return tx;
  }

  preview(ops: Op[] | null): void {
    if (!ops || !ops.length) {
      if (this.previewDoc === null) return;
      this.previewDoc = null;
    } else {
      try { this.previewDoc = applyOps(this.current, ops).doc; } catch { this.previewDoc = null; }
    }
    this.emit({ type: 'preview' });
  }

  async undo(): Promise<boolean> { return this.travel(this.done, this.undone, undoOf); }
  async redo(): Promise<boolean> { return this.travel(this.undone, this.done, redoOf); }
  canUndo(): boolean { return this.done.length > 0; }
  canRedo(): boolean { return this.undone.length > 0; }

  undoLabel(): string | null { return this.done[this.done.length - 1]?.label ?? null; }
  redoLabel(): string | null { return this.undone[this.undone.length - 1]?.label ?? null; }

  async save(): Promise<string | null> { return null; }
  async close(): Promise<void> { this.listeners.clear(); }

  replace(doc: FormChemDocument): void {
    this.current = doc;
    this.previewDoc = null;
    this.done = [];
    this.undone = [];
    this.revision++;
    this.emit({ type: 'reset' });
    this.emit({ type: 'dirty', dirty: false });
  }

  private travel(from: Transaction[], to: Transaction[], make: (tx: Transaction) => Transaction): boolean {
    const tx = from.pop();
    if (!tx) return false;
    const step = make(tx);
    try {
      this.current = applyTransaction(this.current, step, { validate: false }).doc;
    } catch (e) {
      from.push(tx);
      this.emit({ type: 'rejected', tx: step, errors: errorsOf(e) });
      return false;
    }
    to.push(tx);
    this.revision++;
    this.previewDoc = null;
    this.emit({ type: 'tx', tx: step, local: true });
    this.emit({ type: 'dirty', dirty: this.done.length > 0 });
    return true;
  }

  private emit(e: DocEvent): void {
    for (const fn of [...this.listeners]) fn(e);
  }
}
