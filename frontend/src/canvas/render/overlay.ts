import type { Id } from '../../engine/model';
import { fmt, inflate, type Box, type V } from './geom';
import { Keyed, svgEl, type NodeSpec } from './svg';

export interface Geometry {
  bondLength(frag: Id): number;
  atomPos(frag: Id, atom: Id): V | null;
  atomBox(frag: Id, atom: Id): Box | null;
  bondEnds(frag: Id, bond: Id): [V, V] | null;
  objectBox(id: Id): Box | null;
}

export type Mark =
  | { kind: 'atom'; frag: Id; id: Id }
  | { kind: 'bond'; frag: Id; id: Id }
  | { kind: 'object'; id: Id };

export const markKey = (m: Mark): string => (m.kind === 'object' ? `o:${m.id}` : `${m.kind[0]}:${m.frag}/${m.id}`);

function rect(b: Box, cls: string, r = 2): NodeSpec {
  return { tag: 'rect', a: { x: fmt(b.x), y: fmt(b.y), width: fmt(b.w), height: fmt(b.h), rx: fmt(r), class: cls } };
}

export function markSpecs(m: Mark, geo: Geometry, cls: string, scale = 1): NodeSpec[] {
  if (m.kind === 'object') {
    const b = geo.objectBox(m.id);
    return b ? [rect(inflate(b, 3 * scale), `${cls} fc-ov-box`, 2)] : [];
  }
  const L = geo.bondLength(m.frag);
  if (m.kind === 'atom') {
    const box = geo.atomBox(m.frag, m.id);
    if (box) return [rect(inflate(box, 1.4 * scale), `${cls} fc-ov-atom`, Math.min(box.h / 2, 4))];
    const p = geo.atomPos(m.frag, m.id);
    return p ? [{ tag: 'circle', a: { cx: fmt(p[0]), cy: fmt(p[1]), r: fmt(0.24 * L * scale), class: `${cls} fc-ov-atom` } }] : [];
  }
  const e = geo.bondEnds(m.frag, m.id);
  if (!e) return [];
  return [{ tag: 'line', a: { x1: fmt(e[0][0]), y1: fmt(e[0][1]), x2: fmt(e[1][0]), y2: fmt(e[1][1]), 'stroke-width': fmt(0.3 * L * scale), 'stroke-linecap': 'round', class: `${cls} fc-ov-bond` } }];
}

export class MarkLayer {
  private keyed: Keyed<SVGGElement>;
  constructor(parent: SVGGElement, private cls: string, private scale = 1) {
    this.keyed = new Keyed(parent, (id) => svgEl('g', { 'data-mark': id }));
  }

  sync(marks: readonly Mark[], geo: Geometry): void {
    const keep = new Set<string>();
    for (const m of marks) {
      const key = markKey(m);
      if (keep.has(key)) continue;
      const specs = markSpecs(m, geo, this.cls, this.scale);
      if (!specs.length) continue;
      keep.add(key);
      this.keyed.patch(key, specs);
    }
    this.keyed.keep(keep);
  }

  clear(): void {
    this.keyed.clear();
  }
}
