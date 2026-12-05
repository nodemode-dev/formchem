export interface Fit { slope: number; intercept: number; r2: number; n: number }

export const FIT_METHOD = 'ordinary least squares, R squared = 1 - SSres / SStot';

export function leastSquares(xs: number[], ys: number[]): Fit | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  let sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; }
  const mx = sx / n, my = sy / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let ssr = 0;
  for (let i = 0; i < n; i++) {
    const e = ys[i] - (slope * xs[i] + intercept);
    ssr += e * e;
  }
  return { slope, intercept, r2: syy === 0 ? 1 : 1 - ssr / syy, n };
}

export interface Bins { lo: number; width: number; counts: number[]; members: number[][] }

export const BIN_METHOD = 'Sturges bins, k = ceil(log2 n) + 1, at most 60';

export function histogram(values: number[]): Bins {
  const n = values.length;
  if (!n) return { lo: 0, width: 1, counts: [], members: [] };
  let lo = Infinity, hi = -Infinity;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = Math.min(60, Math.max(1, Math.ceil(Math.log2(n)) + 1));
  if (hi === lo) { lo -= 0.5; hi += 0.5; }
  const width = (hi - lo) / k;
  const counts = new Array<number>(k).fill(0);
  const members: number[][] = Array.from({ length: k }, () => []);
  values.forEach((v, i) => {
    const b = Math.min(k - 1, Math.max(0, Math.floor((v - lo) / width)));
    counts[b]++;
    members[b].push(i);
  });
  return { lo, width, counts, members };
}

export function niceTicks(lo: number, hi: number, want = 6): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [];
  if (hi === lo) return [lo];
  const raw = (hi - lo) / Math.max(1, want);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

export function extent(values: number[], pad = 0.04): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!Number.isFinite(lo)) return [0, 1];
  if (hi === lo) return [lo - 1, hi + 1];
  const d = (hi - lo) * pad;
  return [lo - d, hi + d];
}

export function inPolygon(x: number, y: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function fmtNum(v: number, digits = 4): string {
  if (!Number.isFinite(v)) return '';
  if (v !== 0 && (Math.abs(v) >= 1e6 || Math.abs(v) < 1e-3)) return v.toExponential(2);
  return String(Number(v.toPrecision(digits)));
}
