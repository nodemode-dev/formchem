import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, escapeHtml, q, qa, setAttr, setClass, setText, setValue } from './dom';

export const EMPHASIS_RED = '#c00000';

export interface Swatch { value: string; name: string }

export const SWATCHES: readonly Swatch[] = [
  { value: EMPHASIS_RED, name: 'Emphasis red' },
  { value: '#000000', name: 'Black' },
  { value: '#1f4e9c', name: 'Blue' },
  { value: '#6a3d9a', name: 'Purple' },
  { value: '#9a4d00', name: 'Brown' },
  { value: '#00695c', name: 'Teal' },
  { value: '#5c5c5c', name: 'Grey' },
  { value: '#b8860b', name: 'Dark gold' },
];

export type ColourAnswer = { colour: string } | { colour: null };

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function contrastOnWhite(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0;
  const n = Number.parseInt(m[1], 16);
  const lum = 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  return 1.05 / (lum + 0.05);
}

export const normaliseHex = (v: string): string | null => {
  const s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return null;
};

class ColourPicker extends Dialog {
  private readonly grid: HTMLElement;
  private readonly custom: HTMLInputElement;
  private readonly hex: HTMLInputElement;
  private readonly note: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private chosen: string = EMPHASIS_RED;
  private resolve: ((v: ColourAnswer | null) => void) | null = null;

  constructor() {
    super(t('Colour'), 380);
    this.grid = el(`<div class="fc-seg fc-colour-swatches" role="radiogroup" aria-label="${escapeHtml(t('Colours'))}">${SWATCHES.map((s) => `<button type="button" role="radio" data-v="${s.value}" title="${escapeHtml(t(s.name))}" aria-label="${escapeHtml(t(s.name))}"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="1" width="14" height="14" rx="3" fill="${s.value}" stroke="currentColor" stroke-opacity="0.35"/></svg></button>`).join('')}</div>`);
    this.field(t('Colours'), this.grid);
    const row = el(`<span class="fc-scale-num"><input type="color" aria-label="${escapeHtml(t('Custom colour'))}"><input class="fc-input" type="text" spellcheck="false" maxlength="7" aria-label="${escapeHtml(t('Hex value'))}"></span>`);
    this.custom = q<HTMLInputElement>(row, 'input[type="color"]');
    this.hex = q<HTMLInputElement>(row, 'input[type="text"]');
    this.field(t('Custom'), row);
    this.note = el('<p class="fc-note" role="status" aria-live="polite"></p>');
    this.body.appendChild(this.note);
    this.body.appendChild(el(`<p class="fc-note">${escapeHtml(t('Emphasis red passes 4.5:1 contrast on white. Avoid telling things apart by red and green alone.'))}</p>`));
    for (const b of qa<HTMLButtonElement>(this.grid, 'button')) b.addEventListener('click', () => this.pick(b.dataset.v ?? EMPHASIS_RED));
    this.custom.addEventListener('input', () => this.pick(this.custom.value));
    this.hex.addEventListener('input', () => { const v = normaliseHex(this.hex.value); if (v) this.pick(v, false); });
    this.hex.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.ok.click(); } });
    this.button(t('Default Colour'), 'ghost', () => this.finish({ colour: null }));
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Apply'), 'primary', () => this.finish({ colour: this.chosen }));
    this.onClose = () => this.finish(null);
  }

  private pick(v: string, syncHex = true): void {
    const hex = normaliseHex(v) ?? EMPHASIS_RED;
    this.chosen = hex;
    for (const b of qa<HTMLButtonElement>(this.grid, 'button')) {
      const on = b.dataset.v === hex;
      setClass(b, 'is-on', on);
      setAttr(b, 'aria-checked', on ? 'true' : 'false');
    }
    if (this.custom.value !== hex) this.custom.value = hex;
    if (syncHex) setValue(this.hex, hex);
    const ratio = contrastOnWhite(hex);
    setText(this.note, ratio >= 4.5 ? t(`Contrast on white ${ratio.toFixed(1)}:1.`) : t(`Contrast on white ${ratio.toFixed(1)}:1, below 4.5:1: hard to read in print.`));
  }

  ask(current: string | null): Promise<ColourAnswer | null> {
    this.resolve?.(null);
    this.pick(current ?? EMPHASIS_RED);
    this.open(this.grid.querySelector<HTMLButtonElement>(`button[data-v="${this.chosen}"]`) ?? this.ok);
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: ColourAnswer | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let picker: ColourPicker | null = null;

export function pickColour(current: string | null = null): Promise<ColourAnswer | null> {
  picker ??= new ColourPicker();
  return picker.ask(current);
}
