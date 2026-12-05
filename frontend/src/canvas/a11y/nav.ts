import type { Atom, FormChemDocument, Fragment, Id, Page } from '../../engine/model';
import { objectBounds, visibleOrder } from '../hit';
import type { Hit } from '../types';

export type AtomHit = Extract<Hit, { kind: 'atom' }>;
export type BondHit = Extract<Hit, { kind: 'bond' }>;
export type FocusHit = AtomHit | BondHit;

export const ARROWS: Readonly<Record<string, number>> = { ArrowRight: 0, ArrowUp: 90, ArrowLeft: 180, ArrowDown: 270 };
const MAX_OFF = 89.9;

export const angleOf = (from: { x: number; y: number }, to: { x: number; y: number }): number =>
  ((Math.atan2(-(to.y - from.y), to.x - from.x) * 180) / Math.PI + 360) % 360;

export const angDiff = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

export const atomHit = (frag: Id, atom: Id): AtomHit => ({ kind: 'atom', frag, atom, d: 0 });
export const bondHit = (frag: Id, bond: Id): BondHit => ({ kind: 'bond', frag, bond, d: 0, t: 0.5 });

export function fragmentsInReadingOrder(doc: FormChemDocument, page: Page, bondLength: number): Fragment[] {
  const row = bondLength * 3;
  const out: Array<{ f: Fragment; x: number; y: number }> = [];
  for (const id of visibleOrder(doc, page)) {
    const o = doc.objects[id];
    if (o?.kind !== 'fragment' || o.locked || !Object.keys(o.atoms).length) continue;
    const b = objectBounds(doc, id);
    if (b) out.push({ f: o, x: b.x, y: b.y });
  }
  out.sort((a, b) => Math.round(a.y / row) - Math.round(b.y / row) || a.x - b.x);
  return out.map((x) => x.f);
}

export function atomOrder(doc: FormChemDocument, page: Page, bondLength: number): AtomHit[] {
  const out: AtomHit[] = [];
  for (const f of fragmentsInReadingOrder(doc, page, bondLength)) for (const id of Object.keys(f.atoms)) out.push(atomHit(f.id, id));
  return out;
}

export function positionOf(order: readonly AtomHit[], h: Hit | null): number {
  if (!h || h.kind !== 'atom') return -1;
  return order.findIndex((x) => x.frag === h.frag && x.atom === h.atom);
}

export function stepAtom(order: readonly AtomHit[], current: Hit | null, back: boolean, doc?: FormChemDocument): AtomHit | null {
  if (!order.length) return null;
  if (current?.kind === 'bond') {
    const f = doc?.objects[current.frag];
    const b = f?.kind === 'fragment' ? f.bonds[current.bond] : undefined;
    const ends = b ? [positionOf(order, atomHit(current.frag, b.a)), positionOf(order, atomHit(current.frag, b.b))].filter((i) => i >= 0) : [];
    if (ends.length) {
      const first = Math.min(...ends);
      const next = back ? first - 1 : first;
      return next >= 0 ? order[next] : null;
    }
  }
  const at = positionOf(order, current);
  const next = at < 0 ? (back ? order.length - 1 : 0) : at + (back ? -1 : 1);
  return next >= 0 && next < order.length ? order[next] : null;
}

interface Toward { atom: Atom; bond: Id; off: number }

function towards(frag: Fragment, from: Atom, dir: number, skip?: Id): Toward | null {
  let best: Toward | null = null;
  for (const b of Object.values(frag.bonds)) {
    if (b.id === skip || (b.a !== from.id && b.b !== from.id)) continue;
    const other = frag.atoms[b.a === from.id ? b.b : b.a];
    if (!other) continue;
    const off = angDiff(angleOf(from, other), dir);
    if (off <= MAX_OFF && (!best || off < best.off)) best = { atom: other, bond: b.id, off };
  }
  return best;
}

export function moveAtom(frag: Fragment, h: FocusHit, dir: number): AtomHit | null {
  if (h.kind === 'bond') {
    const b = frag.bonds[h.bond], a1 = b && frag.atoms[b.a], a2 = b && frag.atoms[b.b];
    if (!a1 || !a2) return null;
    return atomHit(frag.id, angDiff(angleOf(a1, a2), dir) <= angDiff(angleOf(a2, a1), dir) ? a2.id : a1.id);
  }
  const from = frag.atoms[h.atom];
  const best = from ? towards(frag, from, dir) : null;
  return best ? atomHit(frag.id, best.atom.id) : null;
}

export function moveBond(frag: Fragment, h: FocusHit, dir: number): BondHit | null {
  if (h.kind === 'atom') {
    const from = frag.atoms[h.atom];
    const best = from ? towards(frag, from, dir) : null;
    return best ? bondHit(frag.id, best.bond) : null;
  }
  const b = frag.bonds[h.bond], a1 = b && frag.atoms[b.a], a2 = b && frag.atoms[b.b];
  if (!a1 || !a2) return null;
  const end = angDiff(angleOf(a1, a2), dir) <= angDiff(angleOf(a2, a1), dir) ? a2 : a1;
  const best = towards(frag, end, dir, b.id);
  return best ? bondHit(frag.id, best.bond) : null;
}

export function focusExists(doc: FormChemDocument, h: Hit | null): h is FocusHit {
  if (!h || (h.kind !== 'atom' && h.kind !== 'bond')) return false;
  const f = doc.objects[h.frag];
  if (f?.kind !== 'fragment') return false;
  return h.kind === 'atom' ? !!f.atoms[h.atom] : !!f.bonds[h.bond];
}
