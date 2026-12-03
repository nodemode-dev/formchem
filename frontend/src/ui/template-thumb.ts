import { sideNormal } from '../chem/graph';
import { doubleBondSides } from '../chem/rings';
import { atomLabel } from '../chem/valence';
import { isFragment, type DocObject, type Fragment, type Id, type LineObject, type ShapeObject } from '../engine/model';
import { escapeHtml } from './dom';

export interface ThumbBounds { x: number; y: number; w: number; h: number }

const FONT = 10;
const SPACING = 2.6;
const HALF_CHAR = 3.4;
const KNOCK = 4.6;

const n = (v: number): string => (Math.round(v * 100) / 100).toString();

function line(x1: number, y1: number, x2: number, y2: number, extra = ''): string {
  return `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"${extra}/>`;
}

function labelSvg(frag: Fragment, id: Id): { svg: string; shown: boolean } {
  const a = frag.atoms[id];
  const lab = atomLabel(frag, id);
  if (!lab.show) return { svg: '', shown: false };
  const left = lab.side === 'left';
  const x = left ? a.x + HALF_CHAR : a.x - HALF_CHAR;
  const spans = lab.runs.map((r) => {
    const t = escapeHtml(r.t);
    if (r.sub) return `<tspan font-size="${FONT * 0.75}" dy="2.5">${t}</tspan><tspan dy="-2.5"></tspan>`;
    if (r.sup) return `<tspan font-size="${FONT * 0.75}" dy="-4">${t}</tspan><tspan dy="4"></tspan>`;
    return `<tspan>${t}</tspan>`;
  }).join('');
  return { svg: `<text x="${n(x)}" y="${n(a.y + 3.6)}" text-anchor="${left ? 'end' : 'start'}">${spans}</text>`, shown: true };
}

function fragmentSvg(frag: Fragment): string {
  const labels = new Map<Id, string>();
  for (const id of Object.keys(frag.atoms)) {
    const l = labelSvg(frag, id);
    if (l.shown) labels.set(id, l.svg);
  }
  const sides = doubleBondSides(frag);
  const out: string[] = [];
  for (const b of Object.values(frag.bonds)) {
    const pa = frag.atoms[b.a], pb = frag.atoms[b.b];
    if (!pa || !pb) continue;
    const dx = pb.x - pa.x, dy = pb.y - pa.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const ca = labels.has(b.a) ? KNOCK : 0, cb = labels.has(b.b) ? KNOCK : 0;
    const x1 = pa.x + ux * ca, y1 = pa.y + uy * ca, x2 = pb.x - ux * cb, y2 = pb.y - uy * cb;
    const order = b.order ?? 1;
    const stereo = b.stereo ?? 'none';
    if (stereo === 'wedge' || stereo === 'hash') {
      const px = -uy * 1.5, py = ux * 1.5;
      if (stereo === 'wedge') out.push(`<path class="is-fill" d="M${n(x1)} ${n(y1)} L${n(x2 + px)} ${n(y2 + py)} L${n(x2 - px)} ${n(y2 - py)} Z"/>`);
      else {
        const steps = Math.max(3, Math.round(len / 2.5));
        for (let i = 1; i <= steps; i++) {
          const f = i / steps;
          const cx = x1 + (x2 - x1) * f, cy = y1 + (y2 - y1) * f;
          out.push(line(cx + px * f, cy + py * f, cx - px * f, cy - py * f));
        }
      }
      continue;
    }
    const bold = b.bold ? ' class="is-bold"' : '';
    if (order === 2 || order === 1.5) {
      const side = sides.get(b.id) ?? 'centre';
      if (side === 'centre') {
        const ox = -uy * SPACING / 2, oy = ux * SPACING / 2;
        out.push(line(x1 + ox, y1 + oy, x2 + ox, y2 + oy), line(x1 - ox, y1 - oy, x2 - ox, y2 - oy));
      } else {
        const [nx, ny] = sideNormal([pa.x, pa.y], [pb.x, pb.y], side);
        const trim = labels.has(b.a) || labels.has(b.b) ? 0 : SPACING * 0.9;
        out.push(line(x1, y1, x2, y2, bold));
        const dash = order === 1.5 ? ' stroke-dasharray="1.6 1.4"' : '';
        out.push(line(x1 + nx * SPACING + ux * trim, y1 + ny * SPACING + uy * trim, x2 + nx * SPACING - ux * trim, y2 + ny * SPACING - uy * trim, dash));
      }
    } else if (order === 3) {
      const ox = -uy * SPACING, oy = ux * SPACING;
      out.push(line(x1, y1, x2, y2), line(x1 + ox, y1 + oy, x2 + ox, y2 + oy), line(x1 - ox, y1 - oy, x2 - ox, y2 - oy));
    } else {
      out.push(line(x1, y1, x2, y2, bold));
    }
  }
  return `<g class="fc-th-bonds">${out.join('')}</g><g class="fc-th-labels">${[...labels.values()].join('')}</g>`;
}

