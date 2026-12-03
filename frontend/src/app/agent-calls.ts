import { get, post } from '../io/api';
import type { LiveClient, LiveMessage } from '../io/live';

export type CallStatus = 'running' | 'ok' | 'error' | 'refused';

export interface AgentCall {
  id: string;
  agent: string;
  inapp: boolean;
  tool: string;
  args: string;
  started: number;
  ms: number | null;
  status: CallStatus;
  writes: boolean;
  doc: string | null;
  tx: string | null;
  txs: number;
  rev: number | null;
  objects: string[];
  note: string;
  undone: boolean;
}

export type CallsEvent =
  | { kind: 'call'; call: AgentCall; fresh: boolean; touched: string[]; ended: boolean }
  | { kind: 'reset' }
  | { kind: 'undoable'; doc: string }
  | { kind: 'access'; agent: string; state: string };

interface Listing { calls?: unknown[]; undoable?: Record<string, string>; stopped?: unknown[] }

const URL = '/api/agents';
export const CALLS_CAP = 400;
export const WINDOW_TOOLS: ReadonlySet<string> = new Set(['run_command', 'extension_command']);
const STATUSES: ReadonlySet<string> = new Set(['running', 'ok', 'error', 'refused']);

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function parse(raw: unknown): AgentCall | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!str(r.id) || !str(r.tool)) return null;
  return {
    id: str(r.id),
    agent: str(r.agent) || 'agent',
    inapp: r.inapp === true,
    tool: str(r.tool),
    args: str(r.args),
    started: num(r.started) ?? Date.now(),
    ms: num(r.ms),
    status: (STATUSES.has(str(r.status)) ? str(r.status) : 'ok') as CallStatus,
    writes: r.writes === true,
    doc: str(r.doc) || null,
    tx: str(r.tx) || null,
    txs: num(r.txs) ?? 0,
    rev: num(r.rev),
    objects: Array.isArray(r.objects) ? r.objects.filter((x): x is string => typeof x === 'string') : [],
    note: str(r.note),
    undone: r.undone === true,
  };
}

export class AgentCalls {
  private readonly byId = new Map<string, AgentCall>();
  private order: string[] = [];
  private readonly undoableByDoc = new Map<string, string>();
  private stoppedSet = new Set<string>();
  private readonly fns = new Set<(e: CallsEvent) => void>();
  private loaded = false;

  start(live: LiveClient): void {
    live.on('agentCall', (m: LiveMessage) => this.upsert(m.call));
    live.on('agentUndoable', (m: LiveMessage) => {
      const doc = str(m.doc);
      if (!doc) return;
      const call = str(m.call);
      if (call) this.undoableByDoc.set(doc, call); else this.undoableByDoc.delete(doc);
      this.emit({ kind: 'undoable', doc });
    });
    live.on('agentCallsCleared', (m: LiveMessage) => {
      const kept = new Set(Array.isArray(m.kept) ? m.kept.filter((x): x is string => typeof x === 'string') : []);
      for (const id of [...this.byId.keys()]) if (!kept.has(id)) this.byId.delete(id);
      this.order = this.order.filter((id) => kept.has(id));
      this.emit({ kind: 'reset' });
    });
    live.on('agentAccess', (m: LiveMessage) => {
      this.stoppedSet = new Set(Array.isArray(m.stopped) ? m.stopped.filter((x): x is string => typeof x === 'string') : []);
      this.emit({ kind: 'access', agent: str(m.agent), state: str(m.state) });
    });
    live.onStatus((s) => { if (s === 'open') void this.load(); });
  }

  on(fn: (e: CallsEvent) => void): () => void {
    this.fns.add(fn);
    return () => { this.fns.delete(fn); };
  }

  get ready(): boolean { return this.loaded; }
  get size(): number { return this.order.length; }

  list(): AgentCall[] {
    const out: AgentCall[] = [];
    for (const id of this.order) {
      const c = this.byId.get(id);
      if (c) out.push(c);
    }
    return out;
  }

  get(id: string): AgentCall | undefined { return this.byId.get(id); }

  agents(): string[] {
    const seen = new Set<string>();
    for (const c of this.byId.values()) seen.add(c.agent);
    for (const a of this.stoppedSet) seen.add(a);
    return [...seen].sort((a, b) => a.localeCompare(b));
  }

  stopped(): string[] { return [...this.stoppedSet].sort((a, b) => a.localeCompare(b)); }
  isStopped(agent: string): boolean { return this.stoppedSet.has(agent); }

  undoable(call: AgentCall): boolean {
    return !!call.doc && !call.undone && this.undoableByDoc.get(call.doc) === call.id;
  }

  async load(): Promise<void> {
    let said: Listing;
    try { said = await get<Listing>(`${URL}/calls`); } catch { return; }
    this.byId.clear();
    const calls = (said.calls ?? []).map(parse).filter((c): c is AgentCall => c !== null);
    for (const c of calls) this.byId.set(c.id, c);
    this.order = calls.map((c) => c.id);
    this.undoableByDoc.clear();
    for (const [doc, id] of Object.entries(said.undoable ?? {})) if (typeof id === 'string') this.undoableByDoc.set(doc, id);
    this.stoppedSet = new Set((said.stopped ?? []).filter((x): x is string => typeof x === 'string'));
    this.loaded = true;
    this.emit({ kind: 'reset' });
  }

  undo(id: string): Promise<unknown> { return post(`${URL}/calls/${encodeURIComponent(id)}/undo`, {}); }
  clear(): Promise<unknown> { return post(`${URL}/calls/clear`, {}); }
  stop(agent: string): Promise<unknown> { return post(`${URL}/stop`, { agent }); }
  allow(agent: string): Promise<unknown> { return post(`${URL}/allow`, { agent }); }

  private upsert(raw: unknown): void {
    const call = parse(raw);
    if (!call) return;
    const had = this.byId.get(call.id);
    const fresh = had === undefined;
    if (fresh) this.order.unshift(call.id);
    this.byId.set(call.id, call);
    while (this.order.length > CALLS_CAP) this.byId.delete(this.order.pop() as string);
    let touched: string[] = [];
    if (!had) touched = call.objects;
    else if (call.txs > had.txs) {
      const added = call.objects.filter((o) => !had.objects.includes(o));
      touched = added.length ? added : call.objects;
    }
    this.emit({ kind: 'call', call, fresh, touched, ended: call.status !== 'running' && (!had || had.status === 'running') });
  }

  private emit(e: CallsEvent): void {
    for (const fn of [...this.fns]) {
      try { fn(e); } catch (err) { console.error('[agent-calls] listener failed', err); }
    }
  }
}

export const agentCalls = new AgentCalls();
