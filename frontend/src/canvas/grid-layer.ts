import { setAttr } from '../ui/dom';
import type { Grid, GridMarks } from './grid';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SQ3 = Math.sqrt(3);

export const GRID_MIN_PX = 4;
const FULL_MAX = 12000;
const DOT_R = 1;
const DOT_R_MAX = 1.5;
const DOT_GROW = 0.04;
const DOT_R_MAJOR = 1.6;
const ARM = 3;
const ARM_MAJOR = 5;

let seq = 0;

const f = (n: number): string => String(Math.round(n * 1e3) / 1e3);
const mod = (a: number, n: number): number => ((a % n) + n) % n;

export interface GridPlan { full: boolean; w: number; h: number; x: number; y: number; minor: string; major: string; marks: GridMarks; crisp: boolean }

class Paths {
  minor = '';
  major = '';
  constructor(private readonly n: number, private readonly showMinor: boolean) {}
  major_(k: number): boolean { return this.n > 1 && mod(k, this.n) === 0; }
  add(major: boolean, d: string): void {
    if (major) this.major += d;
    else if (this.showMinor) this.minor += d;
  }
}

const seg = (x1: number, y1: number, x2: number, y2: number): string => `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;
const dot = (x: number, y: number, r: number): string => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
const plus = (x: number, y: number, a: number): string => `M${f(x - a)} ${f(y)}h${f(2 * a)}M${f(x)} ${f(y - a)}v${f(2 * a)}`;

function mark(p: Paths, marks: GridMarks, major: boolean, x: number, y: number, c: number): void {
  if (marks === 'crosses') p.add(major, plus(x, y, Math.min(major ? ARM_MAJOR : ARM, c * (major ? 0.45 : 0.3))));
  else {
    const r = Math.min(DOT_R_MAX, Math.max(DOT_R, c * DOT_GROW));
    p.add(major, dot(x, y, Math.min((major ? DOT_R_MAJOR : 1) * r, c * 0.25)));
  }
}

function range(lo: number, hi: number, fn: (k: number) => void): void {
  for (let k = Math.ceil(lo); k <= Math.floor(hi); k++) fn(k);
}

function squareFull(p: Paths, c: number, ox: number, oy: number, pw: number, ph: number): void {
  range(-ox / c, (pw - ox) / c, (k) => p.add(p.major_(k), `M${f(ox + k * c)} 0V${f(ph)}`));
  range(-oy / c, (ph - oy) / c, (k) => p.add(p.major_(k), `M0 ${f(oy + k * c)}H${f(pw)}`));
}

function triFull(p: Paths, c: number, ox: number, oy: number, pw: number, ph: number): void {
  const w = (c * SQ3) / 2, rise = (x: number): number => ((x - ox) / w) * (c / 2);
  range(-ox / w, (pw - ox) / w, (a) => p.add(p.major_(a), `M${f(ox + a * w)} 0V${f(ph)}`));
  const family = (yl: number, yr: number): void => {
    range((0 - Math.max(yl, yr)) / c, (ph - Math.min(yl, yr)) / c, (k) => p.add(p.major_(k), seg(0, yl + k * c, pw, yr + k * c)));
  };
  family(oy + rise(0), oy + rise(pw));
  family(oy - rise(0), oy - rise(pw));
}

const vertex = (a: number, b: number): boolean => mod(a - b, 3) !== 2;
const HEX_STEPS: ReadonlyArray<[number, number]> = [[1, 0], [0, 1], [-1, 1]];

function hexFull(p: Paths, c: number, ox: number, oy: number, pw: number, ph: number): void {
  const w = (c * SQ3) / 2;
  const at = (a: number, b: number): [number, number] => [ox + a * w, oy + (a * c) / 2 + b * c];
  range(-ox / w - 1, (pw - ox) / w + 1, (a) => {
    range((0 - oy - (a * c) / 2) / c - 1, (ph - oy - (a * c) / 2) / c + 1, (b) => {
      if (!vertex(a, b)) return;
      for (const [da, db] of HEX_STEPS) {
        if (!vertex(a + da, b + db)) continue;
        const [x1, y1] = at(a, b), [x2, y2] = at(a + da, b + db);
        p.add(false, seg(x1, y1, x2, y2));
      }
    });
  });
}

function squareTile(p: Paths, marks: GridMarks, c: number, n: number): { w: number; h: number; sx: number; sy: number } {
  const h = c / 2;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) mark(p, marks, n > 1 && i === 0 && j === 0, h + i * c, h + j * c, c);
  }
  return { w: n * c, h: n * c, sx: h, sy: h };
}

function triTile(p: Paths, marks: GridMarks, c: number, n: number): { w: number; h: number; sx: number; sy: number } {
  const w = (c * SQ3) / 2;
  for (let a = 0; a < 2 * n; a++) {
    for (let j = 0; j < n; j++) mark(p, marks, p.major_(a) && p.major_(j - Math.floor(a / 2)), a * w + w / 2, (a % 2) * (c / 2) + j * c + c / 4, c);
  }
  return { w: 2 * n * w, h: n * c, sx: w / 2, sy: c / 4 };
}

function hexTile(p: Paths, marks: GridMarks, c: number): { w: number; h: number; sx: number; sy: number } {
  const w = (c * SQ3) / 2;
  const at = (a: number, b: number): [number, number] => [a * w + w / 2, (a * c) / 2 + b * c + c / 4];
  if (marks === 'lines') {
    for (let a = -1; a <= 3; a++) {
      for (let b = -3; b <= 4; b++) {
        if (!vertex(a, b)) continue;
        for (const [da, db] of HEX_STEPS) {
          if (!vertex(a + da, b + db)) continue;
          const [x1, y1] = at(a, b), [x2, y2] = at(a + da, b + db);
          p.add(false, seg(x1, y1, x2, y2));
        }
      }
    }
  } else {
    for (let a = 0; a < 2; a++) for (let b = 0; b < 3; b++) if (vertex(a, b)) mark(p, marks, false, ...at(a, b), c);
  }
  return { w: 2 * w, h: 3 * c, sx: w / 2, sy: c / 4 };
}

function triLinesTile(p: Paths, c: number, n: number): { w: number; h: number; sx: number; sy: number } {
  const w = (c * SQ3) / 2;
  const tw = 2 * n * w, th = n * c;
  const at = (a: number, b: number): [number, number] => [a * w + w / 2, (a * c) / 2 + b * c + c / 4];
  for (let a = 0; a < 2 * n; a++) p.add(p.major_(a), `M${f(a * w + w / 2)} 0V${f(th)}`);
  for (let b = -n - 2; b <= n + 1; b++) p.add(p.major_(b), seg(...at(-1, b), ...at(2 * n + 1, b)));
  for (let m = -1; m <= 2 * n + 2; m++) p.add(p.major_(m), seg(...at(-1, m + 1), ...at(2 * n + 1, m - 2 * n - 1)));
  return { w: tw, h: th, sx: w / 2, sy: c / 4 };
}

function squareLinesTile(p: Paths, c: number, n: number): { w: number; h: number; sx: number; sy: number } {
  const h = c / 2, size = n * c;
  for (let i = 0; i < n; i++) p.add(p.major_(i), `M${f(h + i * c)} 0V${f(size)}M0 ${f(h + i * c)}H${f(size)}`);
  return { w: size, h: size, sx: h, sy: h };
}

function fullCount(g: Grid, c: number, pw: number, ph: number): number {
  const w = (c * SQ3) / 2;
  if (g.lattice === 'square') return pw / c + ph / c;
  if (g.lattice === 'tri') return pw / w + 2 * (ph / c + pw / (2 * w));
  return (pw / w + 3) * (ph / c + 3);
}

export function planGrid(g: Grid, zoom: number, ox = 0, oy = 0, pw = 0, ph = 0): GridPlan | null {
  let c = g.spacing * zoom;
  let n = g.major >= 2 ? g.major : 1;
  let minor = true;
  if (!(c > 0) || !Number.isFinite(c)) return null;
  if (g.lattice === 'hex') {
    if (c < GRID_MIN_PX) return null;
    n = 1;
  } else if (c < GRID_MIN_PX) {
    if (n > 1 && c * n >= GRID_MIN_PX) minor = false;
    else {
      const k = g.lattice === 'square' ? (n > 1 ? n : 5) : 2;
      while (c < GRID_MIN_PX) c *= k;
      n = 1;
    }
  }
  const p = new Paths(n, minor);
  if (g.marks === 'lines' && pw > 0 && ph > 0 && fullCount(g, c, pw, ph) <= FULL_MAX) {
    if (g.lattice === 'square') squareFull(p, c, ox, oy, pw, ph);
    else if (g.lattice === 'tri') triFull(p, c, ox, oy, pw, ph);
    else hexFull(p, c, ox, oy, pw, ph);
    return { full: true, w: pw, h: ph, x: 0, y: 0, minor: p.minor, major: p.major, marks: g.marks, crisp: g.lattice === 'square' };
  }
  const t = g.lattice === 'hex' ? hexTile(p, g.marks, c)
    : g.marks === 'lines' ? (g.lattice === 'square' ? squareLinesTile(p, c, n) : triLinesTile(p, c, n))
    : g.lattice === 'square' ? squareTile(p, g.marks, c, n) : triTile(p, g.marks, c, n);
  return { full: false, w: t.w, h: t.h, x: ox - t.sx, y: oy - t.sy, minor: p.minor, major: p.major, marks: g.marks, crisp: g.lattice === 'square' };
}

export class GridLayer {
  readonly svg: SVGSVGElement;
  private readonly pattern: SVGPatternElement;
  private readonly tile: [SVGPathElement, SVGPathElement];
  private readonly page: [SVGPathElement, SVGPathElement];
  private key = '';

  constructor(host: HTMLElement) {
    const id = `fc-grid-${++seq}`;
    const make = <T extends SVGElement>(tag: string, attrs: Record<string, string> = {}): T => {
      const n = document.createElementNS(SVG_NS, tag) as T;
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      return n;
    };
    const pair = (): [SVGPathElement, SVGPathElement] => [make<SVGPathElement>('path', { class: 'fc-grid-minor' }), make<SVGPathElement>('path', { class: 'fc-grid-major' })];
    this.svg = make<SVGSVGElement>('svg', { class: 'fc-canvas-grid', 'aria-hidden': 'true', focusable: 'false', 'data-off': '' });
    const defs = make<SVGDefsElement>('defs');
    this.pattern = make<SVGPatternElement>('pattern', { id, patternUnits: 'userSpaceOnUse', x: '0', y: '0', width: '10', height: '10' });
    this.tile = pair();
    this.pattern.append(...this.tile);
    defs.appendChild(this.pattern);
    const rect = make<SVGRectElement>('rect', { class: 'fc-grid-tiles', width: '100%', height: '100%', fill: `url(#${id})` });
    const full = make<SVGGElement>('g', { class: 'fc-grid-page' });
    this.page = pair();
    full.append(...this.page);
    this.svg.append(defs, rect, full);
    host.appendChild(this.svg);
  }

  update(g: Grid | null, zoom: number, ox: number, oy: number, pw: number, ph: number): void {
    const key = g ? `${g.type}|${g.spacing}|${g.major}|${g.strength}|${f(zoom)}|${f(ox)}|${f(oy)}|${pw}|${ph}` : '';
    if (key === this.key) return;
    this.key = key;
    const plan = g ? planGrid(g, zoom, ox, oy, pw, ph) : null;
    if (!g || !plan) {
      setAttr(this.svg, 'data-off', '');
      return;
    }
    const [minor, major] = plan.full ? this.page : this.tile;
    const [oMinor, oMajor] = plan.full ? this.tile : this.page;
    if (!plan.full) {
      setAttr(this.pattern, 'x', f(plan.x));
      setAttr(this.pattern, 'y', f(plan.y));
      setAttr(this.pattern, 'width', f(plan.w));
      setAttr(this.pattern, 'height', f(plan.h));
    }
    setAttr(minor, 'd', plan.minor || 'M0 0');
    setAttr(major, 'd', plan.major || 'M0 0');
    setAttr(oMinor, 'd', 'M0 0');
    setAttr(oMajor, 'd', 'M0 0');
    setAttr(this.svg, 'data-mode', plan.full ? 'page' : 'tiles');
    setAttr(this.svg, 'data-marks', plan.marks);
    setAttr(this.svg, 'data-lattice', g.lattice);
    setAttr(this.svg, 'data-strength', g.strength);
    setAttr(this.svg, 'data-crisp', plan.crisp ? '' : null);
    setAttr(this.svg, 'data-off', null);
  }
}
