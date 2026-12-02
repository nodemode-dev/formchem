import { get, post } from '../io/api';
import { live as sharedLive, type LiveClient, type LiveMessage } from '../io/live';
import type { DocEvent, DocumentClient } from './client-api';
import { newId, nowIso, type Derived, type FormChemDocument, type Id } from './model';
import { applyOps, applyTransaction, inverseOf, makeTransaction, OpError, type Op, type Transaction } from './ops';

export const DOCUMENTS = '/api/documents';
export const docUrl = (id: Id, tail = ''): string => `${DOCUMENTS}/${encodeURIComponent(id)}${tail ? `/${tail}` : ''}`;

export interface DocumentInfo {
  id: Id;
  title: string;
  path: string | null;
  rev: number;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string | null;
  redoLabel?: string | null;
  opened?: number;
  [extra: string]: unknown;
}

export interface DocumentSnapshot extends DocumentInfo {
  doc: FormChemDocument;
  derived?: Derived | null;
}

interface Pending { tx: Transaction; via: 'live' | 'rest' | 'unsent' }
interface Slot { tx?: Transaction; acks: Id[]; meta?: LiveMessage }
interface Arrival { tx?: Transaction; ack?: Id; meta?: LiveMessage }

const GAP_MS = 1500;
const SETTLE_MS = 3000;
const EARLY_DERIVED = 8;

const errorsOf = (e: unknown): string[] => (e instanceof OpError ? e.errors : [e instanceof Error ? e.message : String(e)]);

export class EngineDocumentClient implements DocumentClient {
  readonly id: Id;
  private confirmed: FormChemDocument;
  private current: FormChemDocument;
  private previewOps: Op[] | null = null;
  private previewDoc: FormChemDocument | null = null;
  private pending: Pending[] = [];
  private readonly slots = new Map<number, Slot>();
  private confirmedRev: number;
  private latest: Derived | null;
  private readonly early = new Map<number, Derived>();
  private filePath: string | null;
  private isDirty: boolean;
  private engineUndo: boolean;
  private engineRedo: boolean;
  private readonly listeners = new Set<(e: DocEvent) => void>();
  private readonly offs: (() => void)[] = [];
  private gapTimer: ReturnType<typeof setTimeout> | null = null;
  private waiters: (() => void)[] = [];
  private closed = false;

  constructor(snap: DocumentSnapshot, protected readonly live: LiveClient = sharedLive) {
    this.id = snap.id;
    this.confirmed = snap.doc;
    this.current = snap.doc;
    this.confirmedRev = snap.rev;
    this.latest = snap.derived && snap.derived.rev === snap.rev ? snap.derived : null;
    this.filePath = snap.path ?? null;
    this.isDirty = !!snap.dirty;
    this.engineUndo = !!snap.canUndo;
    this.engineRedo = !!snap.canRedo;
    this.offs.push(
      live.on('tx', (m) => this.onTx(m)),
      live.on('txAck', (m) => this.onAck(m)),
      live.on('txReject', (m) => this.onReject(m)),
      live.on('derived', (m) => this.onDerived(m)),
      live.on('saved', (m) => this.onSaved(m)),
    );
  }

  static async open(id: Id, live?: LiveClient): Promise<EngineDocumentClient> {
    return new EngineDocumentClient(await get<DocumentSnapshot>(docUrl(id)), live);
  }

  get doc(): FormChemDocument { return this.current; }
  get view(): FormChemDocument { return this.previewDoc ?? this.current; }
  get derived(): Derived | null { return this.latest; }
  get path(): string | null { return this.filePath; }
  get dirty(): boolean { return this.isDirty; }
  get rev(): number { return this.confirmedRev; }
  get title(): string { return this.current.title; }
  get unconfirmed(): number { return this.pending.length; }
  get previewing(): Op[] | null { return this.previewOps; }

