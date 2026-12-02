import { streamTicket } from './window-key';

export interface LiveMessage { t: string; [k: string]: unknown }
export type LiveHandler = (msg: LiveMessage) => void;
export type LiveStatus = 'connecting' | 'open' | 'closed';

const KEEP_WHEN_OFFLINE = new Set(['hello', 'sub', 'unsub', 'ping']);

export class LiveClient {
  clientId = '';
  private ws: WebSocket | null = null;
  private status: LiveStatus = 'closed';
  private readonly handlers = new Map<string, Set<LiveHandler>>();
  private readonly statusHandlers = new Set<(s: LiveStatus) => void>();
  private queue: string[] = [];
  private retry = 0;
  private timer = 0;
  private wanted = false;

  constructor(private name = 'window', private readonly path = '/api/live') {}

  get connected(): boolean { return this.status === 'open'; }
  get state(): LiveStatus { return this.status; }

  connect(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.open();
  }

  close(): void {
    this.wanted = false;
    window.clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    if (ws) { ws.onclose = null; ws.close(); }
    this.setStatus('closed');
  }

  setName(name: string): void {
    if (name === this.name) return;
    this.name = name;
    this.send({ t: 'hello', kind: 'window', name });
  }

  on(type: string, handler: LiveHandler): () => void {
    let set = this.handlers.get(type);
    if (!set) { set = new Set(); this.handlers.set(type, set); }
    set.add(handler);
    return () => { set?.delete(handler); };
  }

  onStatus(handler: (s: LiveStatus) => void): () => void {
    this.statusHandlers.add(handler);
    handler(this.status);
    return () => { this.statusHandlers.delete(handler); };
  }

  send(msg: LiveMessage): boolean {
    const text = JSON.stringify(msg);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) { this.ws.send(text); return true; }
    if (!KEEP_WHEN_OFFLINE.has(msg.t)) this.queue.push(text);
    return false;
  }

  private open(): void {
    this.setStatus('connecting');
    void streamTicket().then((ticket) => this.dial(ticket));
  }

  private dial(ticket: string): void {
    if (!this.wanted) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${proto}://${location.host}${this.path}${ticket ? `?ticket=${encodeURIComponent(ticket)}` : ''}`);
    } catch {
      this.later();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify({ t: 'hello', kind: 'window', name: this.name }));
      for (const m of this.queue.splice(0)) ws.send(m);
      this.setStatus('open');
    };
    ws.onmessage = (ev) => {
      let msg: LiveMessage;
      try { msg = JSON.parse(String(ev.data)) as LiveMessage; } catch (e) { console.error('[live] bad message', e); return; }
      if (!msg || typeof msg.t !== 'string') return;
      if (msg.t === 'hello' && typeof msg.client === 'string') this.clientId = msg.client;
      this.emit(msg.t, msg);
      this.emit('*', msg);
    };
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      this.setStatus('closed');
      this.later();
    };
  }

  private later(): void {
    if (!this.wanted) return;
    const delay = Math.min(5000, 250 * 2 ** this.retry++);
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.open(), delay);
  }

  private emit(type: string, msg: LiveMessage): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const h of [...set]) {
      try { h(msg); } catch (e) { console.error(`[live] handler for ${type} failed`, e); }
    }
  }

  private setStatus(s: LiveStatus): void {
    if (s === this.status) return;
    this.status = s;
    for (const h of [...this.statusHandlers]) h(s);
  }
}

export const live = new LiveClient();
