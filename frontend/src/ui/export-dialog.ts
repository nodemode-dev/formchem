import { t } from '../i18n';
import { Dialog, segOn, segSet } from './dialogs';
import { el, q, setChecked, setDisabled, setHidden, setText } from './dom';
import { pref } from './prefs/store';

export type PictureFormat = 'svg' | 'png' | 'tiff' | 'jpeg' | 'webp' | 'pdf' | 'eps';
export type ExportScope = 'page' | 'selection' | 'each';

export interface ExportChoice {
  format: PictureFormat;
  scope: ExportScope;
  dpi: number;
  background: 'transparent' | 'white';
  scale: number;
  margin: number;
  embed: boolean;
  mono: boolean;
  svgText: 'text' | 'paths';
  pdfa: boolean;
}

export interface ExportRequest {
  format?: PictureFormat;
  hasSelection: boolean;
  structures: number;
  sizeOf(scope: ExportScope): { w: number; h: number } | null;
}

const KEY = 'formchem.exportPicture';
const DPIS = [72, 150, 300, 600, 1200];
const FORMATS: PictureFormat[] = ['svg', 'png', 'tiff', 'jpeg', 'webp', 'pdf', 'eps'];
const RASTER = new Set<PictureFormat>(['png', 'tiff', 'jpeg', 'webp']);
const DEFAULTS: ExportChoice = { format: 'png', scope: 'page', dpi: 300, background: 'transparent', scale: 100, margin: 6, embed: true, mono: false, svgText: 'text', pdfa: false };
const SCALE_MIN = 5;
const SCALE_MAX = 2000;
const MARGIN_MAX = 288;

const embeds = (c: ExportChoice): boolean => c.format === 'svg' || c.format === 'png' || c.format === 'eps' || (c.format === 'pdf' && !c.pdfa);

function fromPrefs(): Pick<ExportChoice, 'dpi' | 'background' | 'embed'> {
  const dpi = pref('exportDpi');
  return {
    dpi: DPIS.includes(dpi) ? dpi : DPIS.reduce((a, b) => (Math.abs(b - dpi) < Math.abs(a - dpi) ? b : a)),
    background: pref('transparentBackground') ? 'transparent' : 'white',
    embed: pref('embedEditable'),
  };
}

function remembered(): ExportChoice {
  const base = fromPrefs();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ExportChoice>;
    return {
      ...base,
      format: FORMATS.find((f) => f === raw.format) ?? DEFAULTS.format,
      scope: raw.scope === 'each' ? 'each' : 'page',
      scale: Number.isFinite(raw.scale) && raw.scale! >= SCALE_MIN && raw.scale! <= SCALE_MAX ? raw.scale! : DEFAULTS.scale,
      margin: Number.isFinite(raw.margin) && raw.margin! >= 0 && raw.margin! <= MARGIN_MAX ? raw.margin! : DEFAULTS.margin,
      mono: raw.mono === true,
      svgText: raw.svgText === 'paths' ? 'paths' : 'text',
      pdfa: raw.pdfa === true,
    };
  } catch {
    return { ...DEFAULTS, ...base };
  }
}

function remember(c: ExportChoice): void {
  const { format, scope, scale, margin, mono, svgText, pdfa } = c;
  try { localStorage.setItem(KEY, JSON.stringify({ format, scope: scope === 'selection' ? 'page' : scope, scale, margin, mono, svgText, pdfa })); } catch { return; }
}

const fmt = (v: number, digits = 2): string => String(Math.round(v * 10 ** digits) / 10 ** digits);

class ExportDialog extends Dialog {
  private readonly format: HTMLElement;
  private readonly scope: HTMLElement;
  private readonly dpi: HTMLElement;
  private readonly background: HTMLElement;
  private readonly scale: HTMLInputElement;
  private readonly margin: HTMLInputElement;
  private readonly embed: HTMLInputElement;
  private readonly embedRow: HTMLElement;
  private readonly mono: HTMLInputElement;
  private readonly monoBox: HTMLElement;
  private readonly svgText: HTMLElement;
  private readonly pdfa: HTMLInputElement;
  private readonly pdfaBox: HTMLElement;
  private readonly vectorNote: HTMLElement;
  private readonly size: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private choice: ExportChoice = { ...DEFAULTS };
  private req: ExportRequest | null = null;
  private resolve: ((v: ExportChoice | null) => void) | null = null;

