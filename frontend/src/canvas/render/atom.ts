import type { Atom, Style } from '../../engine/model';
import { dirOf, exitParam, fmt, inflate, rayHits, type Box, type V } from './geom';
import { chargeText, freeAngles, labelModel, placeLabel, SUB_SCALE, type Neighbour } from './label';
import { cssFamily, measure } from './measure';
import type { NodeSpec, SpanSpec } from './svg';

export interface AtomView {
  specs: NodeSpec[];
  box: Box | null;
  clip: Box[];
  labelled: boolean;
  pairs: V[];
}

export type ElementPalette = 'standard' | 'high-contrast' | 'colour-blind';

export const ELEMENT_PALETTES: Readonly<Record<ElementPalette, Readonly<Record<string, string>>>> = {
  standard: {
    N: '#2f4fd8', O: '#d01c1c', S: '#a88400', P: '#d06a00', F: '#3a9a2a', Cl: '#1f9a1f',
    Br: '#8a2a1a', I: '#6a1f8a', B: '#c06a5a', Si: '#8a7a5a', Se: '#a06a00',
  },
  'high-contrast': {
    N: '#0026b3', O: '#b00000', S: '#5c4700', P: '#8a3300', F: '#005c13', Cl: '#005c13',
    Br: '#6e1400', I: '#4f0f80', B: '#7a2e1f', Si: '#4a4030', Se: '#5c3a00',
  },
  'colour-blind': {
    N: '#0072b2', O: '#d55e00', P: '#cc79a7', F: '#009e73', Cl: '#009e73', Br: '#009e73', I: '#009e73',
  },
};

let palette: ElementPalette = 'standard';

export const elementPalette = (): ElementPalette => palette;

export function setElementPalette(next: ElementPalette): boolean {
  if (!(next in ELEMENT_PALETTES) || next === palette) return false;
  palette = next;
  return true;
}

export function atomColour(atom: Atom, style: Style, objColour: string | undefined): string {
  return atom.color ?? objColour ?? (style.color_by_element ? ELEMENT_PALETTES[palette][atom.element] : undefined) ?? style.foreground;
}

function dots(c: V, along: V, n: number, sep: number, r: number, fill: string): NodeSpec[] {
  const out: NodeSpec[] = [];
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0 : (i - (n - 1) / 2) * sep;
    out.push({ tag: 'circle', a: { cx: fmt(c[0] + along[0] * k), cy: fmt(c[1] + along[1] * k), r: fmt(r), fill, class: 'fc-dot' } });
  }
  return out;
}

