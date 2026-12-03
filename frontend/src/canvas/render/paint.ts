import type { Dash, Font, ShapeFill, Stroke } from '../../engine/model';
import { fmt } from './geom';
import { cssFamily, measure } from './measure';
import type { Attrs, NodeSpec } from './svg';

export function dashArray(dash: Dash | undefined, width: number): string | null {
  const w = Math.max(width, 0.3);
  switch (dash) {
    case 'dash':
      return `${fmt(6 * w)} ${fmt(3 * w)}`;
    case 'dot':
      return `${fmt(0.01)} ${fmt(2.5 * w)}`;
    case 'dash_dot':
      return `${fmt(6 * w)} ${fmt(2.5 * w)} ${fmt(0.01)} ${fmt(2.5 * w)}`;
    default:
      return null;
  }
}

export function strokeAttrs(stroke: Stroke | null | undefined, colour: string, lineWidth: number): Attrs {
  if (stroke === null) return { stroke: 'none' };
  const w = stroke?.width ?? lineWidth;
  const a: Attrs = { stroke: stroke?.color ?? colour, 'stroke-width': fmt(w), class: 'fc-ln' };
  const d = dashArray(stroke?.dash, w);
  if (d) {
    a['stroke-dasharray'] = d;
    if (stroke?.dash === 'dot' || stroke?.dash === 'dash_dot') a['stroke-linecap'] = 'round';
  }
  return a;
}

export interface Paint { a: Attrs; defs: NodeSpec[] }

export function fillPaint(fill: ShapeFill | undefined, gradientId: string): Paint {
  if (!fill) return { a: { fill: 'none' }, defs: [] };
  if (fill.type === 'solid') return { a: { fill: fill.color }, defs: [] };
  const rad = ((fill.angle ?? 0) * Math.PI) / 180;
  const dx = Math.cos(rad) / 2, dy = -Math.sin(rad) / 2;
  const stops: NodeSpec[] = [...fill.stops]
    .sort((p, q) => p.pos - q.pos)
    .map((s) => ({ tag: 'stop', a: { offset: fmt(Math.min(1, Math.max(0, s.pos))), 'stop-color': s.color } }));
  const grad: NodeSpec = {
    tag: 'linearGradient',
    a: { id: gradientId, x1: fmt(0.5 - dx), y1: fmt(0.5 - dy), x2: fmt(0.5 + dx), y2: fmt(0.5 + dy) },
    kids: stops,
  };
  return { a: { fill: `url(#${gradientId})` }, defs: [grad] };
}

export function rotation(rot: number | undefined, cx: number, cy: number): string | null {
  return rot ? `rotate(${fmt(-rot)} ${fmt(cx)} ${fmt(cy)})` : null;
}

export function withRotation(specs: NodeSpec[], rot: number | undefined, cx: number, cy: number): NodeSpec[] {
  const tf = rotation(rot, cx, cy);
  if (!tf) return specs;
  return [{ tag: 'g', a: { transform: tf }, kids: specs }];
}

export function rotatedBox(x: number, y: number, w: number, h: number, rot: number | undefined): { x: number; y: number; w: number; h: number } {
  if (!rot) return { x, y, w, h };
  const r = (rot * Math.PI) / 180;
  const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  const W = w * c + h * s, H = w * s + h * c;
  return { x: x + w / 2 - W / 2, y: y + h / 2 - H / 2, w: W, h: H };
}

export interface Label { text: string; x: number; y: number; w: number; h: number; spec: NodeSpec }

export function label(text: string, at: readonly [number, number], font: Font, size: number, colour: string, anchor: 'start' | 'middle' | 'end' = 'start', opts: { bold?: boolean; italic?: boolean; cls?: string } = {}): Label {
  const bold = opts.bold ?? !!font.bold, italic = opts.italic ?? !!font.italic;
  const w = measure.width(text, size, font.family, bold, italic);
  const face = measure.face(font.family, bold, italic);
  const x = anchor === 'middle' ? at[0] - w / 2 : anchor === 'end' ? at[0] - w : at[0];
  const a: Attrs = { class: opts.cls ?? 'fc-text', x: fmt(at[0]), y: fmt(at[1]), 'font-family': cssFamily(font.family), 'font-size': fmt(size), fill: colour };
  if (anchor !== 'start') a['text-anchor'] = anchor;
  if (bold) a['font-weight'] = 'bold';
  if (italic) a['font-style'] = 'italic';
  return { text, x, y: at[1] - face.ascent * size, w, h: (face.ascent + face.descent) * size, spec: { tag: 'text', a, spans: [{ a: {}, text }] } };
}
