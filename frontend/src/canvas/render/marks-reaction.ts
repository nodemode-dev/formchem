import type { Derived, DocObject, Fragment, Id, Page, ReactingMark, ReactionStep, Style } from '../../engine/model';
import { fmt, type Box } from './geom';
import { fragmentBox, type MarkSpec } from './marks-stereo';
import { cssFamily, measure } from './measure';
import type { NodeSpec } from './svg';

export const REACTING_COLOUR = '#0f8a7a';
const OK_COLOUR = '#2e8540';
const WARN_COLOUR = '#c27a12';

export interface ReactionMarkSource {
  pages: readonly Page[];
  derived: Derived | null;
  badges: boolean;
}

type SourceFn = (host: Element) => ReactionMarkSource | null;
let source: SourceFn | null = null;

export function setReactionMarkSource(fn: SourceFn | null): void {
  source = fn;
}

export function reactionSource(host: Element): ReactionMarkSource | null {
  return source ? source(host) : null;
}

function text(x: number, y: number, body: string, style: Style, size: number, fill: string, anchor: 'start' | 'middle' | 'end', cls: string): NodeSpec {
  const cap = measure.face(style.label_font.family).cap * size;
  return {
    tag: 'text',
    a: { 'font-family': cssFamily(style.label_font.family), 'font-size': fmt(size), 'text-anchor': anchor, fill, class: `fc-mk ${cls}` },
    spans: [{ a: { x: fmt(x), y: fmt(y + cap / 2) }, text: body }],
  };
}

function stroke(d: string, colour: string, width: number, cls: string): NodeSpec {
  return { tag: 'path', a: { d, fill: 'none', stroke: colour, 'stroke-width': fmt(width), 'stroke-linecap': 'round', class: `fc-mk ${cls}` } };
}

export function reactingMarkSpecs(fid: Id, frag: Fragment, style: Style): MarkSpec[] {
  const out: MarkSpec[] = [];
  const L = style.bond_length;
  const w = Math.max(0.5, style.line_width);
  for (const bond of Object.values(frag.bonds)) {
    const mark: ReactingMark | undefined = bond.reacting;
    if (!mark) continue;
    const p = frag.atoms[bond.a], q = frag.atoms[bond.b];
    if (!p || !q) continue;
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const u = [(q.x - p.x) / l, (q.y - p.y) / l];
    const n = [-u[1], u[0]];
    const m = [(p.x + q.x) / 2, (p.y + q.y) / 2];
    const h = 0.22 * L;
    const g = 0.07 * L;
    const bar = (off: number): string => `M${fmt(m[0] + u[0] * off - n[0] * h)} ${fmt(m[1] + u[1] * off - n[1] * h)}L${fmt(m[0] + u[0] * off + n[0] * h)} ${fmt(m[1] + u[1] * off + n[1] * h)}`;
    let specs: NodeSpec[];
    if (mark === 'broken') {
      const d1 = `M${fmt(m[0] - (u[0] + n[0]) * h * 0.7)} ${fmt(m[1] - (u[1] + n[1]) * h * 0.7)}L${fmt(m[0] + (u[0] + n[0]) * h * 0.7)} ${fmt(m[1] + (u[1] + n[1]) * h * 0.7)}`;
      const d2 = `M${fmt(m[0] - (u[0] - n[0]) * h * 0.7)} ${fmt(m[1] - (u[1] - n[1]) * h * 0.7)}L${fmt(m[0] + (u[0] - n[0]) * h * 0.7)} ${fmt(m[1] + (u[1] - n[1]) * h * 0.7)}`;
      specs = [stroke(`${d1}${d2}`, REACTING_COLOUR, w, 'fc-mk-react fc-mk-react-broken')];
    } else if (mark === 'formed') {
      specs = [stroke(`${bar(-g)}${bar(g)}`, REACTING_COLOUR, w, 'fc-mk-react fc-mk-react-formed')];
    } else if (mark === 'order' || mark === 'stereo') {
      specs = [{ tag: 'circle', a: { cx: fmt(m[0]), cy: fmt(m[1]), r: fmt(0.14 * L), fill: 'none', stroke: REACTING_COLOUR, 'stroke-width': fmt(w), 'stroke-dasharray': mark === 'stereo' ? fmt(0.06 * L) : 'none', class: `fc-mk fc-mk-react fc-mk-react-${mark}` } }];
    } else if (mark === 'centre') {
      specs = [stroke(bar(0), REACTING_COLOUR, w, 'fc-mk-react fc-mk-react-centre')];
    } else {
      specs = [stroke(`${bar(-g)}`, REACTING_COLOUR, w * 0.6, 'fc-mk-react fc-mk-react-unchanged')];
    }
    out.push({ key: `${fid}/${bond.id}/rx`, specs });
  }
  return out;
}

export interface SchemeFragment { id: Id; frag: Fragment; style: Style }

