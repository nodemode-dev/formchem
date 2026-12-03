import { t } from '../i18n';
import { Dialog, segOn, segSet } from './dialogs';
import { el, q, setChecked, setDisabled, setHidden, setText } from './dom';

export type PictureFormat = 'svg' | 'png' | 'pdf' | 'eps';
export type ExportScope = 'page' | 'selection' | 'each';

export interface ExportChoice {
  format: PictureFormat;
  scope: ExportScope;
  dpi: number;
  background: 'transparent' | 'white';
  scale: number;
  margin: number;
  embed: boolean;
}

export interface ExportRequest {
  format?: PictureFormat;
  hasSelection: boolean;
  structures: number;
  sizeOf(scope: ExportScope): { w: number; h: number } | null;
}

const KEY = 'formchem.exportPicture';
const DPIS = [72, 150, 300, 600];
const DEFAULTS: ExportChoice = { format: 'png', scope: 'page', dpi: 300, background: 'transparent', scale: 100, margin: 6, embed: true };
const SCALE_MIN = 5;
const SCALE_MAX = 2000;
const MARGIN_MAX = 288;

function remembered(): ExportChoice {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ExportChoice>;
    return {
      format: (['svg', 'png', 'pdf', 'eps'] as const).find((f) => f === raw.format) ?? DEFAULTS.format,
      scope: raw.scope === 'each' ? 'each' : 'page',
      dpi: DPIS.includes(Number(raw.dpi)) ? Number(raw.dpi) : DEFAULTS.dpi,
      background: raw.background === 'white' ? 'white' : 'transparent',
      scale: Number.isFinite(raw.scale) && raw.scale! >= SCALE_MIN && raw.scale! <= SCALE_MAX ? raw.scale! : DEFAULTS.scale,
      margin: Number.isFinite(raw.margin) && raw.margin! >= 0 && raw.margin! <= MARGIN_MAX ? raw.margin! : DEFAULTS.margin,
      embed: raw.embed !== false,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function remember(c: ExportChoice): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...c, scope: c.scope === 'selection' ? 'page' : c.scope })); } catch { return; }
}

const fmt = (v: number, digits = 2): string => String(Math.round(v * 10 ** digits) / 10 ** digits);

class ExportDialog extends Dialog {
  private readonly format: HTMLElement;
  private readonly scope: HTMLElement;
  private readonly dpi: HTMLElement;
  private readonly dpiRow: HTMLElement;
  private readonly background: HTMLElement;
  private readonly scale: HTMLInputElement;
  private readonly margin: HTMLInputElement;
  private readonly embed: HTMLInputElement;
  private readonly size: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private choice: ExportChoice = { ...DEFAULTS };
  private req: ExportRequest | null = null;
  private resolve: ((v: ExportChoice | null) => void) | null = null;

