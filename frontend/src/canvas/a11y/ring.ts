import type { CanvasView } from '../view';
import { focusExists, type FocusHit } from './nav';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MIN_R = 12;

const f1 = (n: number): string => n.toFixed(1);

export class FocusRing {
  private readonly svg: SVGSVGElement;
  private readonly halo: SVGPathElement;
  private readonly ring: SVGPathElement;
  private hit: FocusHit | null = null;
  private shown = '';

  constructor(private readonly view: CanvasView) {
    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('class', 'fc-a11y-ring-layer');
    this.svg.setAttribute('aria-hidden', 'true');
    this.halo = document.createElementNS(SVG_NS, 'path');
    this.halo.setAttribute('class', 'fc-a11y-ring-halo');
    this.ring = document.createElementNS(SVG_NS, 'path');
    this.ring.setAttribute('class', 'fc-a11y-ring');
    this.svg.append(this.halo, this.ring);
    view.root.appendChild(this.svg);
  }

  show(hit: FocusHit | null): void {
    this.hit = hit;
    this.place();
  }

  place(): void {
    const h = this.hit;
    let d = '';
    if (h && focusExists(this.view.doc, h)) {
      const f = this.view.doc.objects[h.frag];
      if (f?.kind === 'fragment') {
        const r = Math.max(MIN_R, 0.38 * this.view.style().bond_length * this.view.viewport().zoom);
        if (h.kind === 'atom') {
          const a = f.atoms[h.atom];
          const [x, y] = this.view.toScreen([a.x, a.y]);
          d = `M${f1(x + r)} ${f1(y)}A${f1(r)} ${f1(r)} 0 1 0 ${f1(x - r)} ${f1(y)}A${f1(r)} ${f1(r)} 0 1 0 ${f1(x + r)} ${f1(y)}Z`;
        } else {
          const b = f.bonds[h.bond], a1 = f.atoms[b.a], a2 = f.atoms[b.b];
          const [x0, y0] = this.view.toScreen([a1.x, a1.y]), [x1, y1] = this.view.toScreen([a2.x, a2.y]);
          const len = Math.hypot(x1 - x0, y1 - y0) || 1;
          const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
          const w = r * 0.6, inset = Math.min(len * 0.25, r);
          const sx = x0 + ux * inset, sy = y0 + uy * inset, ex = x1 - ux * inset, ey = y1 - uy * inset;
          const nx = -uy * w, ny = ux * w;
          d = `M${f1(sx + nx)} ${f1(sy + ny)}L${f1(ex + nx)} ${f1(ey + ny)}A${f1(w)} ${f1(w)} 0 0 0 ${f1(ex - nx)} ${f1(ey - ny)}L${f1(sx - nx)} ${f1(sy - ny)}A${f1(w)} ${f1(w)} 0 0 0 ${f1(sx + nx)} ${f1(sy + ny)}Z`;
        }
      }
    }
    if (d === this.shown) return;
    this.shown = d;
    this.halo.setAttribute('d', d);
    this.ring.setAttribute('d', d);
    this.view.root.classList.toggle('has-a11y-focus', !!d);
  }

  destroy(): void {
    this.svg.remove();
    this.view.root.classList.remove('has-a11y-focus');
  }
}
