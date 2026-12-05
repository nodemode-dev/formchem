import { bondBetween, bondsOf, neighbours, type Atom, type Bond, type BondOrder, type Id, type Point, type Style } from '../../engine/model';
import {
  angleFrom,
  bestDirection,
  dist,
  mid,
  norm,
  perp,
  polar,
  ringAtPoint,
  ringFromVertex,
  ringOnEdge,
  ringRadius,
  sub,
  dot,
  type Surroundings,
} from '../geom';
import type { AtomRef, Draft } from './draft';

export const MERGE_FRACTION = 0.25;
export const MAX_NEIGHBOURS = 6;

export type BondKindId = 'single' | 'double' | 'triple' | 'quadruple' | 'wedge' | 'hash' | 'hollow' | 'hashed' | 'wavy' | 'bold' | 'dashed' | 'dative' | 'aromatic' | 'crossed';

export const BOND_KINDS: Readonly<Record<BondKindId, Partial<Bond>>> = {
  single: { order: 1 },
  double: { order: 2 },
  triple: { order: 3 },
  quadruple: { order: 4 },
  wedge: { order: 1, stereo: 'wedge' },
  hash: { order: 1, stereo: 'hash' },
  hollow: { order: 1, stereo: 'hollow' },
  hashed: { order: 1, hashed: true },
  wavy: { order: 1, stereo: 'wavy' },
  bold: { order: 1, bold: true },
  dashed: { order: 1, dashed: true },
  dative: { order: 'dative' },
  aromatic: { order: 1.5 },
  crossed: { order: 2, stereo: 'either' },
};

export const PLAIN_BOND: Readonly<Record<string, undefined>> = { stereo: undefined, bold: undefined, dashed: undefined, hashed: undefined, double: undefined };

export function bondKindPatch(kind: BondKindId): Record<string, unknown> {
  return { ...PLAIN_BOND, ...BOND_KINDS[kind] };
}

export function kindOf(b: Bond): BondKindId | null {
  if (b.stereo === 'wedge') return 'wedge';
  if (b.stereo === 'hash') return 'hash';
  if (b.stereo === 'hollow') return 'hollow';
  if (b.stereo === 'wavy') return 'wavy';
  if (b.stereo === 'either' && b.order === 2) return 'crossed';
  if (b.bold) return 'bold';
  if (b.dashed) return 'dashed';
  if (b.hashed) return 'hashed';
  const o = b.order ?? 1;
  if (o === 'dative') return 'dative';
  if (o === 1.5) return 'aromatic';
  if (o === 1) return 'single';
  if (o === 2) return 'double';
  if (o === 3) return 'triple';
  if (o === 4) return 'quadruple';
  return null;
}

const orderOf = (b: Bond): BondOrder => b.order ?? 1;

export function surroundings(d: Draft, at: AtomRef, style: Style, newOrder?: BondOrder): Surroundings {
  const f = d.frag(at.frag);
  const nb = neighbours(f, at.atom);
  const pts = nb.map((id) => d.pos(at.frag, id));
  const s: Surroundings = { neighbours: pts, chainAngle: style.chain_angle };
  if (nb.length === 1) {
    const bond = bondBetween(f, at.atom, nb[0]);
    const o = bond ? orderOf(bond) : 1;
    s.linear = o === 3 || (o === 2 && newOrder === 2);
    s.before = neighbours(f, nb[0]).filter((id) => id !== at.atom).map((id) => d.pos(at.frag, id));
  }
  return s;
}

export function nextDirection(d: Draft, at: AtomRef, style: Style, newOrder?: BondOrder): number {
  return bestDirection(d.pos(at.frag, at.atom), surroundings(d, at, style, newOrder));
}

export function neighbourAngles(d: Draft, at: AtomRef): number[] {
  const p = d.pos(at.frag, at.atom);
  return neighbours(d.frag(at.frag), at.atom).map((id) => angleFrom(p, d.pos(at.frag, id)));
}

export const MAX_VALENCE: Readonly<Record<string, number>> = { C: 4, Si: 4, N: 3, O: 2, B: 3, F: 1, H: 1 };
export const CROWDED_DEG = 60;

function bondWeight(b: Bond): number {
  const o = b.order ?? 1;
  return typeof o === 'number' ? o : o === 'dative' ? 1 : 0;
}

export function valenceRoom(d: Draft, at: AtomRef): number | null {
  const a = d.atom(at.frag, at.atom);
  if (a.label || a.generic || a.query || a.element === '*') return null;
  const base = MAX_VALENCE[a.element];
  if (base === undefined) return null;
  const q = a.charge ?? 0;
  const max = a.element === 'C' || a.element === 'Si' || a.element === 'B' ? base - Math.abs(q) : base + q;
  const used = bondsOf(d.frag(at.frag), at.atom).reduce((s, b) => s + bondWeight(b), 0) + (a.hydrogens ?? 0);
  return max - used;
}

