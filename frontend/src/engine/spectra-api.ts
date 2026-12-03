import { get, post, request, ApiError } from '../io/api';
import { live } from '../io/live';
import { docUrl } from './client';
import type { DocumentClient } from './client-api';
import type { FormChemDocument, Id, SpectrumObject, SpectrumTechnique } from './model';

export type YMode = 'transmittance' | 'absorbance';
export type SpectrumExportFormat = 'jdx' | 'csv';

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
  xLabel: string;
  yLabel: string;
  yMode: YMode | null;
  yModes: YMode[];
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
export interface SpectrumEdit { changed: boolean; count: number; skipped: number }
export interface SpectrumExport { name: string; mime: string; text: string }

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
const nums = (v: unknown): number[] => (Array.isArray(v) ? v.map((n) => (typeof n === 'number' ? n : Number.NaN)) : []);
const mode = (v: unknown): YMode | null => (v === 'transmittance' || v === 'absorbance' ? v : null);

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

const spectrumUrl = (doc: Id, object: Id, tail: string): string => docUrl(doc, `spectra/${encodeURIComponent(object)}/${tail}`);

function sourceDoc(doc: FormChemDocument): Id {
  const meta = (doc.meta ?? {}) as Record<string, unknown>;
  const from = (k: string): string => (isRec(meta[k]) && typeof (meta[k] as Rec).from === 'string' ? (meta[k] as Rec).from as string : '');
  return from('embedded') || from('clipboard') || doc.id;
}
const withClient = (body: Rec): Rec => (live.clientId ? { ...body, client: live.clientId } : body);

function extent(xs: number[]): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const v of xs) if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return Number.isFinite(lo) ? [lo, hi] : [0, 1];
}

const TECHNIQUES: readonly SpectrumTechnique[] = ['ir', 'raman', 'uvvis', 'ms', 'nmr'];

export function readSpectrumData(r: Rec, technique: SpectrumTechnique): SpectrumData {
  let x = nums(r.x), y = nums(r.y);
  const n = Math.min(x.length, y.length);
  x = x.slice(0, n);
  y = y.slice(0, n);
  const full = isRec(r.full) ? r.full : {};
  const axis = isRec(r.axis) ? r.axis : {};
  const ax = isRec(axis.x) ? axis.x : {}, ay = isRec(axis.y) ? axis.y : {};
  const meta = isRec(r.metadata) ? r.metadata : {};
  const tech = str(r.technique) as SpectrumTechnique;
  const [ex0, ex1] = extent(x), [ey0, ey1] = extent(y);
  return {
    technique: TECHNIQUES.includes(tech) ? tech : technique,
    nucleus: str(r.nucleus),
    title: str(r.title),
    xUnit: str(ax.unit),
    yUnit: str(ay.unit),
    xLabel: str(ax.label),
    yLabel: str(ay.label),
    yMode: mode(r.y_mode),
    yModes: Array.isArray(r.y_modes) ? r.y_modes.map(mode).filter((m): m is YMode => !!m) : [],
    sticks: r.kind === 'sticks',
    x,
    y,
    xRange: [num(full.x_min) ?? ex0, num(full.x_max) ?? ex1],
    yRange: [num(full.y_min) ?? ey0, num(full.y_max) ?? ey1],
    frequency: num(r.frequency) ?? num(meta['.OBSERVE FREQUENCY']),
    method: str(r.method),
    version: str(r.version),
  };
}

function editOf(r: Rec, list: string): SpectrumEdit {
  return { changed: r.changed === true, count: Array.isArray(r[list]) ? r[list].length : 0, skipped: num(r.skipped) ?? 0 };
}

export const spectraApi = {
  stubbed: stubOn,

  async data(doc: FormChemDocument, obj: SpectrumObject, q: SpectrumQuery, signal?: AbortSignal): Promise<SpectrumData> {
    if (stubOn()) return (await stub()).stubData(doc, obj, q);
    const p = new URLSearchParams({ n: String(Math.max(16, Math.round(q.points))) });
    if (q.from !== undefined) p.set('from', String(q.from));
    if (q.to !== undefined) p.set('to', String(q.to));
    if (q.yMode) p.set('y_mode', q.yMode);
    const r = await get<Rec>(`${spectrumUrl(sourceDoc(doc), obj.id, 'data')}?${p}`, signal);
    return readSpectrumData(isRec(r) ? r : {}, obj.technique);
  },

  async pickPeaks(client: DocumentClient, obj: SpectrumObject, range: SpectrumRange | null, opts: { threshold?: number; replace?: boolean } = {}): Promise<SpectrumEdit> {
    if (stubOn()) return (await stub()).stubPickPeaks(client, obj, range, opts.threshold);
    const body: Rec = range ? { from: range.from, to: range.to } : {};
    if (opts.threshold !== undefined) body.threshold = opts.threshold;
    if (opts.replace) body.replace = true;
    return editOf(await post<Rec>(spectrumUrl(client.id, obj.id, 'peaks'), withClient(body)), 'peaks');
  },

  async integrate(client: DocumentClient, obj: SpectrumObject, range: SpectrumRange, value?: number): Promise<SpectrumEdit> {
    if (stubOn()) return (await stub()).stubIntegrate(client, obj, range, value);
    const body: Rec = { from: range.from, to: range.to };
    if (value !== undefined) body.value = value;
    return editOf(await post<Rec>(spectrumUrl(client.id, obj.id, 'integrals'), withClient(body)), 'integrals');
  },

  async setIntegralValue(client: DocumentClient, obj: SpectrumObject, id: Id, value: number): Promise<SpectrumEdit> {
    if (stubOn()) return (await stub()).stubIntegralValue(client, obj, id, value);
    return editOf(await post<Rec>(spectrumUrl(client.id, obj.id, 'integrals'), withClient({ id, value })), 'integrals');
  },

  async exportFile(doc: FormChemDocument, obj: SpectrumObject, format: SpectrumExportFormat, original = false): Promise<SpectrumExport> {
    if (stubOn()) return (await stub()).stubExport(doc, obj, format);
    const p = new URLSearchParams({ format });
    if (original) p.set('original', '1');
    const res = await request(`${spectrumUrl(sourceDoc(doc), obj.id, 'export')}?${p}`);
    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { detail?: unknown };
      throw new ApiError(typeof body.detail === 'string' ? body.detail : res.statusText || `HTTP ${res.status}`, res.status);
    }
    const text = await res.text();
    if (!text) throw new Error('the engine returned an empty file');
    const fromDisposition = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(res.headers.get('content-disposition') ?? '')?.[1];
    const name = res.headers.get('x-formchem-filename') ?? (fromDisposition ? decodeURIComponent(fromDisposition) : '');
    return {
      name: name || (format === 'csv' ? 'spectrum.csv' : 'spectrum.jdx'),
      mime: res.headers.get('content-type')?.split(';')[0] || (format === 'csv' ? 'text/csv' : 'chemical/x-jcamp-dx'),
      text,
    };
  },
};
