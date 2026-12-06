import { PT_PER } from '../canvas/grid';
import type { Font, LonePairStyle, Style, TerminalCarbon, Units } from '../engine/model';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, escapeHtml, q, setChecked, setDisabled, setText, setValue } from './dom';

export type StyleDialogScope = 'document' | 'selection';

export interface StylePresetChoice { id: string; name: string; user: boolean }

export interface StyleDialogRequest {
  style: Style;
  presets: StylePresetChoice[];
  presetStyle(id: string): Style | null;
  hasSelection: boolean;
  scope?: StyleDialogScope;
}

export interface StyleDialogHooks {
  apply(style: Style, scope: StyleDialogScope, discard: boolean): boolean;
  exportStyle(style: Style, name: string): void;
  importStyle(): Promise<{ style: Style; name: string } | null>;
  savePreset(style: Style, name: string): string | null;
}

type LengthKey = 'bond_length' | 'line_width' | 'bold_width' | 'hash_spacing' | 'margin_width';

const LENGTHS: ReadonlyArray<[LengthKey, string]> = [
  ['bond_length', 'Fixed bond length'],
  ['line_width', 'Line width'],
  ['bold_width', 'Bold width'],
  ['margin_width', 'Margin width'],
  ['hash_spacing', 'Hash spacing'],
];

const FAMILIES: ReadonlyArray<[string, string]> = [['Arimo', 'Arimo'], ['Tinos', 'Tinos']];
const UNITS: readonly Units[] = ['pt', 'mm', 'cm', 'in'];
const CUSTOM = '';

const h = (s: string): string => escapeHtml(t(s));
const round = (v: number, digits: number): number => Math.round(v * 10 ** digits) / 10 ** digits;
const digitsFor = (u: Units): number => (u === 'pt' ? 2 : u === 'mm' ? 3 : 4);

class FontField {
  readonly node: HTMLElement;
  private readonly family: HTMLSelectElement;
  private readonly size: HTMLInputElement;
  private readonly bold: HTMLInputElement;
  private readonly italic: HTMLInputElement;

  constructor(label: string, changed: () => void) {
    this.node = el(`<span class="fc-scale-num fc-style-font"><select class="fc-input" aria-label="${h(`${label} family`)}">${FAMILIES.map(([v, n]) => `<option value="${v}">${escapeHtml(n)}</option>`).join('')}</select><input class="fc-input" type="number" inputmode="decimal" min="1" max="200" step="any" aria-label="${h(`${label} size`)}"><span class="fc-scale-unit">pt</span><label class="fc-check"><input type="checkbox">${h('Bold')}</label><label class="fc-check"><input type="checkbox">${h('Italic')}</label></span>`);
    this.family = q<HTMLSelectElement>(this.node, 'select');
    this.size = q<HTMLInputElement>(this.node, 'input[type="number"]');
    const boxes = this.node.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    this.bold = boxes[0];
    this.italic = boxes[1];
    for (const n of [this.family, this.size, this.bold, this.italic]) n.addEventListener(n === this.size ? 'input' : 'change', changed);
  }

  set(f: Font): void {
    if (![...this.family.options].some((o) => o.value === f.family)) this.family.appendChild(el(`<option value="${escapeHtml(f.family)}">${escapeHtml(f.family)}</option>`));
    setValue(this.family, f.family);
    setValue(this.size, String(round(f.size, 2)));
    setChecked(this.bold, !!f.bold);
    setChecked(this.italic, !!f.italic);
  }

  get(): Font | null {
    const size = Number.parseFloat(this.size.value);
    if (!Number.isFinite(size) || size <= 0) return null;
    return { family: this.family.value, size, bold: this.bold.checked, italic: this.italic.checked };
  }
}