export function isFull(d: Draft, at: AtomRef, newOrder: BondOrder = 1): boolean {
  if (bondsOf(d.frag(at.frag), at.atom).length >= MAX_NEIGHBOURS) return true;
  const room = valenceRoom(d, at);
  const need = typeof newOrder === 'number' ? Math.floor(newOrder) : 1;
  return room !== null && room < need;
}

export function largestGap(d: Draft, at: AtomRef): number {
  const angles = neighbourAngles(d, at).map((x) => ((x % 360) + 360) % 360).sort((x, y) => x - y);
  if (angles.length < 2) return 360;
  let gap = 0;
  for (let i = 0; i < angles.length; i++) {
    const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + 360;
    gap = Math.max(gap, next - angles[i]);
  }
  return gap;
}

export const isCrowded = (d: Draft, at: AtomRef): boolean => neighbours(d.frag(at.frag), at.atom).length >= 3 && largestGap(d, at) < CROWDED_DEG;

export function bondTo(d: Draft, from: AtomRef, end: Point, style: Style, props: Partial<Bond>, opts: { target?: AtomRef | null; merge?: boolean } = {}): { frag: Id; atom: Id; bond: Id } {
  let target = opts.target ?? null;
  if (!target && opts.merge !== false) {
    const skip = new Set<Id>([from.atom, ...neighbours(d.frag(from.frag), from.atom)]);
    target = d.nearestAtom(end, style.bond_length * MERGE_FRACTION, { frag: from.frag, skip });
  }
  if (target && target.atom !== from.atom) {
    const res = d.connect(from, target, props);
    return { frag: res.frag, atom: target.atom, bond: res.bond };
  }
  const aid = d.addAtom(from.frag, end);
  const bid = d.addBond(from.frag, from.atom, aid, props);
  return { frag: from.frag, atom: aid, bond: bid };
}

export function growBond(d: Draft, from: AtomRef, style: Style, props: Partial<Bond>, angle?: number, merge = true): { frag: Id; atom: Id; bond: Id } {
  const dir = angle ?? nextDirection(d, from, style, props.order);
  return bondTo(d, from, polar(d.pos(from.frag, from.atom), dir, style.bond_length), style, props, { merge });
}

export function freeBond(d: Draft, start: Point, angle: number, style: Style, props: Partial<Bond>): { frag: Id; a: Id; b: Id; bond: Id } {
  const fid = d.newFragment();
  const a = d.addAtom(fid, start);
  const b = d.addAtom(fid, polar(start, angle, style.bond_length));
  const bond = d.addBond(fid, a, b, props);
  return { frag: fid, a, b, bond };
}

export function addChain(d: Draft, from: AtomRef, count: number, style: Style): AtomRef[] {
  const out: AtomRef[] = [];
  let cur = from;
  for (let k = 0; k < count; k++) {
    const r = growBond(d, cur, style, { order: 1 }, undefined, false);
    cur = { frag: r.frag, atom: r.atom };
    out.push(cur);
  }
  return out;
}

export function chainAlong(d: Draft, from: AtomRef, points: Point[], style: Style): AtomRef[] {
  const out: AtomRef[] = [];
  let cur = from;
  for (const p of points) {
    const r = bondTo(d, cur, p, style, { order: 1 });
    cur = { frag: r.frag, atom: r.atom };
    out.push(cur);
  }
  return out;
}

export type RingFill = 'none' | 'kekule' | 'aromatic';

export interface RingSpec { size: number; fill: RingFill }

export const RING_SPECS: Readonly<Record<string, RingSpec>> = {
  ring3: { size: 3, fill: 'none' },
  ring4: { size: 4, fill: 'none' },
  ring5: { size: 5, fill: 'none' },
  ring6: { size: 6, fill: 'none' },
  ring7: { size: 7, fill: 'none' },
  ring8: { size: 8, fill: 'none' },
  benzene: { size: 6, fill: 'kekule' },
};

function hasDouble(d: Draft, fid: Id, aid: Id): boolean {
  return bondsOf(d.frag(fid), aid).some((b) => orderOf(b) === 2);
}

