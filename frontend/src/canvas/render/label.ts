import { HYDRIDE_FIRST } from '../../chem/valence';
import type { Atom, Bond, Style } from '../../engine/model';
import { ELEMENTS } from '../../engine/model';
import type { Box } from './geom';
import { angleOf, sub, unit, type V } from './geom';
import { measure } from './measure';

export type PieceKind = 'main' | 'sub' | 'sup';
export interface Piece { text: string; kind: PieceKind; line: number }

export interface LabelModel {
  pieces: Piece[];
  attach: number;
  attachChars: number;
  chargeAt: number | null;
  centred?: boolean;
}

export interface Neighbour { atom: Atom; bond: Bond }

export const SUB_SCALE = 0.75;
export const SUB_SHIFT = 0.25;
export const SUP_SHIFT = 0.4;

const ELEMENT_SET = new Set(ELEMENTS);
const MINUS = '−';

export function chargeText(charge: number): string {
  if (!charge) return '';
  const mag = Math.abs(charge);
  return `${mag > 1 ? mag : ''}${charge > 0 ? '+' : MINUS}`;
}

export type Side = 'right' | 'left' | 'above' | 'below' | 'centre';

function verticalSide(atom: Atom, nbrs: readonly Neighbour[], bondLength: number, h: number): Side | null {
  if (!nbrs.length || h < 1) return null;
  const tol = 0.1 * bondLength;
  const fromAbove = nbrs.some((n) => n.atom.y < atom.y - tol && Math.abs(n.atom.x - atom.x) <= tol);
  const fromBelow = nbrs.some((n) => n.atom.y > atom.y + tol && Math.abs(n.atom.x - atom.x) <= tol);
  if (nbrs.every((n) => Math.abs(n.atom.x - atom.x) <= tol)) {
    if (h < 2 || fromAbove === fromBelow) return null;
    return fromAbove ? 'below' : 'above';
  }
  const leftAndRight = nbrs.some((n) => n.atom.x < atom.x - tol) && nbrs.some((n) => n.atom.x > atom.x + tol);
  if (!leftAndRight) return null;
  if (fromAbove && fromBelow) return null;
  return fromBelow ? 'above' : 'below';
}

export function labelSide(atom: Atom, nbrs: readonly Neighbour[], bondLength: number, vertical = false, h = 0): Side {
  const forced = atom.label_side ?? 'auto';
  if (forced === 'left') return 'left';
  if (forced === 'above' || forced === 'below') return forced;
  if (forced === 'right' || forced === 'centre') return forced;
  if (!nbrs.length) return HYDRIDE_FIRST.has(atom.element) && !atom.label ? 'left' : 'right';
  if (vertical && !atom.label) {
    const v = verticalSide(atom, nbrs, bondLength, h);
    if (v) return v;
  }
  return nbrs.every((n) => n.atom.x > atom.x + 0.1 * bondLength) ? 'left' : 'right';
}

function collinear(atom: Atom, nbrs: readonly Neighbour[]): boolean {
  if (nbrs.length !== 2) return false;
  const a = unit([nbrs[0].atom.x - atom.x, nbrs[0].atom.y - atom.y]);
  const b = unit([nbrs[1].atom.x - atom.x, nbrs[1].atom.y - atom.y]);
  return a[0] * b[0] + a[1] * b[1] < -Math.cos((10 * Math.PI) / 180);
}

export type CarbonDisplay = 'hidden' | 'symbol' | 'methane' | 'ch3' | 'me' | 'dot';

export type ShownStyle = Style & { all_carbons?: boolean };

export const ALLENE_DOT = '•';
const DOT_MID = 0.26;
const DOT_RADIUS = 0.16;

export function carbonDisplay(atom: Atom, nbrs: readonly Neighbour[], style: ShownStyle, h: number): CarbonDisplay {
  if (!nbrs.length) return 'methane';
  if (atom.show_carbon === 'always' || atom.isotope !== undefined || (atom.radical ?? 'none') !== 'none' || atom.query) return 'symbol';
  if (style.all_carbons) return 'symbol';
  if (collinear(atom, nbrs)) return style.allene_dot && !atom.charge && nbrs.every((n) => n.atom.element === 'C') ? 'dot' : 'symbol';
  if (nbrs.length === 1 && h === 3 && !atom.charge && style.terminal_carbon !== 'line') return style.terminal_carbon;
  return 'hidden';
}