function speciesBox(objects: Readonly<Record<Id, DocObject>>, id: Id, frags: ReadonlyMap<Id, SchemeFragment>, labelBox: (frag: Id, atom: Id) => Box | null, depth = 0): Box | null {
  const o = objects[id];
  if (!o || depth > 32) return null;
  if (o.kind === 'fragment') return fragmentBox(o, (a) => labelBox(id, a));
  if (o.kind !== 'group') return null;
  let out: Box | null = null;
  for (const c of o.children) {
    const b = speciesBox(objects, c, frags, labelBox, depth + 1);
    if (!b) continue;
    if (!out) out = { ...b };
    else {
      const x0 = Math.min(out.x, b.x), y0 = Math.min(out.y, b.y);
      out = { x: x0, y: y0, w: Math.max(out.x + out.w, b.x + b.w) - x0, h: Math.max(out.y + out.h, b.y + b.h) - y0 };
    }
  }
  return out;
}

function firstFragmentStyle(objects: Readonly<Record<Id, DocObject>>, id: Id, frags: ReadonlyMap<Id, SchemeFragment>, depth = 0): Style | null {
  const o = objects[id];
  if (!o || depth > 32) return null;
  if (o.kind === 'fragment') return frags.get(id)?.style ?? null;
  if (o.kind !== 'group') return null;
  for (const c of o.children) {
    const s = firstFragmentStyle(objects, c, frags, depth + 1);
    if (s) return s;
  }
  return null;
}

export interface MappingState { mapped: number; total: number }

export function mappingState(objects: Readonly<Record<Id, DocObject>>, step: ReactionStep): MappingState | null {
  let mapped = 0, total = 0, any = false;
  const count = (id: Id, depth = 0): void => {
    const o = objects[id];
    if (!o || depth > 32) return;
    if (o.kind === 'group') { for (const c of o.children) count(c, depth + 1); return; }
    if (o.kind !== 'fragment') return;
    for (const a of Object.values(o.atoms)) {
      if (a.element === 'H') continue;
      total++;
      if (a.map) { mapped++; any = true; }
    }
  };
  for (const id of [...step.reactants, ...step.products]) count(id);
  return any ? { mapped, total } : null;
}

export function schemeMarkSpecs(
  objects: Readonly<Record<Id, DocObject>>,
  src: ReactionMarkSource,
  frags: ReadonlyMap<Id, SchemeFragment>,
  labelBox: (frag: Id, atom: Id) => Box | null,
  fallback: Style | null,
): MarkSpec[] {
  const out: MarkSpec[] = [];
  for (const page of src.pages) {
    for (const r of page.reactions ?? []) {
      for (const step of r.steps ?? []) {
        const arrow = objects[step.arrow];
        if (arrow?.kind !== 'arrow') continue;
        for (const [id, n] of Object.entries(step.coefficients ?? {})) {
          if (!(n > 1) || ![...step.reactants, ...step.products].includes(id)) continue;
          const box = speciesBox(objects, id, frags, labelBox);
          const style = firstFragmentStyle(objects, id, frags) ?? fallback;
          if (!box || !style) continue;
          const size = style.label_font.size;
          out.push({ key: `${step.id}/coef/${id}`, specs: [text(box.x - 0.25 * style.bond_length, box.y + box.h / 2, String(n), style, size, style.foreground, 'end', 'fc-mk-coef')] });
        }
        if (!src.badges || !fallback) continue;
        const check = src.derived?.reactions?.[step.id];
        const map = mappingState(objects, step);
        if (!check && !map) continue;
        const style = fallback;
        const L = style.bond_length;
        const len = Math.hypot(arrow.x2 - arrow.x1, arrow.y2 - arrow.y1) || 1;
        const u = [(arrow.x2 - arrow.x1) / len, (arrow.y2 - arrow.y1) / len];
        const at = Math.min(0.12 * len, 0.6 * L);
        const c = [arrow.x1 + u[0] * at, arrow.y1 + u[1] * at];
        const ok = (check ? check.balanced : true) && (!map || map.mapped >= map.total);
        const colour = ok ? OK_COLOUR : WARN_COLOUR;
        const r0 = 0.24 * L;
        const glyph = ok
          ? `M${fmt(c[0] - r0 * 0.45)} ${fmt(c[1])}L${fmt(c[0] - r0 * 0.1)} ${fmt(c[1] + r0 * 0.38)}L${fmt(c[0] + r0 * 0.5)} ${fmt(c[1] - r0 * 0.4)}`
          : `M${fmt(c[0])} ${fmt(c[1] - r0 * 0.5)}L${fmt(c[0])} ${fmt(c[1] + r0 * 0.12)}M${fmt(c[0])} ${fmt(c[1] + r0 * 0.45)}L${fmt(c[0])} ${fmt(c[1] + r0 * 0.47)}`;
        const specs: NodeSpec[] = [
          { tag: 'circle', a: { cx: fmt(c[0]), cy: fmt(c[1]), r: fmt(r0), fill: style.background, stroke: colour, 'stroke-width': fmt(Math.max(0.6, style.line_width)), class: 'fc-mk fc-mk-rxbadge' } },
          stroke(glyph, colour, Math.max(0.8, style.line_width * 1.2), 'fc-mk-rxbadge-glyph'),
        ];
        if (map) {
          const label = `${map.mapped}/${map.total}`;
          specs.push(text(c[0], c[1] + r0 + 0.3 * L, label, style, style.label_font.size * 0.6, colour, 'middle', 'fc-mk-rxbadge-map'));
        }
        out.push({ key: `${step.id}/badge`, specs });
      }
    }
  }
  return out;
}
