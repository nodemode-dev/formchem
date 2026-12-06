import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, q, setChecked, setDisabled, setText } from './dom';

export interface RotateAnswer { degrees: number }

export const ANGLE_LIMIT = 360;

class RotateDialog extends Dialog {
  private readonly angle: HTMLInputElement;
  private readonly ccw: HTMLInputElement;
  private readonly cw: HTMLInputElement;
  private readonly scope: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private last = 90;
  private resolve: ((v: RotateAnswer | null) => void) | null = null;

  constructor() {
    super(t('Rotate by Angle'), 380);
    const box = el(`<span class="fc-scale-num"><input class="fc-input" type="number" inputmode="decimal" min="${-ANGLE_LIMIT}" max="${ANGLE_LIMIT}" step="any"><span class="fc-scale-unit">deg</span></span>`);
    this.angle = q<HTMLInputElement>(box, 'input');
    this.field(t('Angle'), box);
    const dir = el('<div role="radiogroup" style="display:flex;gap:16px;align-items:center"></div>');
    dir.setAttribute('aria-label', t('Direction'));
    const radio = (label: string): HTMLInputElement => {
      const r = el<HTMLInputElement>('<input type="radio" name="fc-rotate-dir">');
      const wrap = el('<label class="fc-check"></label>');
      wrap.append(r, document.createTextNode(label));
      dir.appendChild(wrap);
      return r;
    };
    this.ccw = radio(t('Counter-clockwise'));
    this.cw = radio(t('Clockwise'));
    this.field(t('Direction'), dir);
    this.scope = el('<p class="fc-note"></p>');
    this.body.appendChild(this.scope);
    setText(this.scope, t('The selection turns about its centre. Labels stay upright.'));
    this.angle.addEventListener('input', () => this.sync());
    this.angle.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!this.ok.disabled) this.ok.click(); } });
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Rotate'), 'primary', () => this.finish(this.answer()));
    this.onClose = () => this.finish(null);
  }

  ask(): Promise<RotateAnswer | null> {
    this.resolve?.(null);
    this.angle.value = String(Math.abs(this.last));
    setChecked(this.ccw, this.last >= 0);
    setChecked(this.cw, this.last < 0);
    this.sync();
    this.open(this.angle);
    this.angle.select();
    return new Promise((r) => { this.resolve = r; });
  }

  private value(): number | null {
    const n = Number.parseFloat(this.angle.value);
    return Number.isFinite(n) && Math.abs(n) <= ANGLE_LIMIT && n !== 0 ? n : null;
  }

  private sync(): void {
    setDisabled(this.ok, this.value() === null);
  }

  private answer(): RotateAnswer | null {
    const v = this.value();
    if (v === null) return null;
    const degrees = this.cw.checked ? -v : v;
    this.last = degrees;
    return { degrees };
  }

  private finish(v: RotateAnswer | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: RotateDialog | null = null;

export function askRotate(): Promise<RotateAnswer | null> {
  dialog ??= new RotateDialog();
  return dialog.ask();
}
