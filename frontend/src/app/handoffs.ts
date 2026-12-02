import { t } from '../i18n';
import type { LiveClient, LiveMessage } from '../io/live';
import { flashHint } from '../ui/status';
import { toast } from '../ui/toast';

export interface Handoff { agent: string; state: string; note: string; at: string }

const STATE_WORDS: Record<string, string> = { working: 'is working', ready: 'is ready for you', question: 'has a question' };
const SHOWN_CAP = 3;

const current = new Map<string, Handoff>();
const shown = new Set<string>();

function parse(m: unknown): Handoff | null {
  if (!m || typeof m !== 'object') return null;
  const r = m as Record<string, unknown>;
  if (typeof r.agent !== 'string' || !r.agent || typeof r.state !== 'string') return null;
  return { agent: r.agent, state: r.state, note: typeof r.note === 'string' ? r.note : '', at: typeof r.at === 'string' ? r.at : '' };
}

function show(h: Handoff): void {
  const key = `${h.agent}\u0000${h.state}\u0000${h.at}\u0000${h.note}`;
  if (shown.has(key)) return;
  shown.add(key);
  const line = `${h.agent} ${t(STATE_WORDS[h.state] ?? h.state)}${h.note ? `: ${h.note}` : ''}`;
  toast(line);
  flashHint(line, 6000);
}

export const handoffs = (): Handoff[] => [...current.values()];

export function showHandoffs(live: LiveClient): () => void {
  const offOne = live.on('handoff', (m: LiveMessage) => {
    const h = parse(m);
    if (!h) return;
    if (h.state === 'clear') { current.delete(h.agent); return; }
    current.set(h.agent, h);
    show(h);
  });
  const offList = live.on('handoffs', (m: LiveMessage) => {
    const items = Array.isArray(m.items) ? m.items.map(parse).filter((h): h is Handoff => h !== null) : [];
    current.clear();
    for (const h of items) current.set(h.agent, h);
    for (const h of items.slice(0, SHOWN_CAP).reverse()) show(h);
  });
  const offStatus = live.onStatus((s) => { if (s === 'open') live.send({ t: 'handoffs' }); });
  return () => { offOne(); offList(); offStatus(); };
}
