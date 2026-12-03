import type { Id } from '../engine/model';
import { objectBounds, type Box } from './hit';
import { fmt, inflate } from './render/geom';
import { Keyed, svgEl } from './render/svg';
import type { CanvasView } from './view';

const PAD_PT = 3;
export const FLASH_MS = 2200;
const FADE_MS = 400;

interface Lit { until: number; key: string }

export class AgentMarks {
  private readonly keyed: Keyed<SVGGElement>;
  private readonly lit = new Map<Id, Lit>();
  private timer = 0;

  constructor(private readonly view: CanvasView) {
    this.keyed = new Keyed(view.docLayer('fc-agent-marks'), (id) => svgEl('g', { 'data-agent-mark': id }));
  }

  boxOf(id: Id): Box | null {
    if (!this.view.client) return null;
    const r = this.view.renderer as typeof this.view.renderer & { objectBox?: (id: Id) => Box | null };
    return objectBounds(this.view.doc, id, r.objectBox ? (x) => r.objectBox!(x) : undefined);
  }

  flash(ids: readonly Id[], ms = FLASH_MS): void {
    const now = performance.now();
    for (const id of ids) {
      const box = this.boxOf(id);
      if (!box) continue;
      const b = inflate(box, PAD_PT);
      const key = `${fmt(b.x)},${fmt(b.y)},${fmt(b.w)},${fmt(b.h)}`;
      const g = this.keyed.get(id);
      g.classList.remove('is-fading');
      this.keyed.patch(id, [{ tag: 'rect', a: { x: fmt(b.x), y: fmt(b.y), width: fmt(b.w), height: fmt(b.h), rx: fmt(PAD_PT), class: 'fc-agent-mark' } }], key);
      this.lit.set(id, { until: now + ms, key });
    }
    this.schedule();
  }

  clear(): void {
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.lit.clear();
    this.keyed.clear();
  }

  private schedule(): void {
    if (this.timer || !this.lit.size) return;
    const next = Math.min(...[...this.lit.values()].map((l) => l.until));
    this.timer = window.setTimeout(() => { this.timer = 0; this.sweep(); }, Math.max(16, next - performance.now()));
  }

  private sweep(): void {
    const now = performance.now();
    for (const [id, l] of [...this.lit]) {
      if (l.until > now) continue;
      const g = this.keyed.nodes.get(id)?.node;
      if (g && !g.classList.contains('is-fading') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        g.classList.add('is-fading');
        this.lit.set(id, { until: now + FADE_MS, key: l.key });
        continue;
      }
      this.lit.delete(id);
      this.keyed.drop(id);
    }
    this.schedule();
  }
}
