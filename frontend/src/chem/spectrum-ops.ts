import { newId, type AtomRef, type FormChemDocument, type Id, type SpectrumIntegral, type SpectrumMultiplet, type SpectrumObject, type SpectrumPeak } from '../engine/model';
import { objectPath, type Op } from '../engine/ops';
import type { PickedPeak, SpectrumRange, YMode } from '../engine/spectra-api';

export type MarkList = 'peaks' | 'integrals' | 'multiplets';
export type AnyMark = SpectrumPeak | SpectrumIntegral | SpectrumMultiplet;
export interface FoundMark { list: MarkList; index: number; mark: AnyMark }

const LISTS: readonly MarkList[] = ['peaks', 'integrals', 'multiplets'];
const round = (v: number, d = 4): number => Math.round(v * 10 ** d) / 10 ** d;

export function spectrumOf(doc: FormChemDocument, id: Id | null | undefined): SpectrumObject | null {
  const o = id ? doc.objects[id] : undefined;
  return o?.kind === 'spectrum' ? o : null;
}

export function findMark(obj: SpectrumObject, id: Id): FoundMark | null {
  for (const list of LISTS) {
    const arr = (obj[list] ?? []) as AnyMark[];
    const index = arr.findIndex((m) => m.id === id);
    if (index >= 0) return { list, index, mark: arr[index] };
  }
  return null;
}

export function marksLinkedTo(obj: SpectrumObject, frag: Id, atom: Id): Id[] {
  const out: Id[] = [];
  for (const list of LISTS) for (const m of (obj[list] ?? []) as AnyMark[]) if (m.atoms?.object === frag && m.atoms.atoms.includes(atom)) out.push(m.id);
  return out;
}

const setKey = (obj: SpectrumObject, key: string, value: unknown): Op => ({ op: 'set', path: objectPath(obj.id, key), value });

export function setList(obj: SpectrumObject, list: MarkList, items: AnyMark[]): Op {
  return items.length ? setKey(obj, list, items) : { op: 'set', path: objectPath(obj.id, list) };
}

const sortPeaks = (list: SpectrumPeak[]): SpectrumPeak[] => [...list].sort((a, b) => b.x - a.x);

export function pickedPeakOps(obj: SpectrumObject, picked: PickedPeak[], tolerance: number): Op[] {
  const have = obj.peaks ?? [];
  const fresh = picked.filter((p) => !have.some((q) => Math.abs(q.x - p.x) <= tolerance)).map((p): SpectrumPeak => ({ id: newId('k'), x: round(p.x), y: round(p.y) }));
  if (!fresh.length) return [];
  return [setList(obj, 'peaks', sortPeaks([...have, ...fresh]))];
}

export function addPeakOps(obj: SpectrumObject, x: number, y: number | null): { ops: Op[]; id: Id } {
  const id = newId('k');
  const peak: SpectrumPeak = y === null ? { id, x: round(x) } : { id, x: round(x), y: round(y) };
  return { ops: [setList(obj, 'peaks', sortPeaks([...(obj.peaks ?? []), peak]))], id };
}

export function removeMarkOps(obj: SpectrumObject, id: Id): Op[] {
  const f = findMark(obj, id);
  if (!f) return [];
  const arr = (obj[f.list] ?? []) as AnyMark[];
  return [setList(obj, f.list, arr.filter((m) => m.id !== id))];
}

export function linkOps(obj: SpectrumObject, id: Id, ref: AtomRef | null): Op[] {
  const f = findMark(obj, id);
  if (!f) return [];
  const arr = ((obj[f.list] ?? []) as AnyMark[]).map((m) => {
    if (m.id !== id) return m;
    const next = { ...m };
    if (ref && ref.atoms.length) next.atoms = { object: ref.object, atoms: [...new Set(ref.atoms)] };
    else delete next.atoms;
    return next;
  });
  return [setList(obj, f.list, arr)];
}

export function integralScale(obj: SpectrumObject, areas: number[], typed: { index: number; value: number } | null): number {
  const list = obj.integrals ?? [];
  if (typed && areas[typed.index] > 0) return typed.value / areas[typed.index];
  const ref = list.findIndex((g, i) => g.value !== undefined && areas[i] > 0);
  if (ref >= 0) return (list[ref].value as number) / areas[ref];
  const first = areas.find((a) => a > 0);
  return first ? 1 / first : 1;
}

export function addIntegralOps(obj: SpectrumObject, range: SpectrumRange, areas: number[]): { ops: Op[]; id: Id } {
  const list = obj.integrals ?? [];
  const id = newId('k');
  const from = Math.max(range.from, range.to), to = Math.min(range.from, range.to);
  const all: SpectrumIntegral[] = [...list, { id, from: round(from), to: round(to) }];
  const k = integralScale({ ...obj, integrals: all }, areas, null);
  const next = all.map((g, i) => ({ ...g, value: round(areas[i] * k, 3) }));
  next.sort((a, b) => b.from - a.from);
  return { ops: [setList(obj, 'integrals', next)], id };
}

export function integralValueOps(obj: SpectrumObject, id: Id, value: number, areas: number[]): Op[] {
  const list = obj.integrals ?? [];
  const index = list.findIndex((g) => g.id === id);
  if (index < 0 || !(value > 0) || areas.length !== list.length) return [];
  const k = integralScale(obj, areas, { index, value });
  return [setList(obj, 'integrals', list.map((g, i) => ({ ...g, value: i === index ? value : round(areas[i] * k, 3) })))];
}

export function viewOps(obj: SpectrumObject, patch: Partial<NonNullable<SpectrumObject['view']>>): Op[] {
  const next: Record<string, unknown> = { ...(obj.view ?? {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === null) delete next[k];
    else next[k] = v;
  }
  if (JSON.stringify(next) === JSON.stringify(obj.view ?? {})) return [];
  return [Object.keys(next).length ? setKey(obj, 'view', next) : { op: 'set', path: objectPath(obj.id, 'view') }];
}

export function yModeOps(obj: SpectrumObject, mode: YMode): Op[] {
  return viewOps(obj, { y_mode: mode, y_from: undefined, y_to: undefined });
}

export function markLabel(obj: SpectrumObject, m: AnyMark): string {
  if ('shift' in m) return `${m.shift.toFixed(2)} ${m.kind ?? 'm'}`;
  if ('from' in m) return `${m.from.toFixed(2)} to ${m.to.toFixed(2)}`;
  return obj.technique === 'ir' || obj.technique === 'raman' ? Math.round(m.x).toString() : m.x.toFixed(obj.technique === 'nmr' ? 2 : 1);
}