class StyleDialog extends Dialog {
  private readonly preset: HTMLSelectElement;
  private readonly units: HTMLSelectElement;
  private readonly chain: HTMLInputElement;
  private readonly spacing: HTMLInputElement;
  private readonly lengths = new Map<LengthKey, { input: HTMLInputElement; unit: HTMLElement }>();
  private readonly labelFont: FontField;
  private readonly captionFont: FontField;
  private readonly heteroH: HTMLInputElement;
  private readonly terminal: HTMLSelectElement;
  private readonly alleneDot: HTMLInputElement;
  private readonly vertical: HTMLInputElement;
  private readonly circle: HTMLInputElement;
  private readonly chargeCircle: HTMLInputElement;
  private readonly lonePair: HTMLSelectElement;
  private readonly discard: HTMLInputElement;
  private readonly status: HTMLElement;
  private readonly applyDoc: HTMLButtonElement;
  private readonly applySel: HTMLButtonElement;
  private readonly savePreset: HTMLButtonElement;
  private base: Style | null = null;
  private req: StyleDialogRequest | null = null;
  private hooks: StyleDialogHooks | null = null;
  private shownUnits: Units = 'pt';

  constructor() {
    super(t('Document Style'), 620);
    const changed = (): void => this.sync();
    this.preset = el<HTMLSelectElement>('<select class="fc-input"></select>');
    this.preset.addEventListener('change', () => this.pickPreset());
    this.field(t('Style'), this.preset);
    this.chain = this.number('Chain angle', '°', changed);
    let spacing: HTMLInputElement | null = null;
    for (const [key, label] of LENGTHS) {
      const node = el(`<span class="fc-scale-num"><input class="fc-input" type="number" inputmode="decimal" min="0" step="any"><span class="fc-scale-unit">pt</span></span>`);
      const input = q<HTMLInputElement>(node, 'input');
      input.addEventListener('input', changed);
      this.field(t(label), node);
      this.lengths.set(key, { input, unit: q(node, '.fc-scale-unit') });
      if (key === 'bond_length') spacing = this.number('Bond spacing', t('% of bond length'), changed);
    }
    this.spacing = spacing ?? this.number('Bond spacing', t('% of bond length'), changed);
    this.labelFont = new FontField(t('Atom label font'), changed);
    this.field(t('Atom label font'), this.labelFont.node);
    this.captionFont = new FontField(t('Caption font'), changed);
    this.field(t('Caption font'), this.captionFont.node);
    this.units = this.select('Units', UNITS.map((u) => [u, u]), () => {
      const cur = this.current();
      this.shownUnits = this.units.value as Units;
      if (cur ?? this.base) this.fill({ ...(cur ?? this.base!), units: this.shownUnits });
    });
    this.terminal = this.select('Terminal methyls', [['line', t('Bare line ends')], ['ch3', 'CH3'], ['me', 'Me']], changed);
    this.lonePair = this.select('Lone pairs', [['dots', t('Dots')], ['bar', t('Bar')]], changed);
    this.heteroH = this.check('Show hydrogens on heteroatoms', changed);
    this.alleneDot = this.check('Draw allene centres as a dot', changed);
    this.vertical = this.check('Vertical labels (H2 under N when bonds come from above or below)', changed);
    this.circle = this.check('Aromatic rings as a circle', changed);
    this.chargeCircle = this.check('Circled charges', changed);
    this.discard = this.check('Discard per-object overrides when applying', () => undefined);
    this.body.appendChild(el(`<p class="fc-note">${h('Applying a style rescales each structure about its own centre so its median bond length equals the fixed bond length, and replaces line widths and fonts.')}</p>`));
    this.status = el('<p class="fc-note" role="status" aria-live="polite"></p>');
    this.body.appendChild(this.status);
    const files = el(`<div class="fc-field"><span>${h('Style file')}</span><span class="fc-seg-row"><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-s="export">${h('Export...')}</button> <button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-s="import">${h('Import...')}</button> <button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-s="save">${h('Save as Preset')}</button></span></div>`);
    q(files, '[data-s="export"]').addEventListener('click', () => { const s = this.current(); if (s) this.hooks?.exportStyle(s, this.presetName()); });
    q(files, '[data-s="import"]').addEventListener('click', () => void this.import());
    this.savePreset = q<HTMLButtonElement>(files, '[data-s="save"]');
    this.savePreset.addEventListener('click', () => this.save());
    this.body.insertBefore(files, this.status);
    this.button(t('Cancel'), 'ghost', () => this.close());
    this.applySel = this.button(t('Apply to Selection'), '', () => this.apply('selection'));
    this.applyDoc = this.button(t('Apply to Document'), 'primary', () => this.apply('document'));
  }