  constructor() {
    super(t('Export Picture'), 460);
    const seg = (items: [string, string][]): HTMLElement => {
      const s = el('<div class="fc-seg" role="group"></div>');
      for (const [v, label] of items) {
        const b = el<HTMLButtonElement>(`<button type="button" data-v="${v}" aria-pressed="false"></button>`);
        b.textContent = label;
        s.appendChild(b);
      }
      return s;
    };
    this.format = seg([['svg', 'SVG'], ['png', 'PNG'], ['pdf', 'PDF'], ['eps', 'EPS']]);
    this.field(t('Format'), this.format);
    this.scope = seg([['page', t('Whole page')], ['selection', t('Selection')], ['each', t('Each structure')]]);
    this.field(t('Export'), this.scope);
    this.dpi = seg(DPIS.map((d) => [String(d), `${d} dpi`]));
    this.dpiRow = this.field(t('Resolution'), this.dpi);
    this.background = seg([['transparent', t('Transparent')], ['white', t('White')]]);
    this.field(t('Background'), this.background);
    const num = (unit: string, max: number): HTMLElement =>
      el(`<span class="fc-scale-num"><input class="fc-input" type="number" inputmode="decimal" min="0" max="${max}" step="any"><span class="fc-scale-unit">${unit}</span></span>`);
    const sc = num('%', SCALE_MAX);
    this.scale = q<HTMLInputElement>(sc, 'input');
    this.field(t('Scale'), sc);
    const mg = num('pt', MARGIN_MAX);
    this.margin = q<HTMLInputElement>(mg, 'input');
    this.field(t('Margin'), mg);
    this.embed = el<HTMLInputElement>('<input type="checkbox">');
    const check = el('<label class="fc-check fc-export-embed"></label>');
    check.appendChild(this.embed);
    check.appendChild(document.createTextNode(t('Keep the editable drawing inside the file')));
    this.body.appendChild(check);
    this.size = el('<p class="fc-note fc-export-size"></p>');
    this.body.appendChild(this.size);

    segOn(this.format, (v) => { this.choice.format = v as PictureFormat; this.sync(); });
    segOn(this.scope, (v) => { this.choice.scope = v as ExportScope; this.sync(); });
    segOn(this.dpi, (v) => { this.choice.dpi = Number(v); this.sync(); });
    segOn(this.background, (v) => { this.choice.background = v === 'white' ? 'white' : 'transparent'; this.sync(); });
    this.scale.addEventListener('input', () => this.sync());
    this.margin.addEventListener('input', () => this.sync());
    this.embed.addEventListener('change', () => { this.choice.embed = this.embed.checked; });
    for (const input of [this.scale, this.margin]) {
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!this.ok.disabled) this.ok.click(); } });
    }
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Export'), 'primary', () => this.finish(this.answer()));
    this.onClose = () => this.finish(null);
  }

  ask(req: ExportRequest): Promise<ExportChoice | null> {
    this.resolve?.(null);
    this.req = req;
    this.choice = remembered();
    if (req.format) this.choice.format = req.format;
    this.choice.scope = req.hasSelection ? 'selection' : this.choice.scope === 'each' && req.structures > 1 ? 'each' : 'page';
    segSet(this.format, this.choice.format);
    segSet(this.dpi, String(this.choice.dpi));
    segSet(this.background, this.choice.background);
    this.scale.value = fmt(this.choice.scale, 1);
    this.margin.value = fmt(this.choice.margin, 1);
    setChecked(this.embed, this.choice.embed);
    setDisabled(q<HTMLButtonElement>(this.scope, 'button[data-v="selection"]'), !req.hasSelection);
    setDisabled(q<HTMLButtonElement>(this.scope, 'button[data-v="each"]'), req.structures < 2);
    this.sync();
    this.open(this.ok);
    return new Promise((r) => { this.resolve = r; });
  }

  private number(input: HTMLInputElement, lo: number, hi: number): number | null {
    const n = Number.parseFloat(input.value);
    return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
  }

  private sync(): void {
    segSet(this.scope, this.choice.scope);
    setHidden(this.dpiRow, this.choice.format !== 'png');
    const scale = this.number(this.scale, SCALE_MIN, SCALE_MAX);
    const margin = this.number(this.margin, 0, MARGIN_MAX);
    setDisabled(this.ok, scale === null || margin === null);
    const box = this.req?.sizeOf(this.choice.scope);
    if (!box || scale === null || margin === null) { setText(this.size, ''); return; }
    const w = ((box.w + 2 * margin) * scale) / 100, h = ((box.h + 2 * margin) * scale) / 100;
    const inches = `${fmt(w / 72)} x ${fmt(h / 72)} in (${fmt((w / 72) * 25.4, 1)} x ${fmt((h / 72) * 25.4, 1)} mm)`;
    const px = this.choice.format === 'png' ? `, ${Math.round((w / 72) * this.choice.dpi)} x ${Math.round((h / 72) * this.choice.dpi)} px` : '';
    const each = this.choice.scope === 'each' ? `${t('Largest structure')}: ` : '';
    setText(this.size, `${each}${inches}${px}`);
  }

  private answer(): ExportChoice | null {
    const scale = this.number(this.scale, SCALE_MIN, SCALE_MAX);
    const margin = this.number(this.margin, 0, MARGIN_MAX);
    if (scale === null || margin === null) return null;
    const out = { ...this.choice, scale, margin, embed: this.embed.checked };
    remember(out);
    return out;
  }

  private finish(v: ExportChoice | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: ExportDialog | null = null;

export function askExport(req: ExportRequest): Promise<ExportChoice | null> {
  dialog ??= new ExportDialog();
  return dialog.ask(req);
}