  on(fn: (e: DocEvent) => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  commit(label: string, ops: Op[], opts: { coalesce?: string } = {}): Transaction | null {
    if (this.closed || !Array.isArray(ops) || !ops.length) return null;
    let tx: Transaction | null = null;
    try {
      tx = makeTransaction(this.current, label, ops, { origin: 'user', coalesce: opts.coalesce });
      const done = applyTransaction(this.current, tx);
      this.current = done.doc;
      tx = done.tx;
    } catch (e) {
      const failed = tx ?? { id: newId('x'), label, origin: 'user', ops, inverse: [], at: nowIso() };
      this.emit({ type: 'rejected', tx: failed, errors: errorsOf(e) });
      return null;
    }
    const p: Pending = { tx, via: 'unsent' };
    this.pending.push(p);
    const hadPreview = this.previewOps !== null;
    this.previewOps = null;
    this.previewDoc = null;
    this.setDirty(true);
    this.emit({ type: 'tx', tx, local: true });
    if (hadPreview) this.emit({ type: 'preview' });
    this.send(p);
    return tx;
  }

  preview(ops: Op[] | null): void {
    if (this.closed) return;
    if (!ops || !ops.length) {
      if (this.previewOps === null) return;
      this.previewOps = null;
      this.previewDoc = null;
    } else {
      this.previewOps = ops;
      this.previewDoc = this.tryApply(this.current, ops);
    }
    this.emit({ type: 'preview' });
  }

  async undo(): Promise<boolean> { return this.travel('undo'); }
  async redo(): Promise<boolean> { return this.travel('redo'); }
  canUndo(): boolean { return this.pending.length > 0 || this.engineUndo; }
  canRedo(): boolean { return this.pending.length === 0 && this.engineRedo; }

  async save(path?: string): Promise<string | null> {
    if (this.closed) return null;
    await this.settle();
    const res = await post<{ saved?: string; rev?: number }>(docUrl(this.id, 'save'), path ? { path } : {});
    const rev = typeof res.rev === 'number' ? res.rev : this.confirmedRev;
    this.noteSaved(res.saved ?? path ?? this.filePath, rev, !(rev === this.confirmedRev && !this.pending.length));
    return this.filePath;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    await this.settle();
    try {
      await post(docUrl(this.id, 'close'));
    } finally {
      this.dispose();
    }
  }

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    for (const off of this.offs.splice(0)) off();
    if (this.gapTimer) clearTimeout(this.gapTimer);
    this.gapTimer = null;
    for (const w of this.waiters.splice(0)) w();
    this.listeners.clear();
  }

  derivedFor(fragment: Id): Derived['fragments'][string] | null {
    return this.latest?.fragments[fragment] ?? null;
  }

  protected send(p: Pending): void {
    if (this.live.connected && this.live.send({ t: 'tx', doc: this.id, tx: p.tx })) p.via = 'live';
  }

  private async travel(kind: 'undo' | 'redo'): Promise<boolean> {
    if (this.closed) return false;
    await this.settle();
    try {
      const res = await post<{ tx?: Transaction; rev?: number; nothing?: boolean }>(docUrl(this.id, kind), this.live.clientId ? { client: this.live.clientId } : {});
      if (!res.tx || typeof res.rev !== 'number') return false;
      this.arrive(res.rev, { tx: res.tx });
      return true;
    } catch {
      return false;
    }
  }

  private onTx(m: LiveMessage): void {
    if (m.doc !== this.id || this.closed) return;
    const tx = m.tx as Transaction | undefined;
    if (!tx || !Array.isArray(tx.ops)) return;
    this.arrive(Number(m.rev), { tx, meta: m });
  }

  private onAck(m: LiveMessage): void {
    if (this.closed || (m.doc !== undefined && m.doc !== this.id)) return;
    const id = m.id as Id;
    if (this.pendingIndex(id) < 0) return;
    this.arrive(Number(m.rev), { ack: id });
  }

  private onReject(m: LiveMessage): void {
    if (this.closed || (m.doc !== undefined && m.doc !== this.id)) return;
    const errors = Array.isArray(m.errors) ? m.errors.map(String) : ['the engine refused the change'];
    this.reject(m.id as Id, errors);
  }

