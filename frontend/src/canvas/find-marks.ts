import type { FindHit } from './find';
import { fmt, inflate } from './render/geom';
import { Keyed, svgEl } from './render/svg';
import type { CanvasView } from './view';

const PAD_PT = 1.6;

export class FindMarks {
  private readonly keyed: Keyed<SVGGElement>;

  constructor(view: CanvasView) {
    this.keyed = new Keyed(view.docLayer('fc-find-marks'), (id) => svgEl('g', { 'data-find': id }));
  }

  sync(hits: readonly FindHit[], current: number): void {
    const keep = new Set<string>();
    const now = hits[current]?.target;
    for (const h of hits) {
      if (!h.box || keep.has(h.target)) continue;
      keep.add(h.target);
      const b = inflate(h.box, PAD_PT);
      const cls = h.target === now ? 'fc-find-mark is-current' : 'fc-find-mark';
      this.keyed.patch(h.target, [{ tag: 'rect', a: { x: fmt(b.x), y: fmt(b.y), width: fmt(b.w), height: fmt(b.h), rx: fmt(PAD_PT), class: cls } }]);
    }
    this.keyed.keep(keep);
  }

  clear(): void { this.keyed.clear(); }
}