  constructor() {
    super(t('Export Picture'), 540);
    const seg = (items: [string, string][]): HTMLElement => {
      const s = el('<div class="fc-seg" role="group"></div>');
      for (const [v, label] of items) {
        const b = el<HTMLButtonElement>(`<button type="button" data-v="${v}" aria-pressed="false"></button>`);
        b.textContent = label;
        s.appendChild(b);
      }
      return s;
    };
    this.format = seg([['svg', 'SVG'], ['png', 'PNG'], ['tiff', 'TIFF'], ['jpeg', 'JPEG'], ['webp', 'WebP'], ['pdf', 'PDF'], ['eps', 'EPS']]);
    this.field(t('Format'), this.format);
    this.scope = seg([['page', t('Whole page')], ['selection', t('Selection')], ['each', t('Each structure')]]);
    this.field(t('Export'), this.scope);
    this.dpi = seg(DPIS.map((d) => [String(d), `${d} dpi`]));
    this.field(t('Resolution'), this.dpi);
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
    const checkBox = (label: string): { box: HTMLElement; input: HTMLInputElement } => {
      const input = el<HTMLInputElement>('<input type="checkbox">');
      const box = el('<label class="fc-check"></label>');
      box.appendChild(input);
      box.appendChild(document.createTextNode(label));
      return { box, input };
    };
    const options = el('<div class="fc-export-options" style="min-height:36px;display:flex;align-items:center"></div>');
    const mono = checkBox(t('Black and white line art (one bit per pixel)'));
    this.mono = mono.input;
    this.monoBox = mono.box;
    this.svgText = seg([['text', t('Text as text')], ['paths', t('Text as outlines')]]);
    const pdfa = checkBox(t('PDF/A-2b for archiving'));
    this.pdfa = pdfa.input;
    this.pdfaBox = pdfa.box;
    this.vectorNote = el('<span class="fc-note"></span>');
    this.vectorNote.textContent = t('Line widths are kept exactly in points.');
    for (const part of [this.monoBox, this.svgText, this.pdfaBox, this.vectorNote]) options.appendChild(part);
    this.field(t('Options'), options);
    const embed = checkBox(t('Keep the editable drawing inside the file'));
    this.embed = embed.input;
    this.embedRow = embed.box;
    this.embedRow.classList.add('fc-export-embed');
    this.body.appendChild(this.embedRow);
    this.size = el('<p class="fc-note fc-export-size"></p>');
    this.body.appendChild(this.size);

    segOn(this.svgText, (v) => { this.choice.svgText = v === 'paths' ? 'paths' : 'text'; this.sync(); });
    this.mono.addEventListener('change', () => { this.choice.mono = this.mono.checked; this.sync(); });
    this.pdfa.addEventListener('change', () => { this.choice.pdfa = this.pdfa.checked; this.sync(); });
    segOn(this.format, (v) => { this.choice.format = v as PictureFormat; this.sync(); });
    segOn(this.scope, (v) => { this.choice.scope = v as ExportScope; this.sync(); });
    segOn(this.dpi, (v) => { this.choice.dpi = Number(v); this.sync(); });
    segOn(this.background, (v) => { this.choice.background = v === 'white' ? 'white' : 'transparent'; this.sync(); });
    this.scale.addEventListener('input', () => this.sync());
    this.margin.addEventListener('input', () => this.sync());
    this.embed.addEventListener('change', () => { if (embeds(this.choice)) this.choice.embed = this.embed.checked; });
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
    setChecked(this.mono, this.choice.mono);
    setChecked(this.pdfa, this.choice.pdfa);
    segSet(this.svgText, this.choice.svgText);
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
    const f = this.choice.format;
    const raster = RASTER.has(f);
    for (const b of Array.from(this.dpi.querySelectorAll('button'))) setDisabled(b as HTMLButtonElement, !raster);
    const opaque = f === 'jpeg' || (raster && this.choice.mono);
    segSet(this.background, opaque ? 'white' : this.choice.background);
    setDisabled(q<HTMLButtonElement>(this.background, 'button[data-v="transparent"]'), opaque);
    setHidden(this.monoBox, !raster);
    setHidden(this.svgText, f !== 'svg');
    setHidden(this.pdfaBox, f !== 'pdf');
    setHidden(this.vectorNote, f !== 'eps');
    const keeps = embeds(this.choice);
    setDisabled(this.embed, !keeps);
    setChecked(this.embed, keeps && this.choice.embed);
    const scale = this.number(this.scale, SCALE_MIN, SCALE_MAX);
    const margin = this.number(this.margin, 0, MARGIN_MAX);
    setDisabled(this.ok, scale === null || margin === null);
    const box = this.req?.sizeOf(this.choice.scope);
    if (!box || scale === null || margin === null) { setText(this.size, ''); return; }
    const w = ((box.w + 2 * margin) * scale) / 100, h = ((box.h + 2 * margin) * scale) / 100;
    const inches = `${fmt(w / 72)} x ${fmt(h / 72)} in (${fmt((w / 72) * 25.4, 1)} x ${fmt((h / 72) * 25.4, 1)} mm)`;
    const px = raster ? `, ${Math.round((w / 72) * this.choice.dpi)} x ${Math.round((h / 72) * this.choice.dpi)} px` : '';
    const each = this.choice.scope === 'each' ? `${t('Largest structure')}: ` : '';
    setText(this.size, `${each}${inches}${px}`);
  }

  private answer(): ExportChoice | null {
    const scale = this.number(this.scale, SCALE_MIN, SCALE_MAX);
    const margin = this.number(this.margin, 0, MARGIN_MAX);
    if (scale === null || margin === null) return null;
    const opaque = this.choice.format === 'jpeg' || (RASTER.has(this.choice.format) && this.choice.mono);
    const out: ExportChoice = { ...this.choice, scale, margin, embed: embeds(this.choice) && this.choice.embed, background: opaque ? 'white' : this.choice.background };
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
