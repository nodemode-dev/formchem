import type { SpectrumObject, SpectrumTechnique } from '../../engine/model';
import type { SpectrumData, YMode } from '../../engine/spectra-api';
import type { Box } from './geom';

export interface Range { from: number; to: number }
export interface Tick { v: number; text: string }

export interface PlotFrame {
  box: Box;
  x: Range;
  y: Range;
  yMode: YMode | null;
  percent: boolean;
}

const DEFAULT_X: Record<SpectrumTechnique, Range> = {
  ir: { from: 4000, to: 400 },
  raman: { from: 3500, to: 100 },
  uvvis: { from: 190, to: 800 },
  ms: { from: 0, to: 200 },
  nmr: { from: 12, to: -0.5 },
};

const NMR_X: Record<string, Range> = {
  '1H': { from: 12, to: -0.5 },
  '13C': { from: 220, to: -10 },
  '19F': { from: 50, to: -250 },
  '31P': { from: 250, to: -250 },
};

export const decreasingX = (t: SpectrumTechnique): boolean => t === 'ir' || t === 'raman' || t === 'nmr';

export function defaultX(obj: Pick<SpectrumObject, 'technique' | 'nucleus'>): Range {
  return obj.technique === 'nmr' ? NMR_X[obj.nucleus ?? '1H'] ?? DEFAULT_X.nmr : DEFAULT_X[obj.technique];
}

export function hasYAxis(t: SpectrumTechnique): boolean {
  return t !== 'nmr';
}

export function yModeOf(obj: SpectrumObject, data: SpectrumData | null): YMode | null {
  if (obj.technique !== 'ir' && obj.technique !== 'uvvis' && obj.technique !== 'raman') return null;
  return obj.view?.y_mode ?? data?.yMode ?? (obj.technique === 'ir' ? 'transmittance' : obj.technique === 'uvvis' ? 'absorbance' : null);
}

export function fullX(obj: SpectrumObject, data: SpectrumData | null): Range {
  if (!data) return defaultX(obj);
  const [lo, hi] = data.sticks && data.x.length ? [Math.max(0, Math.floor((Math.min(...data.x) - 5) / 10) * 10), Math.ceil((Math.max(...data.x) + 5) / 10) * 10] : [Math.min(...data.xRange), Math.max(...data.xRange)];
  return decreasingX(obj.technique) ? { from: hi, to: lo } : { from: lo, to: hi };
}

export function xRangeOf(obj: SpectrumObject, data: SpectrumData | null): Range {
  const full = fullX(obj, data);
  const v = obj.view;
  return { from: v?.x_from ?? full.from, to: v?.x_to ?? full.to };
}

export function yRangeOf(obj: SpectrumObject, data: SpectrumData | null, yMode: YMode | null): { range: Range; percent: boolean } {
  const [lo, hi] = data ? data.yRange : [0, 100];
  const percent = yMode === 'transmittance' && hi > 1.5;
  let range: Range;
  if (yMode === 'transmittance') range = { from: Math.min(0, lo), to: percent ? Math.max(100, hi) : Math.max(1, hi) };
  else if (obj.technique === 'ms') range = { from: 0, to: (hi || 100) * 1.08 };
  else if (obj.technique === 'nmr') range = { from: lo - (hi - lo) * 0.04, to: hi + (hi - lo) * 0.28 };
  else range = { from: Math.min(0, lo), to: hi + (hi - lo) * 0.08 || 1 };
  const v = obj.view;
  return { range: { from: v?.y_from ?? range.from, to: v?.y_to ?? range.to }, percent };
}

export function frameOf(obj: SpectrumObject, data: SpectrumData | null, box: Box = obj): PlotFrame {
  const yMode = yModeOf(obj, data);
  const y = yRangeOf(obj, data, yMode);
  return { box: { x: box.x, y: box.y, w: box.w, h: box.h }, x: xRangeOf(obj, data), y: y.range, yMode, percent: y.percent };
}

export const sx = (f: PlotFrame, v: number): number => f.box.x + ((v - f.x.from) / (f.x.to - f.x.from || 1)) * f.box.w;
export const sy = (f: PlotFrame, v: number): number => f.box.y + f.box.h - ((v - f.y.from) / (f.y.to - f.y.from || 1)) * f.box.h;
export const vx = (f: PlotFrame, px: number): number => f.x.from + ((px - f.box.x) / (f.box.w || 1)) * (f.x.to - f.x.from);
export const vy = (f: PlotFrame, py: number): number => f.y.from + ((f.box.y + f.box.h - py) / (f.box.h || 1)) * (f.y.to - f.y.from);