  private onDerived(m: LiveMessage): void {
    if (m.doc !== this.id || this.closed) return;
    const d = m.derived as Derived | undefined;
    const rev = Number(m.rev ?? d?.rev);
    if (!d || !Number.isFinite(rev)) return;
    if (rev < this.confirmedRev) return;
    if (rev > this.confirmedRev) {
      this.early.set(rev, d);
      for (const k of [...this.early.keys()].sort((a, b) => a - b).slice(0, Math.max(0, this.early.size - EARLY_DERIVED))) this.early.delete(k);
      return;
    }
    this.latest = d;
    this.emit({ type: 'derived', derived: d });
  }

  private onSaved(m: LiveMessage): void {
    if (m.doc !== this.id || this.closed) return;
    const rev = Number(m.rev);
    this.noteSaved(typeof m.path === 'string' ? m.path : this.filePath, Number.isFinite(rev) ? rev : this.confirmedRev, m.dirty === true);
  }

  private savedKey = '';

  private noteSaved(path: string | null, rev: number, dirty: boolean): void {
    this.filePath = path;
    this.setDirty(dirty || this.pending.length > 0 || rev < this.confirmedRev);
    const key = `${rev}|${path ?? ''}`;
    if (key === this.savedKey) return;
    this.savedKey = key;
    this.emit({ type: 'saved', path });
  }

  protected arrive(rev: number, part: Arrival): void {
    if (!Number.isFinite(rev) || this.closed) return;
    if (rev <= this.confirmedRev) {
      if (rev === this.confirmedRev && part.meta) this.takeMeta(part.meta);
      const id = part.ack ?? part.tx?.id;
      if (id && this.pendingIndex(id) >= 0) this.dropIncluded(id);
      return;
    }
    const slot = this.slots.get(rev) ?? { acks: [] };
    if (part.tx) slot.tx = part.tx;
    if (part.meta) slot.meta = part.meta;
    if (part.ack && !slot.acks.includes(part.ack)) slot.acks.push(part.ack);
    this.slots.set(rev, slot);
    this.drain();
  }

  private drain(): void {
    for (;;) {
      const rev = this.confirmedRev + 1;
      const slot = this.slots.get(rev);
      if (!slot) break;
      const ackable = slot.acks.find((id) => this.pendingIndex(id) >= 0);
      if (!slot.tx && !ackable) break;
      this.slots.delete(rev);
      const ok = slot.tx ? this.take(slot.tx) : this.confirm(ackable!);
      if (!ok) { this.lostTrack(); return; }
      this.confirmedRev = rev;
      if (slot.meta) this.takeMeta(slot.meta);
      for (const id of slot.acks) if (this.pendingIndex(id) >= 0) this.dropIncluded(id);
    }
    const d = this.early.get(this.confirmedRev);
    for (const k of [...this.early.keys()]) if (k <= this.confirmedRev) this.early.delete(k);
    if (d) {
      this.latest = d;
      this.emit({ type: 'derived', derived: d });
    }
    this.watchGap();
    this.checkSettled();
  }

  private take(tx: Transaction): boolean {
    const i = this.pendingIndex(tx.id);
    if (i >= 0) return this.confirm(tx.id);
    try {
      this.confirmed = applyTransaction(this.confirmed, tx, { validate: false }).doc;
    } catch {
      return false;
    }
    this.setDirty(true);
    if (!this.pending.length) {
      this.current = this.confirmed;
      this.refreshPreview();
      this.emit({ type: 'tx', tx, local: false });
      return true;
    }
    this.rebase(tx);
    return true;
  }

  private confirm(id: Id): boolean {
    const i = this.pendingIndex(id);
    if (i < 0) return false;
    const p = this.pending[i];
    try {
      this.confirmed = applyOps(this.confirmed, p.tx.ops).doc;
    } catch {
      return false;
    }
    this.pending.splice(i, 1);
    if (i > 0) this.rebase(null);
    return true;
  }

  private dropIncluded(id: Id): void {
    const i = this.pendingIndex(id);
    if (i < 0) return;
    this.pending.splice(i, 1);
    this.rebase(null);
  }

