import {
  bondFamily, cleanSpec, clampSpacing, formatLength, GRID_TYPES, GRID_UNITS, gridShown, MAJOR_MAX, PT_PER, setGridPreview, setGridShown, setSnap,
  snapOn, SPACING_MAX, SPACING_MIN, windowGrid, withType, type FullGridSpec,
} from '../canvas/grid';
import type { CanvasView } from '../canvas/view';
import type { GridType, Units } from '../engine/model';
import { t } from '../i18n';
import { Dialog, segOn, segSet } from './dialogs';
import { el, escapeHtml, q, setAttr, setChecked, setDisabled, setText, setValue } from './dom';

export type GridScope = 'drawing' | 'default';

export interface GridDialogHooks {
  current(): FullGridSpec;
  apply(spec: FullGridSpec, scope: GridScope): unknown;
}

export const GRID_TYPE_NAMES: Readonly<Record<GridType, string>> = {
  lines: 'Lines',
  dots: 'Dots',
  crosses: 'Crosses',
  isometric: 'Isometric',
  'isometric-dots': 'Isometric dots',
  hex: 'Hexagonal',
  'hex-dots': 'Hexagonal dots',
};

const PRESETS: ReadonlyArray<[string, string, number | 'bond']> = [
  ['5mm', '5 mm', 5 * PT_PER.mm],
  ['quarter-in', '1/4 in', 0.25 * PT_PER.in],
  ['10pt', '10 pt', 10],
  ['bond', 'Bond length', 'bond'],
];

const h = (s: string): string => escapeHtml(t(s));

class GridDialog extends Dialog {
  private readonly type: HTMLSelectElement;
  private readonly spacing: HTMLInputElement;
  private readonly unit: HTMLSelectElement;
  private readonly presets: HTMLElement;
  private readonly major: HTMLInputElement;
  private readonly majorNote: HTMLElement;
  private readonly strength: HTMLElement;
  private readonly shown: HTMLInputElement;
  private readonly snap: HTMLInputElement;
  private readonly scopeNote: HTMLElement;
  private readonly apply: HTMLButtonElement;
  private spec: FullGridSpec = windowGrid();
  private units: Units = 'pt';
  private view: CanvasView | null = null;
  private hooks: GridDialogHooks | null = null;