export function closeRing(d: Draft, fid: Id, verts: Point[], fixed: (Id | null)[], fill: RingFill, style: Style): { frag: Id; atoms: Id[] } {
  let frag = fid;
  const ids: Id[] = [];
  const merge = style.bond_length * MERGE_FRACTION;
  for (let i = 0; i < verts.length; i++) {
    let id = fixed[i] ?? null;
    if (!id) {
      const near = d.nearestAtom(verts[i], merge, { skip: new Set(ids) });
      if (near) {
        frag = d.join({ frag, atom: ids[0] ?? near.atom }, near);
        id = near.atom;
      }
    }
    ids.push(id ?? d.addAtom(frag, verts[i]));
  }
  const n = ids.length;
  const edges: { a: Id; b: Id; fresh: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const a = ids[i];
    const b = ids[(i + 1) % n];
    edges.push({ a, b, fresh: !bondBetween(d.frag(frag), a, b) });
  }
  let start = edges.findIndex((e) => !e.fresh);
  start = start < 0 ? 0 : start + 1;
  for (let k = 0; k < n; k++) {
    const e = edges[(start + k) % n];
    if (!e.fresh) continue;
    let order: BondOrder = 1;
    if (fill === 'aromatic') order = 1.5;
    else if (fill === 'kekule' && !hasDouble(d, frag, e.a) && !hasDouble(d, frag, e.b)) order = 2;
    d.addBond(frag, e.a, e.b, { order });
  }
  return { frag, atoms: ids };
}

export function ringAt(d: Draft, centre: Point, spec: RingSpec, style: Style, turn = 0): { frag: Id; atoms: Id[] } {
  const fid = d.newFragment();
  return closeRing(d, fid, ringAtPoint(spec.size, centre, style.bond_length, turn), [], spec.fill, style);
}

export function spiroRing(d: Draft, at: AtomRef, spec: RingSpec, style: Style): { frag: Id; atoms: Id[] } {
  const p = d.pos(at.frag, at.atom);
  const lone = neighbours(d.frag(at.frag), at.atom).length === 0;
  const out = lone ? 90 : nextDirection(d, at, style);
  const verts = ringFromVertex(spec.size, p, out, style.bond_length);
  return closeRing(d, at.frag, verts, [at.atom], spec.fill, style);
}

export function substituentRing(d: Draft, at: AtomRef, spec: RingSpec, style: Style): { frag: Id; atoms: Id[] } {
  const dir = nextDirection(d, at, style);
  const p = polar(d.pos(at.frag, at.atom), dir, style.bond_length);
  const link = bondTo(d, at, p, style, { order: 1 });
  const anchor = { frag: link.frag, atom: link.atom };
  const verts = ringFromVertex(spec.size, d.pos(anchor.frag, anchor.atom), dir, style.bond_length);
  return closeRing(d, anchor.frag, verts, [anchor.atom], spec.fill, style);
}

export function fuseSide(d: Draft, fid: Id, bid: Id, style: Style): 1 | -1 {
  const b = d.frag(fid).bonds[bid];
  const pa = d.pos(fid, b.a);
  const pb = d.pos(fid, b.b);
  const m = mid(pa, pb);
  const normal = norm(perp(sub(pb, pa)));
  const reach = style.bond_length * 2.5;
  let plus = 0;
  let minus = 0;
  for (const a of Object.values(d.frag(fid).atoms)) {
    if (a.id === b.a || a.id === b.b) continue;
    const q: Point = [a.x, a.y];
    if (dist(q, m) > reach) continue;
    const s = dot(sub(q, m), normal);
    if (s > 1e-6) plus += 1;
    else if (s < -1e-6) minus += 1;
  }
  if (plus !== minus) return plus < minus ? 1 : -1;
  return normal[1] <= 0 ? 1 : -1;
}

export function fuseRing(d: Draft, fid: Id, bid: Id, spec: RingSpec, style: Style, side?: 1 | -1): { frag: Id; atoms: Id[] } {
  const b = d.frag(fid).bonds[bid];
  const s = side ?? fuseSide(d, fid, bid, style);
  const verts = ringOnEdge(spec.size, d.pos(fid, b.a), d.pos(fid, b.b), s);
  return closeRing(d, fid, verts, [b.a, b.b], spec.fill, style);
}

export const ringSpan = (spec: RingSpec, style: Style): number => ringRadius(spec.size, style.bond_length);

const CLEAR_ELEMENT: Partial<Record<keyof Atom, undefined>> = {
  label: undefined,
  hydrogens: undefined,
  generic: undefined,
  query: undefined,
  isotope: undefined,
  rgroup: undefined,
  expansion: undefined,
};

export function elementPatch(element: string, extra: Partial<Atom> = {}): Record<string, unknown> {
  return { ...CLEAR_ELEMENT, element, ...extra };
}

export function setElement(d: Draft, at: AtomRef, element: string, extra: Partial<Atom> = {}): void {
  d.setAtom(at.frag, at.atom, elementPatch(element, extra));
}