interface Token { text: string; count: string; element: boolean }

function tokenize(label: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < label.length) {
    const ch = label[i];
    let text = '';
    if (ch === '(' || ch === '[') {
      const close = ch === '(' ? ')' : ']';
      let depth = 0;
      let j = i;
      for (; j < label.length; j++) {
        if (label[j] === ch) depth++;
        else if (label[j] === close && --depth === 0) break;
      }
      text = label.slice(i, Math.min(j + 1, label.length));
    } else if (/[A-Z]/.test(ch)) {
      let j = i + 1;
      while (j < label.length && /[a-z]/.test(label[j])) j++;
      text = label.slice(i, j);
    } else {
      text = ch;
    }
    i += text.length;
    let count = '';
    while (i < label.length && /[0-9]/.test(label[i])) count += label[i++];
    if (/^[0-9]$/.test(text)) {
      if (out.length) out[out.length - 1].count += text + count;
      else out.push({ text: text + count, count: '', element: false });
      continue;
    }
    out.push({ text, count, element: ELEMENT_SET.has(text) });
  }
  return out;
}

function splitLabel(label: string): { isotope: string; body: string; charge: string } {
  const iso = /^([0-9]+)(?=[A-Z])/.exec(label);
  let body = iso ? label.slice(iso[1].length) : label;
  const ch = /([0-9]*[+\-−])$/.exec(body);
  let charge = '';
  if (ch && ch.index > 0) {
    charge = ch[1].replace('-', MINUS);
    body = body.slice(0, ch.index);
  }
  return { isotope: iso ? iso[1] : '', body, charge };
}

function build(tokens: Token[], attachToken: number, isotope: string, charge: string, side: Side): LabelModel {
  const pieces: Piece[] = [];
  const order = side === 'left' ? tokens.map((_, i) => tokens.length - 1 - i) : tokens.map((_, i) => i);
  let attach = 0;
  let chargeAt: number | null = null;
  for (const ti of order) {
    const tk = tokens[ti];
    if (ti === attachToken && isotope) pieces.push({ text: isotope, kind: 'sup', line: 0 });
    if (ti === attachToken) attach = pieces.length;
    pieces.push({ text: tk.text, kind: 'main', line: 0 });
    if (tk.count) pieces.push({ text: tk.count, kind: 'sub', line: 0 });
  }
  if (charge) {
    chargeAt = pieces.length;
    pieces.push({ text: charge, kind: 'sup', line: 0 });
  }
  const at = tokens[attachToken];
  const attachChars = at && at.element ? at.text.length : 1;
  return side === 'centre' ? { pieces, attach, attachChars, chargeAt, centred: true } : { pieces, attach, attachChars, chargeAt };
}

export function labelModel(atom: Atom, nbrs: readonly Neighbour[], style: Style, h: number, bondLength: number): LabelModel | null {
  const side = labelSide(atom, nbrs, bondLength, !!style.vertical_labels, atom.element === 'C' ? 0 : h);
  const charge = chargeText(atom.charge ?? 0);
  if (atom.label) {
    const parts = splitLabel(atom.label);
    const tokens = tokenize(parts.body);
    if (!tokens.length) return null;
    const hydrogenFirst = tokens.length === 2 && tokens[0].text === 'H' && tokens[1].text === atom.element;
    if (hydrogenFirst && nbrs.length) tokens.reverse();
    const attachToken = hydrogenFirst && !nbrs.length ? 1 : Math.max(0, tokens.findIndex((t) => t.element));
    return build(tokens, attachToken, parts.isotope, parts.charge || charge, tokens.length > 1 ? side : 'right');
  }
  let symbol = atom.element;
  if (symbol === 'R#') symbol = `R${atom.rgroup ?? ''}`;
  else if (symbol === 'H' && atom.isotope === 2) symbol = 'D';
  else if (symbol === 'H' && atom.isotope === 3) symbol = 'T';
  const isotope = atom.isotope !== undefined && !(atom.element === 'H' && (atom.isotope === 2 || atom.isotope === 3)) ? String(atom.isotope) : '';
  let showH = 0;
  if (atom.element === 'C') {
    const mode = carbonDisplay(atom, nbrs, style, h);
    if (mode === 'hidden') return null;
    if (mode === 'me') return build([{ text: 'Me', count: '', element: false }], 0, '', charge, 'right');
    if (mode === 'dot') return build([{ text: ALLENE_DOT, count: '', element: false }], 0, '', '', 'right');
    if (mode === 'methane' || mode === 'ch3') showH = h;
  } else if (atom.element !== 'H' && atom.element !== '*' && atom.element !== 'R#') {
    if (style.show_hetero_h || atom.hydrogens !== undefined) showH = h;
  }
  const tokens: Token[] = [{ text: symbol, count: '', element: true }];
  if (showH > 0) tokens.push({ text: 'H', count: showH > 1 ? String(showH) : '', element: true });
  if ((side === 'above' || side === 'below') && tokens.length > 1) {
    const m = build([tokens[0]], 0, isotope, charge, 'right');
    m.pieces.push({ text: 'H', kind: 'main', line: side === 'above' ? -1 : 1 });
    if (showH > 1) m.pieces.push({ text: String(showH), kind: 'sub', line: side === 'above' ? -1 : 1 });
    return m;
  }
  return build(tokens, 0, isotope, charge, side);
}

