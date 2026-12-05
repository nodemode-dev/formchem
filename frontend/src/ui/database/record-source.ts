import { databaseApi, type Row } from '../../engine/database-api';

export const BLOCK = 100;
const ALL_PAGE = 500;
const MAX_LOADS = 3;

export interface SourceQuery { db: string | null; hitlist: number | null; sort: string | null; desc: boolean }
export interface SourceEvent { total: boolean; from?: number; to?: number; reset?: boolean }
export type SourceListener = (e: SourceEvent) => void;

export class RecordSource {
  private q: SourceQuery = { db: null, hitlist: null, sort: null, desc: false };
  private count = 0;
  private loadedOnce = false;
  private failedText: string | null = null;
  private readonly blocks = new Map<number, Row[]>();
  private readonly stale = new Set<number>();
  private readonly loading = new Map<number, AbortController>();
  private readonly queue: number[] = [];
  private readonly index = new Map<string, number>();
  private readonly listeners = new Set<SourceListener>();
  private wantFrom = 0;
  private wantTo = BLOCK;
  private gen = 0;
  scored = false;

  get total(): number { return this.count; }
  get ready(): boolean { return this.loadedOnce; }
  get error(): string | null { return this.failedText; }
  query(): SourceQuery { return { ...this.q }; }

  onChange(fn: SourceListener): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  set(next: Partial<SourceQuery>): void {
    const q = { ...this.q, ...next };
    if (q.db === this.q.db && q.hitlist === this.q.hitlist && q.sort === this.q.sort && q.desc === this.q.desc) return;
    const sameDb = q.db === this.q.db;
    const sameList = sameDb && q.hitlist === this.q.hitlist;
    this.q = q;
    this.gen++;
    this.abortAll();
    if (sameList) {
      for (const b of this.blocks.keys()) this.stale.add(b);
    } else {
      this.blocks.clear();
      this.stale.clear();
      this.index.clear();
      this.count = 0;
      this.loadedOnce = false;
      this.scored = false;
    }
    this.failedText = null;
    this.emit({ total: true, reset: !sameList });
    if (q.db) this.ensure(this.wantFrom, this.wantTo);
  }

  rowAt(i: number): Row | undefined {
    return this.blocks.get(Math.floor(i / BLOCK))?.[i % BLOCK];
  }

  uidAt(i: number): string | undefined { return this.rowAt(i)?.uid; }

  indexOf(uid: string): number { return this.index.get(uid) ?? -1; }

  rowOf(uid: string): Row | undefined {
    const i = this.index.get(uid);
    const row = i === undefined ? undefined : this.rowAt(i);
    return row?.uid === uid ? row : undefined;
  }

  isStale(i: number): boolean { return this.stale.has(Math.floor(i / BLOCK)); }

  ensure(from: number, to: number): void {
    this.wantFrom = Math.max(0, from);
    this.wantTo = Math.max(this.wantFrom, to);
    if (!this.q.db) return;
    const first = Math.floor(this.wantFrom / BLOCK);
    const last = Math.max(first, Math.floor(Math.max(this.wantFrom, this.wantTo - 1) / BLOCK));
    for (const [b, ctl] of this.loading) if (b < first - 1 || b > last + 1) { ctl.abort(); this.loading.delete(b); }
    this.queue.length = 0;
    for (let b = first; b <= last; b++) {
      if (this.loadedOnce && b * BLOCK >= this.count && b > 0) break;
      if ((!this.blocks.has(b) || this.stale.has(b)) && !this.loading.has(b)) this.queue.push(b);
    }
    this.pump();
  }

  refresh(uids?: readonly string[]): void {
    if (!this.q.db) return;
    const known = uids?.length ? uids.every((u) => this.index.has(u)) : false;
    if (known && uids) {
      for (const u of uids) this.stale.add(Math.floor((this.index.get(u) ?? 0) / BLOCK));
    } else {
      for (const b of this.blocks.keys()) this.stale.add(b);
      if (!this.blocks.size) this.loadedOnce = false;
    }
    this.gen++;
    this.abortAll();
    this.ensure(this.wantFrom, this.wantTo);
  }

  patchRow(row: Row): void {
    const i = this.index.get(row.uid);
    if (i === undefined) return;
    const block = this.blocks.get(Math.floor(i / BLOCK));
    if (!block || block[i % BLOCK]?.uid !== row.uid) return;
    block[i % BLOCK] = { ...row, score: block[i % BLOCK].score };
    this.emit({ total: false, from: i, to: i + 1 });
  }

  async allUids(): Promise<string[]> {
    const db = this.q.db;
    if (!db) return [];
    const gen = this.gen;
    const out: string[] = [];
    let offset = 0;
    let total = Infinity;
    while (offset < total) {
      const r = await databaseApi.records(db, { hitlist: this.q.hitlist ?? undefined, offset, limit: ALL_PAGE, sort: this.q.sort ?? undefined, desc: this.q.desc || undefined });
      if (gen !== this.gen) return out;
      total = r.total;
      for (const row of r.rows) out.push(row.uid);
      if (!r.rows.length) break;
      offset += r.rows.length;
    }
    return out;
  }

  private pump(): void {
    while (this.loading.size < MAX_LOADS && this.queue.length) {
      const b = this.queue.shift()!;
      if (!this.loading.has(b)) void this.load(b);
    }
  }

  private async load(b: number): Promise<void> {
    const db = this.q.db;
    if (!db) return;
    const gen = this.gen;
    const ctl = new AbortController();
    this.loading.set(b, ctl);
    try {
      const r = await databaseApi.records(db, {
        hitlist: this.q.hitlist ?? undefined, offset: b * BLOCK, limit: BLOCK, sort: this.q.sort ?? undefined, desc: this.q.desc || undefined,
      }, ctl.signal);
      if (gen !== this.gen) return;
      const old = this.blocks.get(b);
      if (old) for (let k = 0; k < old.length; k++) if (this.index.get(old[k].uid) === b * BLOCK + k) this.index.delete(old[k].uid);
      this.blocks.set(b, r.rows);
      this.stale.delete(b);
      r.rows.forEach((row, k) => this.index.set(row.uid, b * BLOCK + k));
      const totalChanged = r.total !== this.count || !this.loadedOnce;
      this.count = r.total;
      this.loadedOnce = true;
      this.failedText = null;
      if (b === 0 || r.rows.some((row) => typeof row.score === 'number')) this.scored = r.rows.some((row) => typeof row.score === 'number');
      if (totalChanged) this.trim();
      this.emit({ total: totalChanged, from: b * BLOCK, to: b * BLOCK + Math.max(r.rows.length, old?.length ?? 0) });
    } catch (e) {
      if (ctl.signal.aborted || gen !== this.gen) return;
      this.failedText = e instanceof Error ? e.message : String(e);
      this.loadedOnce = true;
      this.emit({ total: true });
    } finally {
      if (this.loading.get(b) === ctl) this.loading.delete(b);
      if (gen === this.gen) this.pump();
    }
  }

  private trim(): void {
    const last = Math.ceil(this.count / BLOCK);
    for (const b of [...this.blocks.keys()]) {
      if (b < last) continue;
      for (const row of this.blocks.get(b) ?? []) this.index.delete(row.uid);
      this.blocks.delete(b);
      this.stale.delete(b);
    }
  }

  private abortAll(): void {
    for (const ctl of this.loading.values()) ctl.abort();
    this.loading.clear();
    this.queue.length = 0;
  }

  private emit(e: SourceEvent): void {
    for (const fn of this.listeners) fn(e);
  }
}