  private number(label: string, unit: string, changed: () => void): HTMLInputElement {
    const node = el(`<span class="fc-scale-num"><input class="fc-input" type="number" inputmode="decimal" min="0" step="any"><span class="fc-scale-unit">${escapeHtml(unit)}</span></span>`);
    const input = q<HTMLInputElement>(node, 'input');
    input.addEventListener('input', changed);
    this.field(t(label), node);
    return input;
  }

  private select(label: string, options: ReadonlyArray<[string, string]>, changed: () => void): HTMLSelectElement {
    const s = el<HTMLSelectElement>(`<select class="fc-input">${options.map(([v, n]) => `<option value="${escapeHtml(v)}">${escapeHtml(n)}</option>`).join('')}</select>`);
    s.addEventListener('change', changed);
    this.field(t(label), s);
    return s;
  }

  private check(label: string, changed: () => void): HTMLInputElement {
    const row = el(`<label class="fc-check"><input type="checkbox">${h(label)}</label>`);
    const input = q<HTMLInputElement>(row, 'input');
    input.addEventListener('change', changed);
    this.body.appendChild(row);
    return input;
  }

  ask(req: StyleDialogRequest, hooks: StyleDialogHooks): void {
    this.req = req;
    this.hooks = hooks;
    this.base = req.style;
    this.shownUnits = req.style.units ?? 'pt';
    this.listPresets(req.presets, req.style.preset);
    this.fill(req.style);
    setChecked(this.discard, false);
    setText(this.status, '');
    this.sync();
    this.open(req.scope === 'selection' && req.hasSelection ? this.applySel : this.applyDoc);
  }

  private listPresets(list: StylePresetChoice[], selected: string): void {
    const opts = [{ id: CUSTOM, name: t('Custom'), user: false }, ...list];
    const want = opts.map((o) => `${o.id}\u0000${o.name}`).join('\u0001');
    if (this.preset.dataset.key !== want) {
      this.preset.replaceChildren(...opts.map((o) => {
        const n = document.createElement('option');
        n.value = o.id;
        n.textContent = o.user ? t(`${o.name} (this document)`) : t(o.name);
        return n;
      }));
      this.preset.dataset.key = want;
    }
    this.preset.value = list.some((p) => p.id === selected) ? selected : CUSTOM;
  }

  private presetName(): string {
    const o = this.preset.selectedOptions[0];
    return o && o.value !== CUSTOM ? (o.textContent ?? 'Style') : t('Custom style');
  }

  private fill(s: Style): void {
    const k = PT_PER[this.shownUnits];
    setValue(this.units, this.shownUnits);
    setValue(this.chain, String(round(s.chain_angle, 2)));
    setValue(this.spacing, String(round(s.bond_spacing, 2)));
    for (const [key, { input, unit }] of this.lengths) {
      setValue(input, String(round(s[key] / k, digitsFor(this.shownUnits))));
      setText(unit, this.shownUnits);
    }
    this.labelFont.set(s.label_font);
    this.captionFont.set(s.caption_font);
    setValue(this.terminal, s.terminal_carbon);
    setValue(this.lonePair, s.lone_pair);
    setChecked(this.heteroH, s.show_hetero_h);
    setChecked(this.alleneDot, !!s.allene_dot);
    setChecked(this.vertical, !!s.vertical_labels);
    setChecked(this.circle, s.aromatic_circle);
    setChecked(this.chargeCircle, s.charge_circle);
  }

