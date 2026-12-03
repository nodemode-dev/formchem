import { WINDOW_TOOLS, type AgentCall, type AgentCalls } from '../app/agent-calls';
import { t } from '../i18n';
import { el, escapeHtml, q, setAttr, setClass, setHidden, setText, setTitle } from './dom';
import { icon } from './icons';
import { toast } from './toast';

export const LINGER_MS = 3000;
const LOOK_BACK = 40;

export interface ChipHooks {
  activeDoc(): string | null;
  openActivity(call: AgentCall): void;
}

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

export class AgentChip {
  readonly root: HTMLElement;
  private readonly main: HTMLButtonElement;
  private readonly stop: HTMLButtonElement;
  private readonly text: HTMLElement;
  private readonly touched = new Map<string, number>();
  private shown: AgentCall | null = null;
  private timer = 0;

  constructor(slot: HTMLElement, private readonly stage: HTMLElement, private readonly store: AgentCalls, private readonly hooks: ChipHooks) {
    this.root = el(`<span class="fc-agent-chip" role="status" hidden>
<button type="button" class="fc-agent-chip-main"><span class="fc-agent-chip-dot" aria-hidden="true"></span><span class="fc-agent-chip-text" translate="no"></span></button>
<button type="button" class="fc-agent-chip-stop">${icon('stop', 12)}<span>${escapeHtml(t('Stop'))}</span></button>
</span>`);
    this.main = q<HTMLButtonElement>(this.root, '.fc-agent-chip-main');
    this.stop = q<HTMLButtonElement>(this.root, '.fc-agent-chip-stop');
    this.text = q(this.root, '.fc-agent-chip-text');
    slot.appendChild(this.root);
    this.main.addEventListener('click', () => { if (this.shown) this.hooks.openActivity(this.shown); });
    this.stop.addEventListener('click', () => this.stopShown());
    store.on((e) => {
      if (e.kind === 'call' && e.call.writes && e.call.status !== 'running' && e.call.txs > 0 && !e.call.undone && (e.touched.length || e.ended)) this.touched.set(e.call.id, performance.now());
      if (e.kind === 'reset') this.touched.clear();
      this.sync();
    });
  }

  sync(): void {
    window.clearTimeout(this.timer);
    this.timer = 0;
    const now = performance.now();
    const active = this.hooks.activeDoc();
    let pick: AgentCall | null = null;
    let soonest = Infinity;
    for (const c of this.store.list().slice(0, LOOK_BACK)) {
      if (!c.writes || c.undone || this.store.isStopped(c.agent) || !active) continue;
      if (c.doc ? c.doc !== active : !WINDOW_TOOLS.has(c.tool)) continue;
      const until = (this.touched.get(c.id) ?? -Infinity) + LINGER_MS;
      if (c.status !== 'running' && until <= now) continue;
      if (c.status !== 'running') soonest = Math.min(soonest, until);
      pick ??= c;
    }
    for (const [id, at] of [...this.touched]) if (at + LINGER_MS <= now) this.touched.delete(id);
    this.shown = pick;
    setHidden(this.root, !pick);
    setClass(this.stage, 'is-agent-editing', !!pick);
    setClass(this.root, 'is-running', pick?.status === 'running');
    if (pick) {
      const words = pick.status === 'running' ? t('{agent} is editing') : t('{agent} just edited');
      setText(this.text, words.replace('{agent}', pick.agent));
      setTitle(this.main, t('Show what {agent} did in Agent activity').replace('{agent}', pick.agent));
      const stopWords = t('Stop {agent}: refuse its next calls').replace('{agent}', pick.agent);
      setTitle(this.stop, stopWords);
      setAttr(this.stop, 'aria-label', stopWords);
    }
    if (soonest !== Infinity) this.timer = window.setTimeout(() => this.sync(), Math.max(16, soonest - now + 16));
  }

  private stopShown(): void {
    const call = this.shown;
    if (!call) return;
    void this.store.stop(call.agent)
      .then(() => toast(t('Stopped {agent}. Its calls are refused until you allow it again in Agent activity.').replace('{agent}', call.agent)))
      .catch((e) => toast(`${t('Could not stop the agent:')} ${errText(e)}`, 'error'));
  }
}
