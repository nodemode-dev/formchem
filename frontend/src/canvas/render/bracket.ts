import type { BracketObject, BracketSemantic } from '../../engine/model';
import { fmt, union, type Box } from './geom';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import { label, rotatedBox, withRotation } from './paint';
import type { NodeSpec } from './svg';

const SEMANTIC_TEXT: Partial<Record<BracketSemantic, string>> = {
  sru: 'n', copolymer: 'co', alt: 'alt', ran: 'ran', blk: 'blk', mon: 'mon', mer: 'mer',
  xl: 'xl', grf: 'grf', mod: 'mod', mix: 'mix', f: 'f', c: 'c',
};

export function bracketLabel(obj: BracketObject): string | null {
  if (obj.label) return obj.label;
  if (obj.semantic === 'multiple' && obj.repeat) return String(obj.repeat);
  return obj.semantic ? SEMANTIC_TEXT[obj.semantic] ?? null : null;
}

type Cmd = [string, ...number[]];

function side(obj: BracketObject, t: number, mirror: boolean): string {
  const { x, y, h } = obj;
  const cx = obj.x + obj.w / 2;
  const fx = (X: number): number => (mirror ? 2 * cx - X : X);
  let cmds: Cmd[];
  if (obj.shape === 'round') {
    const xc = x - t / 3, a = 0.15 * h;
    cmds = [['M', x + t, y], ['C', xc, y + a, xc, y + h - a, x + t, y + h]];
  } else if (obj.shape === 'curly') {
    const q = Math.min(t, h / 4), xm = x + t / 2, ym = y + h / 2;
    cmds = [
      ['M', x + t, y], ['Q', xm, y, xm, y + q], ['L', xm, ym - q], ['Q', xm, ym, x, ym],
      ['Q', xm, ym, xm, ym + q], ['L', xm, y + h - q], ['Q', xm, y + h, x + t, y + h],
    ];
  } else {
    cmds = [['M', x + t, y], ['L', x, y], ['L', x, y + h], ['L', x + t, y + h]];
  }
  return cmds.map(([op, ...n]) => op + n.map((v, i) => fmt(i % 2 ? v : fx(v))).join(' ')).join('');
}

function bracketView(obj: BracketObject, ctx: ObjectCtx): ObjectView {
  const { x, y, w, h } = obj;
  const L = ctx.style.bond_length;
  const t = Math.max(0.5, Math.min(Math.max(0.12 * h, 0.15 * L), w / 3));
  const c = ctx.colour;
  const a = { fill: 'none', stroke: c, 'stroke-width': fmt(ctx.style.line_width), 'stroke-linejoin': 'miter', 'stroke-linecap': 'butt', class: 'fc-ln' };
  const sides = obj.sides ?? 'both';
  const specs: NodeSpec[] = [];
  if (sides !== 'right') specs.push({ tag: 'path', a: { ...a, d: side(obj, t, false) } });
  if (sides !== 'left') specs.push({ tag: 'path', a: { ...a, d: side(obj, t, true) } });
  const boxes: Box[] = [{ x: x - (obj.shape === 'curly' ? 0 : 0.1 * t), y, w: w + (obj.shape === 'curly' ? 0 : 0.2 * t), h }];
  const font = ctx.style.caption_font;
  const size = font.size * 0.85;
  const lower = bracketLabel(obj);
  if (lower) {
    const lab = label(lower, [x + w + 1.2, y + h + size * 0.3], font, size, c, 'start', { italic: /^[a-z]$/.test(lower) || undefined });
    specs.push(lab.spec);
    boxes.push(lab);
  }
  const upper = [obj.charge_label, obj.connect && obj.connect !== 'ht' ? obj.connect : null].filter((s): s is string => !!s).join(' ');
  if (upper) {
    const lab = label(upper, [x + w + 1.2, y + size * 0.35], font, size, c);
    specs.push(lab.spec);
    boxes.push(lab);
  }
  const all = union(boxes)!;
  const out = withRotation(specs, obj.rot, x + w / 2, y + h / 2);
  return { specs: out, box: rotatedBox(all, obj.rot, x + w / 2, y + h / 2) };
}

export const bracketKind: ObjectKindDef<'bracket'> = { view: bracketView };