export function atomView(atom: Atom, nbrs: readonly Neighbour[], style: Style, h: number, colour: string, index?: number): AtomView {
  const L = style.bond_length;
  const font = style.label_font;
  const family = cssFamily(font.family);
  const specs: NodeSpec[] = [];
  const model = labelModel(atom, nbrs, style, h, L);
  const centre: V = [atom.x, atom.y];
  let clip: Box[] = [];
  let box: Box | null = null;
  const textAttrs = (extra: Record<string, string> = {}): Record<string, string> => {
    const a: Record<string, string> = { class: 'fc-label', 'font-family': family, fill: colour, ...extra };
    if (font.bold) a['font-weight'] = 'bold';
    if (font.italic) a['font-style'] = 'italic';
    return a;
  };

  let chargeDone = false;
  let rightEdge = atom.x;
  let supY = atom.y;
  if (model) {
    let placed = placeLabel(model, atom, style);
    if (model.chargeAt !== null && atom.charge && model.pieces[model.chargeAt].text === chargeText(atom.charge)) {
      const cb = inflate(placed.boxes[model.chargeAt], 0.3);
      const move = atom.charge_angle !== undefined || nbrs.some((n) => {
        const d: V = [n.atom.x - atom.x, n.atom.y - atom.y];
        const l = Math.hypot(d[0], d[1]);
        return l > 0 && rayHits(centre, [d[0] / l, d[1] / l], cb, l);
      });
      if (move) {
        model.pieces.splice(model.chargeAt, 1);
        model.chargeAt = null;
        placed = placeLabel(model, atom, style);
      }
    }
    const spans: SpanSpec[] = placed.pieces.map((p) => ({
      a: { x: fmt(p.x), y: fmt(p.y), 'font-size': fmt(p.size) },
      text: p.text,
    }));
    specs.push({ tag: 'text', a: textAttrs(), spans });
    box = placed.box;
    clip = placed.boxes.map((b) => inflate(b, style.margin_width));
    chargeDone = model.chargeAt !== null;
    for (const p of placed.pieces) rightEdge = Math.max(rightEdge, p.x + p.w);
    supY = atom.y + placed.cap / 2 - font.size * 0.4 - (placed.cap * SUB_SCALE) / 2;
    if (chargeDone && style.charge_circle && model.chargeAt !== null) {
      const p = placed.pieces[model.chargeAt];
      specs.push({ tag: 'circle', a: { cx: fmt(p.x + p.w / 2), cy: fmt(p.y - p.size * 0.3), r: fmt(p.size * 0.42), fill: 'none', stroke: colour, 'stroke-width': fmt(style.line_width * 0.8), class: 'fc-mark' } });
    }
  }

  const taken: number[] = [];
  const reach = (angle: number, base: number): V => {
    const d = dirOf(angle);
    const out = clip.length ? Math.max(base, exitParam(centre, d, clip) + 1.2) : base;
    return [atom.x + d[0] * out, atom.y + d[1] * out];
  };
  const small = font.size * SUB_SCALE;

  if (atom.charge && !chargeDone) {
    const angle = atom.charge_angle !== undefined ? (atom.charge_angle * Math.PI) / 180 : freeAngles(atom, nbrs)[0];
    taken.push(angle);
    const p = reach(angle, 0.4 * L);
    const cap = measure.face(font.family).cap * small;
    specs.push({ tag: 'text', a: textAttrs({ 'text-anchor': 'middle', class: 'fc-label fc-charge' }), spans: [{ a: { x: fmt(p[0]), y: fmt(p[1] + cap / 2), 'font-size': fmt(small) }, text: chargeText(atom.charge) }] });
    if (style.charge_circle) specs.push({ tag: 'circle', a: { cx: fmt(p[0]), cy: fmt(p[1]), r: fmt(small * 0.5), fill: 'none', stroke: colour, 'stroke-width': fmt(style.line_width * 0.8), class: 'fc-mark' } });
  }

  const radical = atom.radical ?? 'none';
  if (radical !== 'none') {
    const n = radical === 'doublet' ? 1 : 2;
    if (model) {
      const x = rightEdge + 1.2 + (n === 2 ? 1 : 0.6);
      specs.push(...dots([x, supY], [1, 0], n, 1.6, 0.6, colour));
    } else {
      const base = atom.charge_angle !== undefined ? (atom.charge_angle * Math.PI) / 180 : NaN;
      const angle = !Number.isNaN(base) && atom.charge ? base + Math.PI / 4 : !Number.isNaN(base) ? base : freeAngles(atom, nbrs, taken)[0];
      taken.push(angle);
      const d = dirOf(angle);
      specs.push(...dots(reach(angle, 0.4 * L), [-d[1], d[0]], n, 1.6, 0.6, colour));
    }
  }

  const pairs = Math.min(4, atom.lone_pairs ?? 0);
  const pairAt: V[] = [];
  for (let i = 0; i < pairs; i++) {
    const angle = !nbrs.length && !taken.length ? [Math.PI / 2, 0, -Math.PI / 2, Math.PI][i] : freeAngles(atom, nbrs, taken)[0];
    taken.push(angle);
    const d = dirOf(angle);
    const c = reach(angle, 0.33 * L);
    pairAt.push(c);
    if (style.lone_pair === 'bar') {
      const half = 1.4;
      specs.push({ tag: 'line', a: { x1: fmt(c[0] - d[1] * half), y1: fmt(c[1] + d[0] * half), x2: fmt(c[0] + d[1] * half), y2: fmt(c[1] - d[0] * half), stroke: colour, 'stroke-width': fmt(style.line_width), class: 'fc-ln fc-mark' } });
    } else {
      specs.push(...dots(c, [-d[1], d[0]], 2, 1.5, 0.6, colour));
    }
  }

  const smallText = (text: string, cls: string): void => {
    const angle = freeAngles(atom, nbrs, taken)[0];
    taken.push(angle);
    const size = font.size * 0.7;
    const p = reach(angle, 0.45 * L);
    const cap = measure.face(font.family).cap * size;
    specs.push({ tag: 'text', a: textAttrs({ 'text-anchor': 'middle', class: `fc-label ${cls}` }), spans: [{ a: { x: fmt(p[0]), y: fmt(p[1] + cap / 2), 'font-size': fmt(size) }, text }] });
  };
  if (atom.map !== undefined) smallText(String(atom.map), 'fc-map');
  const number = atom.show_number ? atom.number ?? (index !== undefined ? String(index) : '') : '';
  if (number) smallText(number, 'fc-atom-number');

  return { specs, box, clip, labelled: !!model, pairs: pairAt };
}