export interface PlacedPiece { text: string; x: number; y: number; size: number; w: number; kind: PieceKind }
export interface PlacedLabel { pieces: PlacedPiece[]; boxes: Box[]; box: Box; cap: number }

export function placeLabel(model: LabelModel, atom: Atom, style: Style): PlacedLabel {
  const font = style.label_font;
  const size = font.size;
  const small = size * SUB_SCALE;
  const face = measure.face(font.family, !!font.bold, !!font.italic);
  const cap = face.cap * size;
  const baseline = atom.y + cap / 2;
  const lineGap = size * 1.05;
  const width = (p: Piece): number => measure.fontWidth(p.text, font, p.kind === 'main' ? size : small);

  const xs: number[] = [];
  let x = 0;
  for (const p of model.pieces) {
    if (p.line !== 0) {
      xs.push(NaN);
      continue;
    }
    xs.push(x);
    x += width(p);
  }
  const ap = model.pieces[model.attach];
  const attachW = measure.fontWidth(ap.text.slice(0, model.attachChars), font, size);
  const shift = model.centred ? atom.x - x / 2 : atom.x - (xs[model.attach] + attachW / 2);

  const stackStart = atom.x - attachW / 2;
  let sx = stackStart;
  const placed: PlacedPiece[] = [];
  const boxes: Box[] = [];
  model.pieces.forEach((p, i) => {
    const w = width(p);
    const pieceSize = p.kind === 'main' ? size : small;
    let px: number;
    if (p.line === 0) px = xs[i] + shift;
    else {
      px = sx;
      sx += w;
    }
    if (p.text === ALLENE_DOT) {
      const r = DOT_RADIUS * size;
      placed.push({ text: p.text, x: atom.x - w / 2, y: atom.y + DOT_MID * size, size: pieceSize, w, kind: p.kind });
      boxes.push({ x: atom.x - r, y: atom.y - r, w: 2 * r, h: 2 * r });
      return;
    }
    const base = baseline + p.line * lineGap + (p.kind === 'sub' ? size * SUB_SHIFT : p.kind === 'sup' ? -size * SUP_SHIFT : 0);
    placed.push({ text: p.text, x: px, y: base, size: pieceSize, w, kind: p.kind });
    const top = base - face.cap * pieceSize;
    const desc = /[gjpqy(),\[\]]/.test(p.text) ? face.descent * pieceSize * 0.8 : 0;
    boxes.push({ x: px, y: top, w, h: base - top + desc });
  });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { pieces: placed, boxes, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, cap };
}

export function freeAngles(atom: Atom, nbrs: readonly Neighbour[], taken: readonly number[] = []): number[] {
  const angles = [...nbrs.map((n) => angleOf(sub([n.atom.x, n.atom.y] as V, [atom.x, atom.y] as V))), ...taken]
    .map((a) => (a + 2 * Math.PI) % (2 * Math.PI))
    .sort((a, b) => a - b);
  if (!angles.length) return [Math.PI / 4];
  if (angles.length === 1) return [angles[0] + Math.PI];
  const gaps: { size: number; mid: number }[] = [];
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    const b = i + 1 < angles.length ? angles[i + 1] : angles[0] + 2 * Math.PI;
    gaps.push({ size: b - a, mid: (a + b) / 2 });
  }
  gaps.sort((p, q) => q.size - p.size || Math.sin(q.mid) - Math.sin(p.mid));
  return gaps.map((g) => g.mid);
}