  private reject(id: Id, errors: string[]): void {
    const i = this.pendingIndex(id);
    if (i < 0) return;
    const p = this.pending[i];
    let undone = false;
    if (i === this.pending.length - 1) {
      try {
        this.current = applyOps(this.current, p.tx.inverse).doc;
        this.pending.pop();
        undone = true;
        this.emit({ type: 'tx', tx: { ...p.tx, ops: p.tx.inverse, inverse: p.tx.ops }, local: true });
        this.refreshPreview();
      } catch {
        undone = false;
      }
    }
    if (!undone) {
      this.pending.splice(this.pendingIndex(id), 1);
      this.rebase(null);
    }
    this.emit({ type: 'rejected', tx: p.tx, errors });
    this.checkSettled();
  }

  private rebase(remote: Transaction | null): void {
    const oldOps = this.pending.flatMap((p) => p.tx.ops);
    const dropped = this.restack();
    const ops = [...inverseOf(oldOps), ...(remote?.ops ?? []), ...this.pending.flatMap((p) => p.tx.ops)];
    const base = remote ?? { id: newId('x'), label: 'Rebase', origin: 'system' as const, ops: [], inverse: [], at: nowIso() };
    this.refreshPreview();
    this.emit({ type: 'tx', tx: { ...base, ops, inverse: inverseOf(ops) }, local: !remote });
    for (const d of dropped) this.emit({ type: 'rejected', tx: d.tx, errors: d.errors });
  }

  private restack(): { tx: Transaction; errors: string[] }[] {
    let doc = this.confirmed;
    const kept: Pending[] = [];
    const dropped: { tx: Transaction; errors: string[] }[] = [];
    for (const p of this.pending) {
      try {
        const r = applyOps(doc, p.tx.ops);
        doc = r.doc;
        p.tx = { ...p.tx, ops: r.ops, inverse: inverseOf(r.ops) };
        kept.push(p);
      } catch (e) {
        dropped.push({ tx: p.tx, errors: errorsOf(e) });
      }
    }
    this.pending = kept;
    this.current = doc;
    return dropped;
  }

  protected lostTrack(): void {
    console.warn(`[doc ${this.id}] lost track of revision ${this.confirmedRev + 1}`);
  }

  protected watchGap(): void {
    if (!this.slots.size) {
      if (this.gapTimer) clearTimeout(this.gapTimer);
      this.gapTimer = null;
      return;
    }
    if (this.gapTimer) return;
    this.gapTimer = setTimeout(() => {
      this.gapTimer = null;
      if (this.slots.size) this.lostTrack();
    }, GAP_MS);
  }

  private takeMeta(m: LiveMessage): void {
    if (typeof m.canUndo === 'boolean') this.engineUndo = m.canUndo;
    if (typeof m.canRedo === 'boolean') this.engineRedo = m.canRedo;
  }

  private refreshPreview(): void {
    if (!this.previewOps) return;
    this.previewDoc = this.tryApply(this.current, this.previewOps);
    if (!this.previewDoc) this.previewOps = null;
    this.emit({ type: 'preview' });
  }

  private tryApply(doc: FormChemDocument, ops: Op[]): FormChemDocument | null {
    try {
      return applyOps(doc, ops).doc;
    } catch {
      return null;
    }
  }

  private pendingIndex(id: Id): number {
    return this.pending.findIndex((p) => p.tx.id === id);
  }

  private setDirty(dirty: boolean): void {
    if (dirty === this.isDirty) return;
    this.isDirty = dirty;
    this.emit({ type: 'dirty', dirty });
  }

  protected settle(): Promise<void> {
    if (!this.pending.length || this.closed) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(done, SETTLE_MS);
      function done(): void { clearTimeout(timer); resolve(); }
      this.waiters.push(done);
    });
  }

  private checkSettled(): void {
    if (this.pending.length) return;
    for (const w of this.waiters.splice(0)) w();
  }

  protected emit(e: DocEvent): void {
    for (const fn of [...this.listeners]) {
      try { fn(e); } catch (err) { console.error(`[doc ${this.id}] listener failed`, err); }
    }
  }
}
