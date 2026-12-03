import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, q, setChecked, setDisabled, setHidden, setText, setValue } from './dom';

export interface ScaleRequest { bondLength: number | null; labels: boolean; page: boolean }
export interface ScaleAnswer { percent?: number; bondLength?: number; labels: boolean }

export const PERCENT_MIN = 5;
export const PERCENT_MAX = 2000;

const fmt = (v: number, digits: number): string => String(Math.round(v * 10 ** digits) / 10 ** digits);

class ScaleDialog extends Dialog {
  private readonly percent: HTMLInputElement;
  private readonly bond: HTMLInputElement;
  private readonly bondRow: HTMLElement;
  private readonly labels: HTMLInputElement;
  private readonly now: HTMLElement;
  private readonly scope: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private base: number | null = null;
  private by: 'percent' | 'bond' = 'percent';
  private resolve: ((v: ScaleAnswer | null) => void) | null = null;

  constructor() {
    super(t('Scale'), 420);
    const num = (unit: string, max: number): HTMLElement =>
      el(`<span class="fc-scale-num"><input class="fc-input" type="number" inputmode="decimal" min="0" max="${max}" step="any"><span class="fc-scale-unit">${unit}</span></span>`);
    this.now = el('<p class="fc-note fc-scale-now"></p>');
    this.body.appendChild(this.now);
    const pct = num('%', PERCENT_MAX);
    this.percent = q<HTMLInputElement>(pct, 'input');
    this.field(t('Scale'), pct);
    const bl = num('pt', 1000);
    this.bond = q<HTMLInputElement>(bl, 'input');
    this.bondRow = this.field(t('Bond length'), bl);
    this.labels = el<HTMLInputElement>('<input type="checkbox">');
    const check = el('<label class="fc-check fc-scale-labels"></label>');
    check.appendChild(this.labels);
    check.appendChild(document.createTextNode(t('Scale labels and text with structures')));
    this.body.appendChild(check);
    this.scope = el('<p class="fc-note fc-scale-scope"></p>');
    this.body.appendChild(this.scope);
    this.percent.addEventListener('input', () => { this.by = 'percent'; this.sync(); });
    this.bond.addEventListener('input', () => { this.by = 'bond'; this.sync(); });
    for (const input of [this.percent, this.bond]) {
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!this.ok.disabled) this.ok.click(); } });
    }
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Scale'), 'primary', () => this.finish(this.answer()));
    this.onClose = () => this.finish(null);
  }

  ask(req: ScaleRequest): Promise<ScaleAnswer | null> {
    this.resolve?.(null);
    this.base = req.bondLength;
    this.by = 'percent';
    this.percent.value = '100';
    this.bond.value = this.base ? fmt(this.base, 2) : '';
    setChecked(this.labels, req.labels);
    setText(this.now, this.base ? `${t('Bond length now')}: ${fmt(this.base, 2)} pt` : '');
    setHidden(this.now, !this.base);
    setHidden(this.bondRow, !this.base);
    setText(this.scope, `${req.page ? t('Nothing is selected, so every structure on the page is scaled about its own centre.') : t('The selection is scaled about its centre.')} ${t('Zoom only changes the view, not the drawing.')}`);
    this.sync();
    this.open(this.percent);
    this.percent.select();
    return new Promise((r) => { this.resolve = r; });
  }

  private value(input: HTMLInputElement): number | null {
    const n = Number.parseFloat(input.value);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  private factor(): number | null {
    if (this.by === 'bond') {
      const b = this.value(this.bond);
      return b && this.base ? b / this.base : null;
    }
    const p = this.value(this.percent);
    return p ? p / 100 : null;
  }

  private sync(): void {
    const k = this.factor();
    if (k && this.base) {
      if (this.by === 'percent') setValue(this.bond, fmt(this.base * k, 2));
      else setValue(this.percent, fmt(k * 100, 1));
    }
    const ok = k !== null && k * 100 >= PERCENT_MIN && k * 100 <= PERCENT_MAX;
    setDisabled(this.ok, !ok);
  }

  private answer(): ScaleAnswer | null {
    const labels = this.labels.checked;
    if (this.by === 'bond') {
      const b = this.value(this.bond);
      return b ? { bondLength: b, labels } : null;
    }
    const p = this.value(this.percent);
    return p ? { percent: p, labels } : null;
  }

  private finish(v: ScaleAnswer | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: ScaleDialog | null = null;

export function askScale(req: ScaleRequest): Promise<ScaleAnswer | null> {
  dialog ??= new ScaleDialog();
  return dialog.ask(req);
}
