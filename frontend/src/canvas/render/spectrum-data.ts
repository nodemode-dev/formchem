import { isFragment, type FormChemDocument, type SpectrumObject } from '../../engine/model';
import { spectraApi, type SpectrumData, type YMode } from '../../engine/spectra-api';

export interface SpectrumWant { from?: number; to?: number; points: number; yMode?: YMode | null }
export interface SpectrumHave { data: SpectrumData | null; loading: boolean; error: string | null; exact: boolean }

type State = 'loading' | 'ok' | 'error';
interface Entry { base: string; span: string; points: number; state: State; data: SpectrumData | null; error: string | null; used: number }

const MIN_POINTS = 64;
const MAX_POINTS = 8192;
const MAX_ENTRIES = 96;

export function pointsFor(widthPt: number, scale: number): number {
  const px = Math.max(1, widthPt * Math.max(scale, 0.05));
  return Math.min(MAX_POINTS, Math.max(MIN_POINTS, 2 ** Math.ceil(Math.log2(px))));
}

function sourceSig(doc: FormChemDocument, obj: SpectrumObject): string {
  const src = obj.source;
  if (!('predicted' in src)) return JSON.stringify(src);
  const frag = doc.objects[src.predicted.fragment];
  if (!isFragment(frag)) return JSON.stringify(src);
  const atoms = Object.values(frag.atoms).map((a) => `${a.id}:${a.element}${a.charge ?? ''}${a.isotope ?? ''}${a.hydrogens ?? ''}${a.label ?? ''}`).join(',');
  const bonds = Object.values(frag.bonds).map((b) => `${b.a}-${b.b}:${b.order ?? 1}`).join(',');
  return `${JSON.stringify(src)}|${atoms}|${bonds}`;
}

export class SpectrumCache {
  epoch = 0;
  private entries = new Map<string, Entry>();
  private latest = new Map<string, Entry>();
  private shown = new Map<string, Entry>();
  private listeners = new Set<() => void>();
  private clock = 0;
  private queued = false;

  baseKey(doc: FormChemDocument, obj: SpectrumObject, yMode: YMode | null | undefined): string {
    return `${doc.id}|${obj.id}|${obj.technique}|${obj.nucleus ?? ''}|${yMode ?? ''}|${sourceSig(doc, obj)}`;
  }

  private ownerKey(doc: FormChemDocument, obj: SpectrumObject, yMode: YMode | null | undefined): string {
    return `${doc.id}|${obj.id}|${yMode ?? ''}`;
  }

  have(doc: FormChemDocument, obj: SpectrumObject, want: SpectrumWant, request = true): SpectrumHave {
    const base = this.baseKey(doc, obj, want.yMode);
    const span = `${want.from ?? ''}:${want.to ?? ''}`;
    let best: Entry | null = null, loading = false, error: string | null = null;
    for (const e of this.entries.values()) {
      if (e.base !== base || e.span !== span) continue;
      if (e.state === 'loading' && e.points >= want.points) loading = true;
      if (e.state === 'error' && e.points >= want.points) error = e.error;
      if (e.state === 'ok' && (!best || (best.points < want.points ? e.points > best.points : e.points >= want.points && e.points < best.points))) best = e;
    }
    const exact = !!best && best.points >= want.points;
    if (!exact && !loading && !error && request) {
      this.load(doc, obj, base, span, want);
      loading = true;
    }
    const pick = best ?? this.latest.get(base) ?? this.shown.get(this.ownerKey(doc, obj, want.yMode)) ?? null;
    if (pick) pick.used = ++this.clock;
    return { data: pick?.data ?? null, loading, error, exact };
  }

  async ready(doc: FormChemDocument, obj: SpectrumObject, want: SpectrumWant): Promise<SpectrumHave> {
    const now = this.have(doc, obj, want);
    if (now.exact || now.error) return now;
    return new Promise((resolve) => {
      const off = this.subscribe(() => {
        const h = this.have(doc, obj, want, false);
        if (h.exact || h.error || !h.loading) { off(); resolve(h); }
      });
    });
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  clear(): void {
    this.entries.clear();
    this.latest.clear();
    this.shown.clear();
    this.bump();
  }

  private holds(base: string, span: string, points: number): boolean {
    for (const e of this.entries.values()) if (e.base === base && e.span === span && e.points >= points && e.state !== 'error') return true;
    return false;
  }

  private otherModes(doc: FormChemDocument, obj: SpectrumObject, span: string, want: SpectrumWant, entry: Entry, data: SpectrumData): void {
    for (const mode of data.yModes) {
      const base = this.baseKey(doc, obj, mode);
      if (this.holds(base, span, want.points)) continue;
      if (mode === data.yMode) {
        const same: Entry = { ...entry, base };
        this.entries.set(`${base}#${span}#${want.points}`, same);
        if (want.from === undefined && want.to === undefined) { this.latest.set(base, same); this.shown.set(this.ownerKey(doc, obj, mode), same); }
      } else if (mode !== want.yMode) {
        this.load(doc, obj, base, span, { ...want, yMode: mode }, true);
      }
    }
  }

  private load(doc: FormChemDocument, obj: SpectrumObject, base: string, span: string, want: SpectrumWant, ahead = false): void {
    const key = `${base}#${span}#${want.points}`;
    const entry: Entry = { base, span, points: want.points, state: 'loading', data: null, error: null, used: ++this.clock };
    this.entries.set(key, entry);
    this.trim();
    spectraApi.data(doc, obj, { from: want.from, to: want.to, points: want.points, yMode: want.yMode ?? undefined }).then(
      (data) => {
        entry.state = 'ok';
        entry.data = data;
        const whole = want.from === undefined && want.to === undefined;
        if (whole) this.latest.set(base, entry);
        else if (!this.latest.has(base)) this.latest.set(base, entry);
        const owner = this.ownerKey(doc, obj, want.yMode);
        if (whole || !this.shown.has(owner)) this.shown.set(owner, entry);
        if (!ahead) this.otherModes(doc, obj, span, want, entry, data);
        this.bump();
      },
      (e: unknown) => {
        entry.state = 'error';
        entry.error = e instanceof Error ? e.message : String(e);
        this.bump();
      },
    );
  }

  private trim(): void {
    if (this.entries.size <= MAX_ENTRIES) return;
    const keep = new Set([...this.latest.values(), ...this.shown.values()]);
    const old = [...this.entries.entries()].filter(([, e]) => e.state !== 'loading' && !keep.has(e)).sort((a, b) => a[1].used - b[1].used);
    for (const [k] of old.slice(0, this.entries.size - MAX_ENTRIES)) this.entries.delete(k);
  }

  private bump(): void {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      this.epoch++;
      for (const fn of [...this.listeners]) fn();
    });
  }
}

export const spectrumCache = new SpectrumCache();
