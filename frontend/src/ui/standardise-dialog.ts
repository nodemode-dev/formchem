import { standardiseApi, type StandardiseResult, type StandardiseStep } from '../engine/standardise-api';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, patchList, q, setAttr, setChecked, setClass, setDisabled, setHidden, setText, setTitle } from './dom';

export interface StandardiseRequest {
  page: boolean;
  count: number;
  preview(steps: string[], signal: AbortSignal): Promise<StandardiseResult>;
}

const STORE_KEY = 'formchem.standardise.steps';
const PREVIEW_MS = 180;

interface StepRow { box: HTMLInputElement; out: HTMLElement }

function saved(): string[] | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
    return Array.isArray(v) && v.every((s) => typeof s === 'string') ? (v as string[]) : null;
  } catch {
    return null;
  }
}

function remember(steps: string[]): boolean {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(steps));
    return true;
  } catch {
    return false;
  }
}

class StandardiseDialog extends Dialog {
  private readonly scope: HTMLElement;
  private readonly list: HTMLElement;
  private readonly before: HTMLElement;
  private readonly after: HTMLElement;
  private readonly status: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private readonly rows = new Map<string, StepRow>();
  private steps: StandardiseStep[] = [];
  private req: StandardiseRequest | null = null;
  private abort: AbortController | null = null;
  private timer = 0;
  private resolve: ((v: string[] | null) => void) | null = null;

  constructor() {
    super(t('Standardise'), 560);
    this.scope = el('<p class="fc-note fc-std-scope"></p>');
    this.list = el(`<fieldset class="fc-std-steps"><legend class="fc-std-legend">${t('Steps')}</legend></fieldset>`);
    const preview = el(`<div class="fc-std-preview"><span class="fc-std-key">${t('Before')}</span><code class="fc-std-smiles" data-before></code><span class="fc-std-key">${t('After')}</span><code class="fc-std-smiles" data-after></code></div>`);
    this.before = q(preview, '[data-before]');
    this.after = q(preview, '[data-after]');
    this.status = el('<p class="fc-note fc-std-status" role="status" aria-live="polite"></p>');
    this.body.append(this.scope, this.list, preview, this.status);
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Apply'), 'primary', () => this.finish(this.chosen()));
    this.onClose = () => this.finish(null);
  }

  private build(steps: StandardiseStep[]): void {
    if (this.steps.length) return;
    this.steps = steps;
    for (const s of steps) {
      const row = el(`<label class="fc-check fc-std-step"><input type="checkbox"><span class="fc-std-label"></span><span class="fc-std-out"></span></label>`);
      const box = q<HTMLInputElement>(row, 'input');
      setText(q(row, '.fc-std-label'), t(s.label));
      setTitle(row, s.method);
      box.value = s.step;
      box.addEventListener('change', () => this.schedule());
      this.rows.set(s.step, { box, out: q(row, '.fc-std-out') });
      this.list.appendChild(row);
    }
  }

  async ask(req: StandardiseRequest): Promise<string[] | null> {
    this.resolve?.(null);
    this.req = req;
    this.build(await standardiseApi.steps());
    const keep = new Set(saved() ?? this.steps.filter((s) => s.byDefault).map((s) => s.step));
    for (const [step, row] of this.rows) setChecked(row.box, keep.has(step));
    const n = req.count;
    setText(this.scope, req.page
      ? `${t('Nothing is selected, so every structure on the page is standardised together')} (${n}).`
      : `${t('The selected structures are standardised together')} (${n}).`);
    this.paint(null, '');
    this.open(this.ok);
    this.schedule(0);
    return new Promise((r) => { this.resolve = r; });
  }

  private chosen(): string[] {
    return this.steps.map((s) => s.step).filter((s) => this.rows.get(s)?.box.checked);
  }

  private schedule(delay = PREVIEW_MS): void {
    window.clearTimeout(this.timer);
    this.abort?.abort();
    setDisabled(this.ok, true);
    setClass(this.status, 'is-busy', true);
    this.timer = window.setTimeout(() => { void this.preview(); }, delay);
  }

  private async preview(): Promise<void> {
    const req = this.req;
    const steps = this.chosen();
    if (!req || !this.isOpen) return;
    if (!steps.length) {
      this.paint(null, t('Choose at least one step.'));
      return;
    }
    const ctl = new AbortController();
    this.abort = ctl;
    try {
      const res = await req.preview(steps, ctl.signal);
      if (ctl.signal.aborted || this.req !== req) return;
      const note = res.warnings[0]?.text ?? '';
      this.paint(res, res.changed ? note : `${t('Already standard: nothing would change.')}${note ? ` ${t(note)}` : ''}`);
    } catch (e) {
      if (ctl.signal.aborted) return;
      this.paint(null, e instanceof Error ? e.message : String(e));
    }
  }

  private paint(res: StandardiseResult | null, status: string): void {
    const done = new Map((res?.steps ?? []).map((s) => [s.step, s]));
    for (const [step, row] of this.rows) {
      const s = done.get(step);
      const parts = !row.box.checked || !s ? [] : s.error ? [s.error] : s.changed ? s.detail.split('; ') : [t('no change')];
      patchList(row.out, parts.map((p, i) => ({ p, i })), {
        key: (x) => String(x.i),
        create: (x) => { const n = document.createElement('span'); n.className = 'fc-std-part'; setText(n, x.p); return n; },
        update: (n, x) => setText(n, x.p),
      });
      setClass(row.out, 'is-changed', !!s?.changed);
      setClass(row.out, 'is-error', !!s?.error);
    }
    setText(this.before, res?.before ?? '');
    setText(this.after, res?.after ?? '');
    setAttr(this.after, 'data-same', res && !res.changed ? '' : null);
    setText(this.status, status);
    setHidden(this.status, !status);
    setClass(this.status, 'is-busy', false);
    setDisabled(this.ok, !res?.changed);
  }

  private finish(v: string[] | null): void {
    window.clearTimeout(this.timer);
    this.abort?.abort();
    const r = this.resolve;
    this.resolve = null;
    this.req = null;
    if (v) remember(v);
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: StandardiseDialog | null = null;

export function askStandardise(req: StandardiseRequest): Promise<string[] | null> {
  dialog ??= new StandardiseDialog();
  return dialog.ask(req);
}
