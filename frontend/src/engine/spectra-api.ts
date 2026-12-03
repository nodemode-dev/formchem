import { get, post } from '../io/api';
import { docUrl } from './client';
import type { FormChemDocument, Id, SpectrumObject, SpectrumTechnique } from './model';

export type YMode = 'transmittance' | 'absorbance';
export type SpectrumExportFormat = 'jcamp' | 'csv';

export interface SpectrumRange { from: number; to: number }

export interface SpectrumQuery {
  from?: number;
  to?: number;
  points: number;
  yMode?: YMode;
}

export interface SpectrumData {
  technique: SpectrumTechnique;
  nucleus: string;
  title: string;
  xUnit: string;
  yUnit: string;
  yMode: YMode | null;
  sticks: boolean;
  x: number[];
  y: number[];
  xRange: [number, number];
  yRange: [number, number];
  frequency: number | null;
  method: string;
  version: string;
}

export interface PickedPeak { x: number; y: number }
export interface SpectrumExport { name: string; mime: string; text: string }

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.map((n) => (typeof n === 'number' ? n : Number.NaN)) : []);
const pair = (v: unknown, d: [number, number]): [number, number] => {
  const a = nums(v);
  return a.length >= 2 && Number.isFinite(a[0]) && Number.isFinite(a[1]) ? [a[0], a[1]] : d;
};

const STUB_KEY = 'formchem.spectraStub';

function stubOn(): boolean {
  try { return localStorage.getItem(STUB_KEY) === '1'; } catch { return false; }
}

export function setSpectraStub(on: boolean): void {
  try { if (on) localStorage.setItem(STUB_KEY, '1'); else localStorage.removeItem(STUB_KEY); } catch { return; }
}

type StubModule = typeof import('./spectra-stub');
let stubMod: Promise<StubModule> | null = null;
const stub = (): Promise<StubModule> => (stubMod ??= import('./spectra-stub'));

const spectrumUrl = (doc: Id, object: Id, tail = ''): string => docUrl(doc, `spectra/${encodeURIComponent(object)}${tail ? `/${tail}` : ''}`);

function extent(xs: number[]): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const v of xs) if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return Number.isFinite(lo) ? [lo, hi] : [0, 1];
}

export function readSpectrumData(r: Rec, technique: SpectrumTechnique): SpectrumData {
  let x = nums(r.x), y = nums(r.y);
  if (!x.length && Array.isArray(r.points)) {
    x = [];
    y = [];
    for (const p of r.points) if (Array.isArray(p) && p.length >= 2) { x.push(Number(p[0])); y.push(Number(p[1])); }
  }
  const n = Math.min(x.length, y.length);
  x = x.slice(0, n);
  y = y.slice(0, n);
  const mode = str(r.y_mode);
  const tech = str(r.technique) as SpectrumTechnique;
  return {
    technique: ['ir', 'raman', 'uvvis', 'ms', 'nmr'].includes(tech) ? tech : technique,
    nucleus: str(r.nucleus),
    title: str(r.title),
    xUnit: str(r.x_unit),
    yUnit: str(r.y_unit),
    yMode: mode === 'transmittance' || mode === 'absorbance' ? mode : null,
    sticks: r.sticks === true || r.kind === 'sticks' || r.kind === 'peaks',
    x,
    y,
    xRange: pair(r.x_range, extent(x)),
    yRange: pair(r.y_range, extent(y)),
    frequency: num(r.frequency),
    method: str(r.method),
    version: str(r.version),
  };
}

export const spectraApi = {
  stubbed: stubOn,

  async data(doc: FormChemDocument, obj: SpectrumObject, q: SpectrumQuery, signal?: AbortSignal): Promise<SpectrumData> {
    if (stubOn()) return (await stub()).stubData(doc, obj, q);
    const p = new URLSearchParams({ points: String(Math.round(q.points)) });
    if (q.from !== undefined) p.set('from', String(q.from));
    if (q.to !== undefined) p.set('to', String(q.to));
    if (q.yMode) p.set('y_mode', q.yMode);
    const r = await get<Rec>(`${spectrumUrl(doc.id, obj.id)}?${p}`, signal);
    return readSpectrumData(isRec(r) ? r : {}, obj.technique);
  },

  async pickPeaks(doc: FormChemDocument, obj: SpectrumObject, range: SpectrumRange | null, threshold?: number): Promise<PickedPeak[]> {
    if (stubOn()) return (await stub()).stubPeaks(doc, obj, range, threshold);
    const body: Rec = range ? { from: range.from, to: range.to } : {};
    if (threshold !== undefined) body.threshold = threshold;
    const r = await post<Rec>(spectrumUrl(doc.id, obj.id, 'peaks'), body);
    const list = Array.isArray(r.peaks) ? r.peaks : [];
    return list.filter(isRec).map((p) => ({ x: num(p.x) ?? Number.NaN, y: num(p.y) ?? 0 })).filter((p) => Number.isFinite(p.x));
  },

  async areas(doc: FormChemDocument, obj: SpectrumObject, ranges: SpectrumRange[]): Promise<number[]> {
    if (!ranges.length) return [];
    if (stubOn()) return (await stub()).stubAreas(doc, obj, ranges);
    const r = await post<Rec>(spectrumUrl(doc.id, obj.id, 'integrate'), { ranges: ranges.map((g) => [g.from, g.to]) });
    const out = nums(r.areas);
    if (out.length !== ranges.length) throw new Error('the engine returned the wrong number of areas');
    return out.map((a) => Math.abs(a));
  },

  async exportText(doc: FormChemDocument, obj: SpectrumObject, format: SpectrumExportFormat): Promise<SpectrumExport> {
    if (stubOn()) return (await stub()).stubExport(doc, obj, format);
    const r = await get<Rec>(`${spectrumUrl(doc.id, obj.id, 'export')}?format=${format}`);
    const text = str(r.text);
    if (!text) throw new Error('the engine returned an empty file');
    return {
      name: str(r.name, format === 'csv' ? 'spectrum.csv' : 'spectrum.jdx'),
      mime: str(r.mime, format === 'csv' ? 'text/csv' : 'chemical/x-jcamp-dx'),
      text,
    };
  },
};
