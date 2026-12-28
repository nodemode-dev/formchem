import { get, post } from '../io/api';
import { live as sharedLive, type LiveClient, type LiveMessage } from '../io/live';
import { DOCUMENTS, EngineDocumentClient, type DocumentInfo } from './client';
import type { Id, StyleOverride } from './model';

export interface RecentItem {
  id: string;
  name: string;
  path?: string;
  modified?: number | null;
  opened?: number | null;
  size?: number | null;
  exists?: boolean;
  thumb?: string;
  [extra: string]: unknown;
}

export interface OpenResult extends DocumentInfo {
  imported?: string;
  warnings?: unknown[];
  recovery?: { id: string };
}

type Fn<T> = (value: T) => void;

const RECENT_URL = '/api/library/recent';
const RECENT_DEBOUNCE_MS = 250;

function notify<T>(fns: Set<Fn<T>>, value: T): void {
  for (const fn of [...fns]) {
    try { fn(value); } catch (e) { console.error('[session] listener failed', e); }
  }
}

export class Session {
  private readonly docs = new Map<Id, EngineDocumentClient>();
  private readonly loading = new Map<Id, Promise<EngineDocumentClient>>();
  private mru: Id[] = [];
  private activeId: Id | null = null;
  private recentItems: RecentItem[] = [];
  private engineDocs: DocumentInfo[] = [];
  private readonly activeFns = new Set<Fn<EngineDocumentClient | null>>();
  private readonly docsFns = new Set<Fn<EngineDocumentClient[]>>();
  private readonly recentFns = new Set<Fn<RecentItem[]>>();
  private readonly offs: (() => void)[] = [];
  private recentTimer: ReturnType<typeof setTimeout> | null = null;
  private recentSeq = 0;

  constructor(private readonly live: LiveClient = sharedLive) {
    this.offs.push(
      live.on('closed', (m) => this.onClosed(m)),
      live.on('saved', () => this.refreshRecentSoon()),
      live.on('opened', () => this.refreshRecentSoon()),
      live.onReopen(() => this.refreshRecentSoon()),
      live.onQuiet(() => void this.catchUp()),
    );
  }

  private async catchUp(): Promise<void> {
    const res = await get<{ documents?: DocumentInfo[] }>(DOCUMENTS).catch(() => null);
    for (const info of res?.documents ?? []) {
      const c = this.docs.get(info.id);
      if (c && info.rev > c.rev) void c.resync();
    }
  }

  get active(): EngineDocumentClient | null { return this.activeId ? this.docs.get(this.activeId) ?? null : null; }
  get documents(): EngineDocumentClient[] { return [...this.docs.values()]; }
  get recent(): RecentItem[] { return this.recentItems; }
  get engineDocuments(): DocumentInfo[] { return this.engineDocs; }

  get(id: Id): EngineDocumentClient | undefined { return this.docs.get(id); }

  onActive(fn: Fn<EngineDocumentClient | null>): () => void {
    this.activeFns.add(fn);
    fn(this.active);
    return () => { this.activeFns.delete(fn); };
  }

  onDocuments(fn: Fn<EngineDocumentClient[]>): () => void {
    this.docsFns.add(fn);
    return () => { this.docsFns.delete(fn); };
  }

  onRecent(fn: Fn<RecentItem[]>): () => void {
    this.recentFns.add(fn);
    return () => { this.recentFns.delete(fn); };
  }

  async open(path: string, choose: () => Promise<'copy' | 'saved' | null>): Promise<EngineDocumentClient | null> {
    let info = await post<OpenResult>(`${DOCUMENTS}/open`, { path, ask: true });
    if (info.recovery) {
      const which = await choose();
      if (!which) return null;
      info = which === 'copy' ? await post<OpenResult>(`${DOCUMENTS}/recovery/${encodeURIComponent(info.recovery.id)}`) : await post<OpenResult>(`${DOCUMENTS}/open`, { path });
    }
    const client = await this.attach(info.id);
    this.activate(client.id);
    this.refreshRecentSoon();
    return client;
  }

  async create(opts: { title?: string; preset?: string; style?: StyleOverride } = {}): Promise<EngineDocumentClient> {
    const info = await post<DocumentInfo>(`${DOCUMENTS}/new`, opts);
    const client = await this.attach(info.id);
    this.activate(client.id);
    return client;
  }

  attach(id: Id): Promise<EngineDocumentClient> {
    const have = this.docs.get(id);
    if (have) return Promise.resolve(have);
    const busy = this.loading.get(id);
    if (busy) return busy;
    const p = EngineDocumentClient.open(id, this.live)
      .then((client) => {
        this.docs.set(id, client);
        notify(this.docsFns, this.documents);
        return client;
      })
      .finally(() => { this.loading.delete(id); });
    this.loading.set(id, p);
    return p;
  }

  activate(id: Id | null): void {
    if (id !== null && !this.docs.has(id)) return;
    if (id !== null) this.mru = [id, ...this.mru.filter((x) => x !== id)];
    if (id === this.activeId) return;
    this.activeId = id;
    notify(this.activeFns, this.active);
  }

  async close(id: Id | null = this.activeId): Promise<void> {
    if (!id) return;
    const client = this.docs.get(id);
    if (!client) return;
    await client.close();
    this.forget(id);
    this.refreshRecentSoon();
  }

  async list(): Promise<DocumentInfo[]> {
    const res = await get<{ documents?: DocumentInfo[] }>(DOCUMENTS);
    this.engineDocs = Array.isArray(res.documents) ? res.documents : [];
    return this.engineDocs;
  }

  async refreshRecent(): Promise<RecentItem[]> {
    const n = ++this.recentSeq;
    try {
      const res = await get<{ recent?: RecentItem[] }>(RECENT_URL);
      if (n === this.recentSeq) {
        this.recentItems = Array.isArray(res.recent) ? res.recent : [];
        notify(this.recentFns, this.recentItems);
      }
    } catch (e) {
      console.warn('[session] could not refresh the recent list', e);
    }
    return this.recentItems;
  }

  dispose(): void {
    for (const off of this.offs.splice(0)) off();
    if (this.recentTimer) clearTimeout(this.recentTimer);
    for (const c of this.docs.values()) c.dispose();
    this.docs.clear();
    this.mru = [];
    this.activeId = null;
  }

  private refreshRecentSoon(): void {
    if (this.recentTimer) clearTimeout(this.recentTimer);
    this.recentTimer = setTimeout(() => {
      this.recentTimer = null;
      void this.refreshRecent();
    }, RECENT_DEBOUNCE_MS);
  }

  private onClosed(m: LiveMessage): void {
    const id = typeof m.doc === 'string' ? m.doc : null;
    if (id) this.engineDocs = this.engineDocs.filter((d) => d.id !== id);
    if (!id || !this.docs.has(id)) return;
    this.docs.get(id)?.dispose();
    this.forget(id);
  }

  private forget(id: Id): void {
    this.engineDocs = this.engineDocs.filter((d) => d.id !== id);
    if (!this.docs.delete(id)) return;
    this.mru = this.mru.filter((x) => x !== id);
    notify(this.docsFns, this.documents);
    if (this.activeId === id) {
      this.activeId = null;
      this.activate(this.mru[0] ?? null);
      if (this.activeId === null) notify(this.activeFns, null);
    }
  }
}

export const session = new Session();
