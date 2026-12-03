import { addIntegralOps, integralValueOps, pickedPeakOps } from '../chem/spectrum-ops';
import type { DocumentClient } from './client-api';
import type { FormChemDocument, Id, SpectrumObject } from './model';
import type { PickedPeak, SpectrumData, SpectrumEdit, SpectrumExport, SpectrumExportFormat, SpectrumQuery, SpectrumRange } from './spectra-api';

interface Line { at: number; h: number; w: number }
interface Model { lines: Line[]; range: [number, number]; base: number; dips: boolean; sticks: boolean; xUnit: string; yUnit: string; title: string; frequency: number | null }

const FINE = 8192;

function multiplet(centre: number, n: number, jHz: number, mhz: number, h: number, w: number): Line[] {
  const pascal: number[] = [1];
  for (let i = 0; i < n; i++) for (let k = pascal.length; k >= 0; k--) pascal[k] = (pascal[k] ?? 0) + (pascal[k - 1] ?? 0);
  const step = jHz / mhz;
  const sum = pascal.reduce((a, b) => a + b, 0);
  return pascal.map((c, i) => ({ at: centre + (i - n / 2) * step, h: (h * c) / sum, w }));
}

function model(obj: SpectrumObject): Model {
  const predicted = 'predicted' in obj.source;
  const shift = predicted ? 0.04 : 0;
  switch (obj.technique) {
    case 'ir':
    case 'raman':
      return {
        lines: [
          { at: 3350, h: 38, w: 140 }, { at: 2982, h: 30, w: 18 }, { at: 2938, h: 22, w: 14 }, { at: 1742 - shift * 100, h: 78, w: 14 },
          { at: 1447, h: 26, w: 10 }, { at: 1373, h: 40, w: 9 }, { at: 1241, h: 70, w: 20 }, { at: 1047, h: 52, w: 14 }, { at: 847, h: 18, w: 10 },
        ],
        range: [4000, 400], base: 96, dips: true, sticks: false, xUnit: '1/CM', yUnit: 'TRANSMITTANCE', title: 'Ethyl acetate (stub)', frequency: null,
      };
    case 'uvvis':
      return { lines: [{ at: 254, h: 0.9, w: 18 }, { at: 205, h: 1.4, w: 12 }], range: [190, 400], base: 0, dips: false, sticks: false, xUnit: 'NANOMETERS', yUnit: 'ABSORBANCE', title: 'UV-Vis (stub)', frequency: null };
    case 'ms':
      return {
        lines: [{ at: 43, h: 100, w: 0 }, { at: 45, h: 12, w: 0 }, { at: 61, h: 14, w: 0 }, { at: 70, h: 18, w: 0 }, { at: 73, h: 8, w: 0 }, { at: 88, h: 9, w: 0 }, { at: 29, h: 22, w: 0 }, { at: 27, h: 8, w: 0 }],
        range: [10, 100], base: 0, dips: false, sticks: true, xUnit: 'M/Z', yUnit: 'RELATIVE ABUNDANCE', title: 'Ethyl acetate EI (stub)', frequency: null,
      };
    default: {
      const mhz = ('predicted' in obj.source ? obj.source.predicted.frequency : undefined) ?? 400;
      if (obj.nucleus && obj.nucleus !== '1H') {
        return {
          lines: [{ at: 171.1 + shift, h: 40, w: 0.08 }, { at: 60.5 + shift, h: 90, w: 0.08 }, { at: 21.0 + shift, h: 80, w: 0.08 }, { at: 14.2 + shift, h: 85, w: 0.08 }, { at: 77.16, h: 50, w: 0.1 }],
          range: [220, -10], base: 0, dips: false, sticks: false, xUnit: 'PPM', yUnit: 'ARBITRARY UNITS', title: `${obj.nucleus} NMR (stub)`, frequency: mhz / 4,
        };
      }
      const w = 0.9 / mhz;
      return {
        lines: [
          ...multiplet(4.12 + shift, 3, 7.1, mhz, 200, w), ...multiplet(2.05 + shift, 0, 0, mhz, 300, w), ...multiplet(1.26 + shift, 2, 7.1, mhz, 300, w),
          { at: 7.26, h: 20, w }, { at: 0, h: 30, w },
        ],
        range: [12, -0.5], base: 0, dips: false, sticks: false, xUnit: 'PPM', yUnit: 'ARBITRARY UNITS', title: '1H NMR (stub)', frequency: mhz,
      };
    }
  }
}

