import { t } from '../i18n';

export interface PlotPoint { angle: number; energy: number }

const NS = 'http://www.w3.org/2000/svg';
const W = 420, H = 220;
const M = { l: 48, r: 14, t: 14, b: 36 };
const PW = W - M.l - M.r, PH = H - M.t - M.b;

function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, parent?: Element): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent?.appendChild(n);
  return n;
}

function set(n: Element, k: string, v: string): void {
  if (n.getAttribute(k) !== v) n.setAttribute(k, v);
}

function setText(n: Element, s: string): void {
  if (n.textContent !== s) n.textContent = s;
}

function niceStep(span: number, target: number): number {
  const raw = span / Math.max(1, target);
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

function ticks(lo: number, hi: number, target: number): number[] {
  const step = niceStep(hi - lo, target);
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

function keyed(group: Element, keys: string[], make: (k: string) => Element): Map<string, Element> {
  const have = new Map<string, Element>();
  for (const c of Array.from(group.children)) have.set(c.getAttribute('data-key') ?? '', c);
  const out = new Map<string, Element>();
  for (const k of keys) {
    let n = have.get(k);
    if (!n) { n = make(k); n.setAttribute('data-key', k); group.appendChild(n); }
    out.set(k, n);
    have.delete(k);
  }
  for (const n of have.values()) n.remove();
  return out;
}

export class ScanPlot {
  readonly svg: SVGSVGElement;
  private grid: SVGGElement;
  private xAxis: SVGGElement;
  private yAxis: SVGGElement;
  private line: SVGPathElement;
  private dots: SVGGElement;
  private minMark: SVGCircleElement;
  private readout: SVGTextElement;
  private points: PlotPoint[] = [];
  private onPick: ((i: number) => void) | null = null;

  constructor(label: string) {
    this.svg = node('svg', { viewBox: `0 0 ${W} ${H}`, class: 'fc-scan-plot', role: 'img', 'aria-label': label });
    this.grid = node('g', { class: 'fc-scan-grid' }, this.svg);
    this.xAxis = node('g', { class: 'fc-scan-axis' }, this.svg);
    this.yAxis = node('g', { class: 'fc-scan-axis' }, this.svg);
    node('line', { x1: String(M.l), y1: String(M.t + PH), x2: String(M.l + PW), y2: String(M.t + PH), class: 'fc-scan-base' }, this.svg);
    const xt = node('text', { x: String(M.l + PW / 2), y: String(H - 4), class: 'fc-scan-title', 'text-anchor': 'middle' }, this.svg);
    xt.textContent = t('Dihedral angle (degrees)');
    const yt = node('text', { x: '12', y: String(M.t + PH / 2), class: 'fc-scan-title', 'text-anchor': 'middle', transform: `rotate(-90 12 ${M.t + PH / 2})` }, this.svg);
    yt.textContent = t('Relative energy (kcal/mol)');
    this.line = node('path', { class: 'fc-scan-line', fill: 'none' }, this.svg);
    this.dots = node('g', { class: 'fc-scan-dots' }, this.svg);
    this.minMark = node('circle', { r: '6', class: 'fc-scan-min', visibility: 'hidden' }, this.svg);
    this.readout = node('text', { x: String(M.l + PW), y: String(M.t + 10), class: 'fc-scan-readout', 'text-anchor': 'end' }, this.svg);
    this.svg.addEventListener('pointerleave', () => this.hover(-1));
  }

  pick(fn: ((i: number) => void) | null): void { this.onPick = fn; }

  update(points: PlotPoint[]): void {
    this.points = points;
    const has = points.length > 0;
    const xs = points.map((p) => p.angle), es = points.map((p) => p.energy);
    const x0 = has ? Math.min(...xs) : -180, x1 = has ? Math.max(...xs) : 180;
    const e0 = has ? Math.min(0, ...es) : 0, e1 = has ? Math.max(1, ...es) : 10;
    const yStep = niceStep(e1 - e0, 4);
    const yTop = Math.max(e0 + yStep, Math.ceil(e1 / yStep - 1e-9) * yStep);
    const sx = (a: number): number => M.l + ((a - x0) / Math.max(1e-9, x1 - x0)) * PW;
    const sy = (e: number): number => M.t + PH - ((e - e0) / Math.max(1e-9, yTop - e0)) * PH;

    const xt = ticks(x0, x1, 6);
    const xNodes = keyed(this.xAxis, xt.map(String), () => node('text', { class: 'fc-scan-tick', 'text-anchor': 'middle' }));
    for (const v of xt) {
      const n = xNodes.get(String(v)) as Element;
      set(n, 'x', sx(v).toFixed(1)); set(n, 'y', String(M.t + PH + 14)); setText(n, String(v));
    }
    const yt = ticks(e0, yTop, 4);
    const yNodes = keyed(this.yAxis, yt.map(String), () => node('text', { class: 'fc-scan-tick', 'text-anchor': 'end' }));
    const gNodes = keyed(this.grid, yt.map(String), () => node('line', { class: 'fc-scan-gridline' }));
    for (const v of yt) {
      const y = sy(v).toFixed(1);
      const n = yNodes.get(String(v)) as Element;
      set(n, 'x', String(M.l - 6)); set(n, 'y', String(Number(y) + 4)); setText(n, String(v));
      const g = gNodes.get(String(v)) as Element;
      set(g, 'x1', String(M.l)); set(g, 'x2', String(M.l + PW)); set(g, 'y1', y); set(g, 'y2', y);
    }

    set(this.line, 'd', points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.angle).toFixed(1)} ${sy(p.energy).toFixed(1)}`).join(''));
    const dots = keyed(this.dots, points.map((p) => String(p.angle)), (k) => {
      const c = node('circle', { r: '4', class: 'fc-scan-dot', tabindex: '-1' });
      const hit = node('circle', { r: '11', class: 'fc-scan-hit' });
      const g = node('g', {});
      g.append(c, hit);
      g.addEventListener('pointerenter', () => this.hover(this.points.findIndex((p) => String(p.angle) === k)));
      g.addEventListener('click', () => { const i = this.points.findIndex((p) => String(p.angle) === k); if (i >= 0) this.onPick?.(i); });
      return g;
    });
    for (const p of points) {
      const g = dots.get(String(p.angle)) as Element;
      for (const c of Array.from(g.children)) { set(c, 'cx', sx(p.angle).toFixed(1)); set(c, 'cy', sy(p.energy).toFixed(1)); }
    }
    let min = -1;
    points.forEach((p, i) => { if (min < 0 || p.energy < points[min].energy) min = i; });
    set(this.minMark, 'visibility', min >= 0 ? 'visible' : 'hidden');
    if (min >= 0) { set(this.minMark, 'cx', sx(points[min].angle).toFixed(1)); set(this.minMark, 'cy', sy(points[min].energy).toFixed(1)); }
    this.hover(-1);
  }

  private hover(i: number): void {
    const p = this.points[i];
    if (p) { setText(this.readout, `${p.angle.toFixed(0)}°  ${p.energy.toFixed(2)} kcal/mol`); return; }
    let min: PlotPoint | null = null;
    for (const q of this.points) if (!min || q.energy < min.energy) min = q;
    setText(this.readout, min ? `${t('Minimum')} ${min.angle.toFixed(0)}°` : '');
  }
}