export function niceStep(span: number, count: number): number {
  const raw = Math.abs(span) / Math.max(1, count);
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

function decimals(step: number): number {
  const d = Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));
  const scaled = step * Math.pow(10, d);
  return Math.abs(scaled - Math.round(scaled)) > 1e-6 ? d + 1 : d;
}

export function ticks(r: Range, count: number): Tick[] {
  const step = niceStep(r.to - r.from, count);
  const lo = Math.min(r.from, r.to), hi = Math.max(r.from, r.to);
  const d = decimals(step);
  const out: Tick[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9 && out.length < 200; v += step) {
    const q = Math.abs(v) < step * 1e-9 ? 0 : v;
    out.push({ v: q, text: q.toFixed(d) });
  }
  return out;
}

const SUP_MINUS_ONE = 'cm⁻¹';

const prettyUnits = (s: string): string => s.replace(/cm-1|1\/cm/gi, SUP_MINUS_ONE).replace(/\bum\b/g, 'µm');

export function xTitle(obj: SpectrumObject, data: SpectrumData | null): string {
  if (data?.xLabel) return prettyUnits(data.xLabel);
  const u = (data?.xUnit ?? '').toUpperCase();
  switch (obj.technique) {
    case 'ir':
      return u === 'MICROMETERS' ? 'Wavelength (µm)' : 'Wavenumber (cm⁻¹)';
    case 'raman':
      return 'Raman shift (cm⁻¹)';
    case 'uvvis':
      return 'Wavelength (nm)';
    case 'ms':
      return 'm/z';
    default:
      return u === 'HZ' ? 'Frequency (Hz)' : 'δ (ppm)';
  }
}

export function yTitle(obj: SpectrumObject, data: SpectrumData | null, f: PlotFrame): string {
  if (data?.yLabel && (!f.yMode || f.yMode === data.yMode)) return prettyUnits(data.yLabel);
  if (f.yMode === 'transmittance') return f.percent ? 'Transmittance (%)' : 'Transmittance';
  if (f.yMode === 'absorbance') return 'Absorbance';
  if (obj.technique === 'ms') return 'Relative abundance (%)';
  const u = data?.yUnit ?? '';
  return u && !/ARBITRARY/i.test(u) ? u.charAt(0) + u.slice(1).toLowerCase() : 'Intensity';
}

const SUPER: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

export function nucleusText(nucleus: string | undefined): string {
  const m = /^(\d+)([A-Za-z]+)$/.exec(nucleus ?? '');
  return m ? `${[...m[1]].map((c) => SUPER[c] ?? c).join('')}${m[2]}` : nucleus ?? '';
}

export function spectrumTitle(obj: SpectrumObject, data: SpectrumData | null): string {
  const pred = 'predicted' in obj.source ? obj.source.predicted : null;
  const kind = obj.technique === 'nmr' ? `${nucleusText(obj.nucleus ?? data?.nucleus ?? '1H')} NMR` : obj.technique === 'ms' ? 'MS' : obj.technique === 'uvvis' ? 'UV-Vis' : obj.technique === 'raman' ? 'Raman' : 'IR';
  const mhz = pred?.frequency ?? data?.frequency ?? null;
  const f = obj.technique === 'nmr' && mhz ? Math.round(mhz) : null;
  if (pred) {
    const how = [pred.method || data?.method, pred.version || data?.version].filter(Boolean).join(' ');
    if (f !== null) return how ?`Predicted ${kind}, ${f} MHz (${how})` : `Predicted ${kind}, ${f} MHz`;
    return how ? `Predicted ${kind} (${how})` : `Predicted ${kind}`;
  }
  const head = data?.title || kind;
  return f !== null ? `${head}, ${f} MHz` : head;
}

export function formatX(obj: SpectrumObject, v: number): string {
  switch (obj.technique) {
    case 'ir':
    case 'raman':
      return Math.round(v).toString();
    case 'ms':
      return Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v).toString() : v.toFixed(1);
    case 'uvvis':
      return v.toFixed(0);
    default:
      return obj.nucleus && obj.nucleus !== '1H' ? v.toFixed(1) : v.toFixed(2);
  }
}

export function within(r: Range, v: number): boolean {
  return (v - r.from) * (v - r.to) <= 0;
}