function value(m: Model, x: number): number {
  let s = 0;
  for (const l of m.lines) {
    const d = (x - l.at) / (l.w / 2);
    s += l.h / (1 + d * d);
  }
  return m.dips ? Math.max(0.5, m.base - s) : m.base + s;
}

const toAbs = (t: number): number => 2 - Math.log10(Math.max(t, 0.01));

function bounds(m: Model, from?: number, to?: number): [number, number] {
  return [from ?? m.range[0], to ?? m.range[1]];
}

export function stubData(_doc: FormChemDocument, obj: SpectrumObject, q: SpectrumQuery): SpectrumData {
  const m = model(obj);
  const absorb = m.dips && q.yMode === 'absorbance';
  const x: number[] = [], y: number[] = [];
  if (m.sticks) {
    for (const l of [...m.lines].sort((a, b) => a.at - b.at)) { x.push(l.at); y.push(l.h); }
  } else {
    const [a, b] = bounds(m, q.from, q.to);
    const n = Math.max(2, Math.round(q.points));
    for (let i = 0; i < n; i++) {
      const xv = a + ((b - a) * i) / (n - 1);
      const lo = a + ((b - a) * (i - 0.5)) / (n - 1), hi = a + ((b - a) * (i + 0.5)) / (n - 1);
      let best = value(m, xv);
      for (const l of m.lines) if ((l.at - lo) * (l.at - hi) <= 0) best = m.dips ? Math.min(best, value(m, l.at)) : Math.max(best, value(m, l.at));
      x.push(xv);
      y.push(absorb ? toAbs(best) : best);
    }
  }
  const all = m.sticks ? m.lines.map((l) => l.h) : [...Array.from({ length: 512 }, (_, i) => value(m, m.range[0] + ((m.range[1] - m.range[0]) * i) / 511)), ...m.lines.map((l) => value(m, l.at))];
  const ys = absorb ? all.map(toAbs) : all;
  const predicted = 'predicted' in obj.source ? obj.source.predicted : null;
  return {
    technique: obj.technique,
    nucleus: obj.nucleus ?? '',
    title: predicted ? `Predicted ${obj.nucleus ?? ''} NMR`.replace(/\s+/g, ' ') : m.title,
    xUnit: m.xUnit,
    yUnit: absorb ? 'ABSORBANCE' : m.yUnit,
    xLabel: '',
    yLabel: '',
    yMode: m.dips ? (absorb ? 'absorbance' : 'transmittance') : obj.technique === 'uvvis' ? 'absorbance' : null,
    yModes: m.dips ? ['transmittance', 'absorbance'] : [],
    sticks: m.sticks,
    x,
    y,
    xRange: [Math.min(...m.range), Math.max(...m.range)],
    yRange: [Math.min(0, ...ys), Math.max(...ys)],
    frequency: m.frequency,
    method: predicted?.method ?? '',
    version: predicted?.version ?? '',
  };
}