  private pickPreset(): void {
    const id = this.preset.value;
    if (id === CUSTOM || !this.req) return;
    const s = this.req.presetStyle(id);
    if (!s) return;
    this.fill({ ...s, units: this.shownUnits });
    this.sync();
  }

  private num(input: HTMLInputElement): number | null {
    const v = Number.parseFloat(input.value);
    return Number.isFinite(v) && v > 0 ? v : null;
  }

  current(): Style | null {
    if (!this.base) return null;
    const k = PT_PER[this.shownUnits];
    const chain = this.num(this.chain), spacing = this.num(this.spacing);
    const label = this.labelFont.get(), caption = this.captionFont.get();
    if (chain === null || spacing === null || !label || !caption || chain >= 180) return null;
    const out: Style = {
      ...this.base,
      preset: this.preset.value || this.base.preset,
      chain_angle: chain,
      bond_spacing: spacing,
      label_font: label,
      caption_font: caption,
      units: this.shownUnits,
      terminal_carbon: this.terminal.value as TerminalCarbon,
      lone_pair: this.lonePair.value as LonePairStyle,
      show_hetero_h: this.heteroH.checked,
      allene_dot: this.alleneDot.checked,
      vertical_labels: this.vertical.checked,
      aromatic_circle: this.circle.checked,
      charge_circle: this.chargeCircle.checked,
    };
    delete out.bond_spacing_abs;
    delete out.grid;
    for (const [key, { input }] of this.lengths) {
      const v = this.num(input);
      if (v === null) return null;
      out[key] = round(v * k, 4);
    }
    return out;
  }

  private sync(): void {
    const s = this.current();
    if (s && this.req && this.preset.value !== CUSTOM) {
      const p = this.req.presetStyle(this.preset.value);
      const keys: (keyof Style)[] = ['chain_angle', 'bond_length', 'line_width', 'bold_width', 'bond_spacing', 'hash_spacing', 'margin_width', 'label_font', 'caption_font'];
      if (p && keys.some((key) => JSON.stringify(p[key]) !== JSON.stringify(s[key]))) this.preset.value = CUSTOM;
    }
    setDisabled(this.applyDoc, !s);
    setDisabled(this.applySel, !s || !this.req?.hasSelection);
    setDisabled(this.savePreset, !s);
  }

  private apply(scope: StyleDialogScope): void {
    const s = this.current();
    if (!s || !this.hooks) return;
    if (this.hooks.apply(s, scope, this.discard.checked)) this.close();
  }

  private save(): void {
    const s = this.current();
    if (!s || !this.hooks || !this.req) return;
    const name = this.presetName() === t('Custom style') ? t('My style') : t(`${this.presetName()} (copy)`);
    const id = this.hooks.savePreset(s, name);
    if (!id) return;
    this.req.presets = [...this.req.presets, { id, name, user: true }];
    this.listPresets(this.req.presets, id);
    setText(this.status, t(`Saved the style in this document as ${name}.`));
  }

  private async import(): Promise<void> {
    if (!this.hooks) return;
    const got = await this.hooks.importStyle();
    if (!got) return;
    this.fill({ ...got.style, units: got.style.units ?? this.shownUnits });
    this.shownUnits = got.style.units ?? this.shownUnits;
    this.preset.value = CUSTOM;
    this.sync();
    setText(this.status, t(`Loaded ${got.name}. Apply it, or save it as a preset to keep it in this document.`));
  }
}

let dialog: StyleDialog | null = null;

export function openStyleDialog(req: StyleDialogRequest, hooks: StyleDialogHooks): void {
  dialog ??= new StyleDialog();
  dialog.ask(req, hooks);
}