function paint(stroke: ShapeObject['stroke'], fill: ShapeObject['fill'], opacity?: number): string {
  const parts: string[] = [];
  if (stroke === null) parts.push('stroke="none"');
  else {
    if (stroke?.color) parts.push(`stroke="${escapeHtml(stroke.color)}"`);
    if (stroke?.dash === 'dash') parts.push('stroke-dasharray="3 2"');
    else if (stroke?.dash === 'dot') parts.push('stroke-dasharray="0.8 1.6"');
    else if (stroke?.dash === 'dash_dot') parts.push('stroke-dasharray="3 1.5 0.8 1.5"');
  }
  if (fill && fill.type === 'solid') parts.push(`fill="${escapeHtml(fill.color)}"`, 'class="is-own-fill"');
  else if (fill && fill.type === 'linear') parts.push(`fill="${escapeHtml(fill.stops[0]?.color ?? 'none')}"`, 'class="is-own-fill"');
  if (typeof opacity === 'number') parts.push(`opacity="${n(opacity)}"`);
  return parts.join(' ');
}

function shapeSvg(s: ShapeObject): string {
  const attrs = paint(s.stroke, s.fill, s.opacity);
  const rot = s.rot ? ` transform="rotate(${n(-s.rot)} ${n(s.x + s.w / 2)} ${n(s.y + s.h / 2)})"` : '';
  switch (s.geom) {
    case 'rect': return `<rect x="${n(s.x)}" y="${n(s.y)}" width="${n(s.w)}" height="${n(s.h)}" ${attrs}${rot}/>`;
    case 'round_rect': {
      const r = s.radius ?? Math.min(s.w, s.h) * 0.1;
      return `<rect x="${n(s.x)}" y="${n(s.y)}" width="${n(s.w)}" height="${n(s.h)}" rx="${n(r)}" ${attrs}${rot}/>`;
    }
    case 'ellipse': return `<ellipse cx="${n(s.x + s.w / 2)}" cy="${n(s.y + s.h / 2)}" rx="${n(s.w / 2)}" ry="${n(s.h / 2)}" ${attrs}${rot}/>`;
    case 'polygon': {
      const k = Math.max(3, Math.min(12, s.sides ?? 6));
      const pts = Array.from({ length: k }, (_, i) => {
        const t = (-90 + (i * 360) / k) * (Math.PI / 180);
        return `${n(s.x + s.w / 2 + (s.w / 2) * Math.cos(t))},${n(s.y + s.h / 2 + (s.h / 2) * Math.sin(t))}`;
      }).join(' ');
      return `<polygon points="${pts}" ${attrs}${rot}/>`;
    }
    case 'path': return s.path ? `<path d="${escapeHtml(s.path)}" transform="translate(${n(s.x)} ${n(s.y)})${s.rot ? ` rotate(${n(-s.rot)} ${n(s.w / 2)} ${n(s.h / 2)})` : ''}" ${attrs}/>` : '';
  }
}

function lineSvg(l: LineObject): string {
  if (!Array.isArray(l.points) || l.points.length < 2) return '';
  return `<polyline points="${l.points.map((p) => `${n(p[0])},${n(p[1])}`).join(' ')}" ${paint(l.stroke, null)}/>`;
}

function textSvg(o: DocObject): string {
  const r = o as { x?: number; y?: number; runs?: { t?: string }[] };
  if (typeof r.x !== 'number' || typeof r.y !== 'number' || !Array.isArray(r.runs)) return '';
  return `<text x="${n(r.x)}" y="${n(r.y + FONT)}">${escapeHtml(r.runs.map((x) => x.t ?? '').join(''))}</text>`;
}

function objectSvg(o: DocObject, byId: Map<Id, DocObject>, depth = 0): string {
  if (isFragment(o)) return fragmentSvg(o);
  if (o.kind === 'shape') return shapeSvg(o as ShapeObject);
  if (o.kind === 'line') return lineSvg(o as LineObject);
  if (o.kind === 'text' || o.kind === 'caption') return textSvg(o);
  if (o.kind === 'group' && depth < 8) return ((o as { children?: Id[] }).children ?? []).map((id) => byId.get(id)).filter((c): c is DocObject => !!c).map((c) => objectSvg(c, byId, depth + 1)).join('');
  return '';
}

export function thumbBounds(objects: readonly DocObject[]): ThumbBounds | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const take = (x: number, y: number): void => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const o of objects) {
    const r = o as unknown as Record<string, unknown>;
    if (isFragment(o)) for (const a of Object.values(o.atoms)) take(a.x, a.y);
    else if (o.kind === 'line') for (const p of (o as LineObject).points ?? []) take(p[0], p[1]);
    else if (typeof r.x === 'number' && typeof r.y === 'number') {
      take(r.x, r.y);
      take(r.x + (typeof r.w === 'number' ? r.w : 0), r.y + (typeof r.h === 'number' ? r.h : FONT));
    }
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

export function templateThumb(objects: readonly DocObject[], order?: readonly Id[]): string {
  const byId = new Map(objects.map((o) => [o.id, o] as [Id, DocObject]));
  const top = order?.length ? order.map((id) => byId.get(id)).filter((o): o is DocObject => !!o) : objects;
  const b = thumbBounds(objects);
  if (!b) return '';
  const pad = 8;
  const side = Math.max(b.w, b.h, 24) + pad * 2;
  const vx = b.x + b.w / 2 - side / 2, vy = b.y + b.h / 2 - side / 2;
  const body = top.map((o) => objectSvg(o, byId)).join('');
  return `<svg class="fc-th" viewBox="${n(vx)} ${n(vy)} ${n(side)} ${n(side)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false" font-family="Arimo, Arial, sans-serif" font-size="${FONT}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}
