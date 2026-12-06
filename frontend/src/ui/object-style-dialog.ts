import '../styles/pages.css';
import type { Dash, LineObject, OrbitalObject, ShapeFill, ShapeObject, Stroke } from '../engine/model';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, q, setChecked, setDisabled, setHidden, setValue } from './dom';

export type StyledObject = ShapeObject | LineObject | OrbitalObject;

export interface ObjectStyleAnswer {
  stroke?: Stroke | null;
  fill?: ShapeFill;
  opacity?: number;
  shadow?: { dx: number; dy: number; color: string } | null;
  orbitalFill?: 'filled' | 'hollow' | 'shaded';
  phase?: boolean;
}

export const STROKE_MIN = 0.1;
export const STROKE_MAX = 20;
const SHADOW = { dx: 2, dy: 2, color: '#00000040' };

const hex = (c: string | undefined, fallback: string): string => (c && /^#[0-9a-f]{6}/i.test(c) ? c.slice(0, 7) : fallback);

class ObjectStyleDialog extends Dialog {
  private readonly strokeOn: HTMLInputElement;
  private readonly width: HTMLInputElement;
  private readonly dash: HTMLSelectElement;
  private readonly strokeColor: HTMLInputElement;
  private readonly fillKind: HTMLSelectElement;
  private readonly fillA: HTMLInputElement;
  private readonly fillB: HTMLInputElement;
  private readonly angle: HTMLInputElement;
  private readonly opacity: HTMLInputElement;
  private readonly shadow: HTMLInputElement;
  private readonly orbFill: HTMLSelectElement;
  private readonly phase: HTMLInputElement;
  private readonly rows: Record<'shape' | 'stroke' | 'gradient' | 'fillB' | 'orbital', HTMLElement[]>;
  private readonly ok: HTMLButtonElement;
  private resolve: ((v: ObjectStyleAnswer | null) => void) | null = null;
  private kinds = new Set<string>();

  constructor() {
    super(t('Object Style'), 460);
    const box = el(`<div class="fc-pagesetup">
<div class="fc-pagesetup-row" data-g="stroke"><span>${t('Outline')}</span><label class="fc-check"><input type="checkbox" data-k="strokeOn">${t('Draw the outline')}</label></div>
<div class="fc-pagesetup-row" data-g="stroke"><span>${t('Line width (pt)')}</span><input class="fc-input" data-k="width" type="number" min="${STROKE_MIN}" max="${STROKE_MAX}" step="0.1"></div>
<div class="fc-pagesetup-row" data-g="stroke"><span>${t('Dash')}</span><select class="fc-input" data-k="dash"><option value="solid">${t('Solid')}</option><option value="dash">${t('Dashed')}</option><option value="dot">${t('Dotted')}</option><option value="dash_dot">${t('Dash-dot')}</option></select></div>
<div class="fc-pagesetup-row" data-g="stroke"><span>${t('Line colour')}</span><input data-k="strokeColor" type="color" aria-label="${t('Line colour')}"></div>
<div class="fc-pagesetup-row" data-g="shape"><span>${t('Fill')}</span><select class="fc-input" data-k="fillKind"><option value="none">${t('None')}</option><option value="solid">${t('Solid colour')}</option><option value="linear">${t('Linear gradient')}</option></select></div>
<div class="fc-pagesetup-row" data-g="fillB"><span>${t('Fill colours')}</span><span class="fc-pagesetup-pair"><input data-k="fillA" type="color" aria-label="${t('First fill colour')}"><input data-k="fillB" type="color" aria-label="${t('Second fill colour')}"></span></div>
<div class="fc-pagesetup-row" data-g="gradient"><span>${t('Gradient angle')}</span><input class="fc-input" data-k="angle" type="number" min="0" max="360" step="15"></div>
<div class="fc-pagesetup-row" data-g="shape"><span>${t('Opacity (%)')}</span><input class="fc-input" data-k="opacity" type="number" min="0" max="100" step="5"></div>
<div class="fc-pagesetup-row" data-g="shape"><span>${t('Shadow')}</span><label class="fc-check"><input type="checkbox" data-k="shadow">${t('Drop shadow')}</label></div>
<div class="fc-pagesetup-row" data-g="orbital"><span>${t('Orbital fill')}</span><select class="fc-input" data-k="orbFill"><option value="filled">${t('Filled')}</option><option value="hollow">${t('Hollow')}</option><option value="shaded">${t('Shaded')}</option></select></div>
<div class="fc-pagesetup-row" data-g="orbital"><span>${t('Phase')}</span><label class="fc-check"><input type="checkbox" data-k="phase">${t('Swap the filled lobe')}</label></div>
</div>`);
    const k = <T extends HTMLElement>(key: string): T => q<T>(box, `[data-k="${key}"]`);
    this.strokeOn = k('strokeOn');
    this.width = k('width');
    this.dash = k('dash');
    this.strokeColor = k('strokeColor');
    this.fillKind = k('fillKind');
    this.fillA = k('fillA');
    this.fillB = k('fillB');
    this.angle = k('angle');
    this.opacity = k('opacity');
    this.shadow = k('shadow');
    this.orbFill = k('orbFill');
    this.phase = k('phase');
    const g = (name: string): HTMLElement[] => [...box.querySelectorAll<HTMLElement>(`[data-g="${name}"]`)];
    this.rows = { shape: g('shape'), stroke: g('stroke'), gradient: g('gradient'), fillB: g('fillB'), orbital: g('orbital') };
    this.body.appendChild(box);
    for (const n of [this.strokeOn, this.fillKind, this.width, this.opacity, this.angle]) n.addEventListener('input', () => this.sync());
    this.fillKind.addEventListener('change', () => this.sync());
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Apply'), 'primary', () => this.finish(this.answer()));
    this.onClose = () => this.finish(null);
  }

  ask(objects: StyledObject[]): Promise<ObjectStyleAnswer | null> {
    this.resolve?.(null);
    this.kinds = new Set(objects.map((o) => o.kind));
    const shape = objects.find((o): o is ShapeObject => o.kind === 'shape');
    const line = objects.find((o): o is LineObject => o.kind === 'line');
    const orb = objects.find((o): o is OrbitalObject => o.kind === 'orbital');
    const stroke = shape ? shape.stroke : line?.stroke;
    setChecked(this.strokeOn, stroke !== null);
    setValue(this.width, String(stroke?.width ?? 0.6));
    setValue(this.dash, stroke?.dash ?? 'solid');
    setValue(this.strokeColor, hex(stroke?.color, '#000000'));
    const fill = shape?.fill;
    setValue(this.fillKind, !fill ? 'none' : fill.type);
    setValue(this.fillA, hex(fill?.type === 'solid' ? fill.color : fill?.type === 'linear' ? fill.stops[0]?.color : undefined, '#ffffff'));
    setValue(this.fillB, hex(fill?.type === 'linear' ? fill.stops[fill.stops.length - 1]?.color : undefined, '#cccccc'));
    setValue(this.angle, String(fill?.type === 'linear' ? fill.angle ?? 90 : 90));
    setValue(this.opacity, String(Math.round((shape?.opacity ?? 1) * 100)));
    setChecked(this.shadow, !!shape?.shadow);
    setValue(this.orbFill, orb?.fill ?? 'filled');
    setChecked(this.phase, !!orb?.phase);
    this.sync();
    this.open();
    return new Promise((r) => { this.resolve = r; });
  }

  private sync(): void {
    const shapes = this.kinds.has('shape'), strokes = shapes || this.kinds.has('line'), orbitals = this.kinds.has('orbital');
    const fill = this.fillKind.value;
    for (const r of this.rows.shape) setHidden(r, !shapes);
    for (const r of this.rows.stroke) setHidden(r, !strokes);
    for (const r of this.rows.fillB) setHidden(r, !shapes || fill === 'none');
    for (const r of this.rows.gradient) setHidden(r, !shapes || fill !== 'linear');
    setHidden(this.fillB, fill !== 'linear');
    for (const r of this.rows.orbital) setHidden(r, !orbitals);
    for (const n of [this.width, this.dash, this.strokeColor]) setDisabled(n, !this.strokeOn.checked);
    const w = Number(this.width.value), o = Number(this.opacity.value);
    setDisabled(this.ok, (strokes && this.strokeOn.checked && !(w >= STROKE_MIN && w <= STROKE_MAX)) || (shapes && !(o >= 0 && o <= 100)));
  }

  private answer(): ObjectStyleAnswer {
    const out: ObjectStyleAnswer = {};
    if (this.kinds.has('shape') || this.kinds.has('line')) {
      out.stroke = this.strokeOn.checked ? { color: this.strokeColor.value, width: Number(this.width.value), dash: this.dash.value as Dash } : null;
    }
    if (this.kinds.has('shape')) {
      const kind = this.fillKind.value;
      out.fill = kind === 'solid' ? { type: 'solid', color: this.fillA.value }
        : kind === 'linear' ? { type: 'linear', angle: Number(this.angle.value) || 0, stops: [{ pos: 0, color: this.fillA.value }, { pos: 1, color: this.fillB.value }] }
        : null;
      out.opacity = Math.max(0, Math.min(1, Number(this.opacity.value) / 100));
      out.shadow = this.shadow.checked ? { ...SHADOW } : null;
    }
    if (this.kinds.has('orbital')) {
      out.orbitalFill = this.orbFill.value as ObjectStyleAnswer['orbitalFill'];
      out.phase = this.phase.checked;
    }
    return out;
  }

  private finish(v: ObjectStyleAnswer | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: ObjectStyleDialog | null = null;

export function askObjectStyle(objects: StyledObject[]): Promise<ObjectStyleAnswer | null> {
  dialog ??= new ObjectStyleDialog();
  return dialog.ask(objects);
}
