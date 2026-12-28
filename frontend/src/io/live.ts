import { onAndroid } from '../ui/android';
import { streamTicket } from './window-key';

export interface LiveMessage { t: string; [k: string]: unknown }
export type LiveHandler = (msg: LiveMessage) => void;
export type LiveStatus = 'connecting' | 'open' | 'closed';

const KEEP_WHEN_OFFLINE = new Set(['hello', 'sub', 'unsub', 'ping', 'tx']);
const MUST_ARRIVE = new Set(['toolResult', 'consentAnswer']);
const BEAT_MS = 20000;
const PONG_MS = 3000;
const PONG_DESKTOP_MS = 15000;
const LATE_MS = 1000;
const OPEN_MS = 6000;
const OPEN_DESKTOP_MS = 20000;
const QUIET_MS = 200;

export function onReturn(fn: () => void): () => void {
  const seen = (): void => { if (document.visibilityState === 'visible') fn(); };
  const names = ['pageshow', 'focus', 'online', 'form-resume'];
  document.addEventListener('visibilitychange', seen);
  document.addEventListener('resume', seen);
  for (const n of names) window.addEventListener(n, seen);
  return () => {
    document.removeEventListener('visibilitychange', seen);
    document.removeEventListener('resume', seen);
    for (const n of names) window.removeEventListener(n, seen);
  };
}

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
  private beat = 0;
  private probe = 0;
  private opening = 0;
  private quiet = 0;
  private asked = 0;
  private turn = 0;
  private everOpen = false;
  private unproven: { text: string; after: number }[] = [];
  private unbind: (() => void) | null = null;
  private readonly reopenHandlers = new Set<() => void>();
  private readonly quietHandlers = new Set<() => void>();

  constructor(private name = 'window', private readonly path = '/api/live') {}

  get connected(): boolean { return this.status === 'open'; }
  get state(): LiveStatus { return this.status; }

  connect(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.unbind ??= onReturn(() => this.check());
    this.beat = window.setInterval(() => { if (document.visibilityState === 'visible') this.check(); }, BEAT_MS);
    this.open();
  }

  close(): void {
    this.wanted = false;
    window.clearTimeout(this.timer);
    window.clearInterval(this.beat);
    this.unbind?.();
    this.unbind = null;
    this.drop();
    this.setStatus('closed');
  }

  check(): void {
    if (!this.wanted) return;
    if (this.status === 'closed' || (this.ws && this.ws.readyState >= WebSocket.CLOSING)) { this.renew(); return; }
    if (this.status === 'open' && this.ws && !this.probe) this.ping(this.ws);
  }

  told(): void {
    this.check();
    if (this.quiet || !this.probe) return;
    this.quiet = window.setTimeout(() => {
      this.quiet = 0;
      if (this.probe) for (const h of [...this.quietHandlers]) h();
    }, QUIET_MS);
  }

  onQuiet(handler: () => void): () => void {
    this.quietHandlers.add(handler);
    return () => { this.quietHandlers.delete(handler); };
  }

  onReopen(handler: () => void): () => void {
    this.reopenHandlers.add(handler);
    return () => { this.reopenHandlers.delete(handler); };
  }

  private ping(ws: WebSocket): void {
    const n = ++this.asked;
    const sent = performance.now();
    const patience = onAndroid() ? PONG_MS : PONG_DESKTOP_MS;
    this.probe = window.setTimeout(() => {
      this.probe = 0;
      if (this.ws !== ws) return;
      if (performance.now() - sent > patience + LATE_MS) this.ping(ws);
      else this.renew();
    }, patience);
    ws.send(JSON.stringify({ t: 'ping', n }));
  }

  private heard(n: unknown): void {
    if (typeof n !== 'number') return;
    this.unproven = this.unproven.filter((m) => m.after >= n);
    if (n !== this.asked) return;
    window.clearTimeout(this.probe);
    this.probe = 0;
    if (this.unproven.length && this.ws) this.ping(this.ws);
  }

  private drop(): void {
    this.turn++;
    window.clearTimeout(this.probe);
    window.clearTimeout(this.opening);
    this.probe = this.opening = 0;
    this.queue.unshift(...this.unproven.splice(0).map((m) => m.text));
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }

  private lost(): void {
    this.drop();
    this.setStatus('closed');
    this.later();
  }

  private renew(): void {
    this.drop();
    window.clearTimeout(this.timer);
    this.retry = 0;
    this.setStatus('closed');
    this.open();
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
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(text);
      if (MUST_ARRIVE.has(msg.t)) this.unproven.push({ text, after: this.asked });
      if (msg.t === 'tx' || MUST_ARRIVE.has(msg.t)) this.check();
      return true;
    }
    if (!KEEP_WHEN_OFFLINE.has(msg.t)) this.queue.push(text);
    return false;
  }

  private open(): void {
    const turn = ++this.turn;
    window.clearTimeout(this.opening);
    this.opening = window.setTimeout(() => { if (this.turn === turn) this.lost(); }, onAndroid() ? OPEN_MS : OPEN_DESKTOP_MS);
    this.setStatus('connecting');
    void streamTicket().then((ticket) => { if (this.turn === turn) this.dial(ticket); });
  }

  private dial(ticket: string): void {
    if (!this.wanted) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${proto}://${location.host}${this.path}${ticket ? `?ticket=${encodeURIComponent(ticket)}` : ''}`);
    } catch {
      this.lost();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      window.clearTimeout(this.opening);
      this.opening = 0;
      this.retry = 0;
      for (const m of this.queue.splice(0)) ws.send(m);
      ws.send(JSON.stringify({ t: 'hello', kind: 'window', name: this.name, ...(this.clientId ? { was: this.clientId } : {}) }));
      const again = this.everOpen;
      this.everOpen = true;
      this.setStatus('open');
      if (again) for (const h of [...this.reopenHandlers]) h();
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let msg: LiveMessage;
      try { msg = JSON.parse(String(ev.data)) as LiveMessage; } catch (e) { console.error('[live] bad message', e); return; }
      if (!msg || typeof msg.t !== 'string') return;
      if (msg.t === 'pong') { this.heard(msg.n); return; }
      if (msg.t === 'hello' && typeof msg.client === 'string') this.clientId = msg.client;
      this.emit(msg.t, msg);
      this.emit('*', msg);
    };
    ws.onclose = () => { if (this.ws === ws) this.lost(); };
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
