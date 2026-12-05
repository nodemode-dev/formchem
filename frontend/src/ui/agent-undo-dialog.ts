import '../styles/pages.css';
import type { AgentStep } from '../engine/client';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, q, setDisabled, setText } from './dom';

const timeOf = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try { return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d); } catch { return d.toISOString().slice(11, 19); }
};

class AgentUndoDialog extends Dialog {
  private readonly list: HTMLSelectElement;
  private readonly note: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private steps: AgentStep[] = [];
  private resolve: ((v: AgentStep | null) => void) | null = null;

  constructor() {
    super(t('Undo Agent Changes'), 520);
    const box = el(`<div class="fc-pagesetup"><p class="fc-pagesetup-note">${t('Choose the first agent step to take back. Every step from it to now is undone as separate steps, so Redo can bring them back.')}</p>
<select class="fc-input" size="10" aria-label="${t('Agent steps, newest first')}"></select><p class="fc-pagesetup-note" aria-live="polite"></p></div>`);
    this.list = q<HTMLSelectElement>(box, 'select');
    this.note = q(box, 'p[aria-live]');
    this.body.appendChild(box);
    this.list.addEventListener('change', () => this.sync());
    this.list.addEventListener('dblclick', () => { if (!this.ok.disabled) this.ok.click(); });
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Undo'), 'primary', () => this.finish(this.steps[this.list.selectedIndex] ?? null));
    this.onClose = () => this.finish(null);
  }

  ask(steps: AgentStep[]): Promise<AgentStep | null> {
    this.resolve?.(null);
    this.steps = steps;
    this.list.replaceChildren(...steps.map((s) => {
      const o = document.createElement('option');
      o.textContent = s.agent ? t(`${timeOf(s.at)}  ${s.label} (${s.agent})`) : t(`${timeOf(s.at)}  ${s.label}`);
      return o;
    }));
    this.list.selectedIndex = steps.length - 1;
    this.sync();
    this.open(this.list);
    return new Promise((r) => { this.resolve = r; });
  }

  private sync(): void {
    const s = this.steps[this.list.selectedIndex];
    setDisabled(this.ok, !s);
    if (!s) { setText(this.note, ''); return; }
    const agent = s.steps - s.user_steps;
    const text = s.user_steps
      ? t(`Goes back ${s.steps} steps: ${agent} by agents and ${s.user_steps} of yours made in between.`)
      : t(`Goes back ${s.steps} agent steps.`);
    setText(this.note, text);
  }

  private finish(v: AgentStep | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: AgentUndoDialog | null = null;

export function askAgentUndo(steps: AgentStep[]): Promise<AgentStep | null> {
  dialog ??= new AgentUndoDialog();
  return dialog.ask(steps);
}