  constructor() {
    super(t('Grid Settings'), 580);
    this.scrim.classList.add('fc-scrim-clear');
    this.frame.classList.add('fc-grid-dlg');
    const body = el(`<div class="fc-dlg-stack">
<label class="fc-field"><span>${h('Type')}</span><select class="fc-input" data-g="type">${GRID_TYPES.map((k) => `<option value="${k}">${h(GRID_TYPE_NAMES[k])}</option>`).join('')}</select></label>
<div class="fc-field is-top"><span>${h('Spacing')}</span><div class="fc-grid-spacing"><span class="fc-scale-num"><input class="fc-input" type="number" inputmode="decimal" min="0" step="any" data-g="spacing" aria-label="${h('Spacing')}"><select class="fc-input fc-grid-unit" data-g="unit" aria-label="${h('Unit')}">${GRID_UNITS.map((u) => `<option value="${u}">${u}</option>`).join('')}</select></span><div class="fc-seg" data-g="presets">${PRESETS.map(([v, l]) => `<button type="button" data-v="${v}">${h(l)}</button>`).join('')}</div></div></div>
<div class="fc-field is-top"><span>${h('Major line every')}</span><div class="fc-grid-major"><span class="fc-scale-num"><input class="fc-input" type="number" inputmode="numeric" min="0" max="${MAJOR_MAX}" step="1" data-g="major" aria-label="${h('Major line every')}"><span class="fc-scale-unit">${h('cells')}</span></span><p class="fc-note" data-g="major-note"></p></div></div>
<div class="fc-field"><span>${h('Strength')}</span><div class="fc-seg" data-g="strength"><button type="button" data-v="faint">${h('Faint')}</button><button type="button" data-v="normal">${h('Normal')}</button><button type="button" data-v="strong">${h('Strong')}</button></div></div>
<div class="fc-grid-checks"><label class="fc-check"><input type="checkbox" data-g="shown">${h('Show grid')}</label><label class="fc-check"><input type="checkbox" data-g="snap">${h('Snap to grid')}</label></div>
<p class="fc-note">${h('Isometric and hexagonal grids at the bond length put the atoms of chains and six-membered rings on grid points. With snapping on, hold Alt (Option) to place freely.')}</p>
<p class="fc-note" data-g="scope"></p>
</div>`);
    this.body.appendChild(body);
    const g = <T extends HTMLElement>(k: string): T => q<T>(body, `[data-g="${k}"]`);
    this.type = g<HTMLSelectElement>('type');
    this.spacing = g<HTMLInputElement>('spacing');
    this.unit = g<HTMLSelectElement>('unit');
    this.presets = g('presets');
    this.major = g<HTMLInputElement>('major');
    this.majorNote = g('major-note');
    this.strength = g('strength');
    this.shown = g<HTMLInputElement>('shown');
    this.snap = g<HTMLInputElement>('snap');
    this.scopeNote = g('scope');

    this.type.addEventListener('change', () => this.change(withType(this.spec, this.type.value as GridType)));
    this.spacing.addEventListener('input', () => {
      const n = Number.parseFloat(this.spacing.value);
      if (!Number.isFinite(n) || n <= 0) return;
      this.change({ ...this.spec, spacing: clampSpacing(n * PT_PER[this.units]) }, false);
    });
    this.spacing.addEventListener('change', () => this.sync());
    this.unit.addEventListener('change', () => { this.units = this.unit.value as Units; this.sync(); });
    segOn(this.presets, (v) => {
      const p = PRESETS.find(([k]) => k === v);
      if (p) this.change({ ...this.spec, spacing: p[2] });
    });
    this.major.addEventListener('input', () => {
      const n = Number.parseInt(this.major.value, 10);
      if (Number.isInteger(n) && n >= 0 && n <= MAJOR_MAX) this.change({ ...this.spec, major: n }, false);
    });
    this.major.addEventListener('change', () => this.sync());
    segOn(this.strength, (v) => this.change({ ...this.spec, strength: v as FullGridSpec['strength'] }));
    this.shown.addEventListener('change', () => setGridShown(this.shown.checked));
    this.snap.addEventListener('change', () => setSnap(this.snap.checked));
    for (const input of [this.spacing, this.major]) {
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!this.apply.disabled) this.apply.click(); } });
    }

    const makeDefault = this.button(t('Make Default for New Drawings'), 'ghost', () => this.finish('default'));
    makeDefault.classList.add('fc-btn-apart');
    this.button(t('Cancel'), 'ghost', () => this.close());
    this.apply = this.button(t('Apply to This Drawing'), 'primary', () => this.finish('drawing'));
    this.onClose = () => { setGridPreview(null); this.view = null; this.hooks = null; };
  }

  show(view: CanvasView, hooks: GridDialogHooks): void {
    this.view = view;
    this.hooks = hooks;
    this.spec = cleanSpec(hooks.current());
    this.units = view.client ? view.style().units : 'pt';
    setDisabled(this.apply, !view.client);
    setText(this.scopeNote, view.client ? t('The drawing keeps its grid when saved. Changing it is one undo step.') : t('No drawing is open: the settings can only become the default for new drawings.'));
    setChecked(this.shown, gridShown());
    setChecked(this.snap, snapOn());
    this.sync();
    this.open(this.type);
    if (view.client) setGridPreview(this.spec);
  }

  private bondLength(): number {
    return this.view?.client ? this.view.style().bond_length : 14.4;
  }

  private change(next: FullGridSpec, resync = true): void {
    this.spec = cleanSpec(next);
    if (resync) this.sync();
    else this.syncMarks();
    if (this.view?.client) setGridPreview(this.spec);
  }

  private sync(): void {
    const s = this.spec;
    setValue(this.type, s.type);
    setValue(this.unit, this.units);
    const pt = s.spacing === 'bond' ? this.bondLength() : s.spacing;
    if (document.activeElement !== this.spacing || s.spacing === 'bond') this.spacing.value = formatLength(pt, this.units);
    setAttr(this.spacing, 'min', formatLength(SPACING_MIN, this.units));
    setAttr(this.spacing, 'max', formatLength(SPACING_MAX, this.units));
    setValue(this.major, String(s.major));
    this.syncMarks();
  }

  private syncMarks(): void {
    const s = this.spec;
    const preset = s.spacing === 'bond' ? 'bond' : PRESETS.find(([, , v]) => typeof v === 'number' && Math.abs(v - (s.spacing as number)) < 1e-3)?.[0] ?? '';
    segSet(this.presets, preset);
    segSet(this.strength, s.strength);
    const hex = s.type === 'hex' || s.type === 'hex-dots';
    setDisabled(this.major, hex);
    setText(this.majorNote, hex ? t('Hexagonal grids have no major lines.') : t('0 for none.'));
    setAttr(this.spacing, 'title', bondFamily(s.type) && s.spacing !== 'bond' ? t('Atoms land on grid points when the spacing equals the bond length.') : null);
  }

  private finish(scope: GridScope): void {
    const hooks = this.hooks;
    const spec = this.spec;
    if (scope === 'drawing' && !this.view?.client) return;
    setGridPreview(null);
    this.close();
    hooks?.apply(spec, scope);
  }
}

let dialog: GridDialog | null = null;

export function gridSettingsDialog(view: CanvasView, hooks: GridDialogHooks): void {
  dialog ??= new GridDialog();
  dialog.show(view, hooks);
}