function stubPeaks(obj: SpectrumObject, range: SpectrumRange | null, threshold = 0.05): PickedPeak[] {
  const m = model(obj);
  const [a, b] = range ? [range.from, range.to] : m.range;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  if (m.sticks) {
    const top = Math.max(...m.lines.map((l) => l.h));
    return m.lines.filter((l) => l.at >= lo && l.at <= hi && l.h >= threshold * top).map((l) => ({ x: l.at, y: l.h }));
  }
  const ys: number[] = [];
  for (let i = 0; i <= FINE; i++) ys.push(value(m, lo + ((hi - lo) * i) / FINE));
  const sign = m.dips ? -1 : 1;
  const scale = Math.max(...ys.map((v) => Math.abs(v - m.base))) || 1;
  const out: PickedPeak[] = [];
  for (let i = 1; i < FINE; i++) {
    const v = sign * ys[i];
    if (v > sign * ys[i - 1] && v >= sign * ys[i + 1] && Math.abs(ys[i] - m.base) >= threshold * scale) {
      out.push({ x: Math.round((lo + ((hi - lo) * i) / FINE) * 1000) / 1000, y: ys[i] });
    }
  }
  return out;
}

function stubAreas(obj: SpectrumObject, ranges: SpectrumRange[]): number[] {
  const m = model(obj);
  return ranges.map((r) => {
    const lo = Math.min(r.from, r.to), hi = Math.max(r.from, r.to);
    const n = 2000;
    let s = 0;
    for (let i = 0; i < n; i++) s += value(m, lo + ((hi - lo) * (i + 0.5)) / n) - m.base;
    return Math.abs((s * (hi - lo)) / n);
  });
}

export function stubPickPeaks(client: DocumentClient, obj: SpectrumObject, range: SpectrumRange | null, threshold?: number): SpectrumEdit {
  const picked = stubPeaks(obj, range, threshold);
  const m = model(obj);
  const tol = Math.abs(m.range[0] - m.range[1]) / 2000;
  const ops = pickedPeakOps(obj, picked, tol);
  const before = obj.peaks?.length ?? 0;
  const changed = ops.length > 0 && client.commit('Pick Peaks', ops) !== null;
  const now = client.doc.objects[obj.id];
  const added = changed && now?.kind === 'spectrum' ? (now.peaks?.length ?? 0) - before : 0;
  return { changed, count: added, skipped: picked.length - added };
}

export function stubIntegrate(client: DocumentClient, obj: SpectrumObject, range: SpectrumRange, value?: number): SpectrumEdit {
  const areas = stubAreas(obj, [...(obj.integrals ?? []), range]);
  const added = addIntegralOps(obj, range, areas);
  let ops = added.ops;
  if (value !== undefined && ops.length) {
    const next: SpectrumObject = { ...obj, integrals: (ops[0] as { value?: SpectrumObject['integrals'] }).value ?? [] };
    const typed = integralValueOps(next, added.id, value, stubAreas(next, next.integrals ?? []));
    if (typed.length) ops = typed;
  }
  const changed = ops.length > 0 && client.commit('Integrate', ops) !== null;
  return { changed, count: changed ? 1 : 0, skipped: 0 };
}

export function stubIntegralValue(client: DocumentClient, obj: SpectrumObject, id: Id, value: number): SpectrumEdit {
  const ops = integralValueOps(obj, id, value, stubAreas(obj, obj.integrals ?? []));
  const changed = ops.length > 0 && client.commit('Set Integral', ops) !== null;
  return { changed, count: changed ? obj.integrals?.length ?? 0 : 0, skipped: 0 };
}

export function stubExport(doc: FormChemDocument, obj: SpectrumObject, format: SpectrumExportFormat): SpectrumExport {
  const d = stubData(doc, obj, { points: 1024 });
  const rows = d.x.map((x, i) => `${x.toFixed(4)},${d.y[i].toFixed(4)}`);
  if (format === 'csv') return { name: 'spectrum.csv', mime: 'text/csv', text: `x,y\n${rows.join('\n')}\n` };
  const text = [`##TITLE=${d.title}`, '##JCAMP-DX=5.01', `##DATA TYPE=${obj.technique.toUpperCase()} SPECTRUM`, `##XUNITS=${d.xUnit}`, `##YUNITS=${d.yUnit}`,
    `##NPOINTS=${d.x.length}`, '##XYPOINTS=(XY..XY)', ...rows, '##END='].join('\n');
  return { name: 'spectrum.jdx', mime: 'chemical/x-jcamp-dx', text: `${text}\n` };
}
