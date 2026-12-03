import type { Fragment, Id } from '../engine/model';
import { centroid, edgesOf, graphOf, pos, sideOf, type Graph } from './graph';

export interface RingInfo {
  rings: Id[][];
  ringBonds: Id[][];
  atomRings: Map<Id, number[]>;
  bondRings: Map<Id, number[]>;
}

interface Candidate { atoms: Id[]; bonds: Id[]; bits: Uint32Array; key: string }

const cache = new WeakMap<Fragment, RingInfo>();

function ringCore(g: Graph): Set<Id> {
  const deg = new Map<Id, number>();
  for (const id of g.atoms) deg.set(id, edgesOf(g, id).length);
  const core = new Set(g.atoms);
  const stack = g.atoms.filter((id) => (deg.get(id) ?? 0) <= 1);
  while (stack.length) {
    const id = stack.pop()!;
    if (!core.delete(id)) continue;
    for (const e of edgesOf(g, id)) {
      if (!core.has(e.other)) continue;
      const d = (deg.get(e.other) ?? 0) - 1;
      deg.set(e.other, d);
      if (d <= 1) stack.push(e.other);
    }
  }
  return core;
}

function components(g: Graph, core: Set<Id>): Id[][] {
  const seen = new Set<Id>();
  const out: Id[][] = [];
  for (const start of g.atoms) {
    if (!core.has(start) || seen.has(start)) continue;
    const comp: Id[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const id = stack.pop()!;
      comp.push(id);
      for (const e of edgesOf(g, id)) if (core.has(e.other) && !seen.has(e.other)) { seen.add(e.other); stack.push(e.other); }
    }
    out.push(comp);
  }
  return out;
}

function lowestBit(bits: Uint32Array): number {
  for (let w = 0; w < bits.length; w++) if (bits[w]) return w * 32 + (31 - Math.clz32(bits[w] & -bits[w]));
  return -1;
}

const hasBit = (bits: Uint32Array, i: number): boolean => (bits[i >> 5] & (1 << (i & 31))) !== 0;

function xorInto(dst: Uint32Array, src: Uint32Array): void {
  for (let w = 0; w < dst.length; w++) dst[w] ^= src[w];
}

function componentRings(g: Graph, comp: Id[]): Candidate[] {
  const inComp = new Set(comp);
  const edgeIndex = new Map<Id, number>();
  const edges: { bond: Id; a: Id; b: Id }[] = [];
  for (const id of comp) {
    for (const e of edgesOf(g, id)) {
      if (!inComp.has(e.other) || edgeIndex.has(e.bond.id)) continue;
      edgeIndex.set(e.bond.id, edges.length);
      edges.push({ bond: e.bond.id, a: id, b: e.other });
    }
  }
  const need = edges.length - comp.length + 1;
  if (need <= 0) return [];
  const words = Math.ceil(edges.length / 32);
  const found = new Map<string, Candidate>();

  for (const root of comp) {
    const parent = new Map<Id, { atom: Id; bond: Id } | null>([[root, null]]);
    const dist = new Map<Id, number>([[root, 0]]);
    const queue = [root];
    for (let qi = 0; qi < queue.length; qi++) {
      const id = queue[qi];
      for (const e of edgesOf(g, id)) {
        if (!inComp.has(e.other) || dist.has(e.other)) continue;
        dist.set(e.other, dist.get(id)! + 1);
        parent.set(e.other, { atom: id, bond: e.bond.id });
        queue.push(e.other);
      }
    }
    const path = (to: Id): { atoms: Id[]; bonds: Id[] } => {
      const atoms: Id[] = [];
      const bonds: Id[] = [];
      let cur: Id = to;
      for (;;) {
        atoms.push(cur);
        const p = parent.get(cur);
        if (!p) break;
        bonds.push(p.bond);
        cur = p.atom;
      }
      return { atoms: atoms.reverse(), bonds: bonds.reverse() };
    };
    for (const edge of edges) {
      const px = path(edge.a);
      const py = path(edge.b);
      if (px.bonds.includes(edge.bond) || py.bonds.includes(edge.bond)) continue;
      const shared = new Set(px.atoms);
      let disjoint = true;
      for (const id of py.atoms) if (id !== root && shared.has(id)) { disjoint = false; break; }
      if (!disjoint) continue;
      const atoms = [...px.atoms, ...py.atoms.slice(1).reverse()];
      const bonds = [...px.bonds, edge.bond, ...py.bonds.slice().reverse()];
      const bits = new Uint32Array(words);
      for (const b of bonds) { const i = edgeIndex.get(b)!; bits[i >> 5] |= 1 << (i & 31); }
      const key = Array.from(bits).join(',');
      if (!found.has(key)) found.set(key, { atoms, bonds, bits, key });
    }
  }

  const sorted = [...found.values()].sort((p, q) => p.bonds.length - q.bonds.length || (p.key < q.key ? -1 : p.key > q.key ? 1 : 0));
  const basis: { pivot: number; bits: Uint32Array }[] = [];
  const chosen: Candidate[] = [];
  for (const c of sorted) {
    const v = c.bits.slice();
    for (const b of basis) if (hasBit(v, b.pivot)) xorInto(v, b.bits);
    const pivot = lowestBit(v);
    if (pivot < 0) continue;
    for (const b of basis) if (hasBit(b.bits, pivot)) xorInto(b.bits, v);
    basis.push({ pivot, bits: v });
    chosen.push(c);
    if (chosen.length === need) break;
  }
  return chosen;
}

export function ringsOf(frag: Fragment): RingInfo {
  const hit = cache.get(frag);
  if (hit) return hit;
  const g = graphOf(frag);
  const core = ringCore(g);
  const rings: Id[][] = [];
  const ringBonds: Id[][] = [];
  for (const comp of components(g, core)) {
    for (const c of componentRings(g, comp)) {
      rings.push(c.atoms);
      ringBonds.push(c.bonds);
    }
  }
  const atomRings = new Map<Id, number[]>();
  const bondRings = new Map<Id, number[]>();
  rings.forEach((r, i) => { for (const a of r) atomRings.set(a, [...(atomRings.get(a) ?? []), i]); });
  ringBonds.forEach((r, i) => { for (const b of r) bondRings.set(b, [...(bondRings.get(b) ?? []), i]); });
  const info: RingInfo = { rings, ringBonds, atomRings, bondRings };
  cache.set(frag, info);
  return info;
}

export type DoubleSide = 'left' | 'right' | 'centre';

export interface PlacementOptions { labelled?: (atom: Id) => boolean }

const isDoubleLike = (order: unknown): boolean => order === 2 || order === 1.5;

function ringFor(frag: Fragment, bond: Id): number | null {
  const info = ringsOf(frag);
  const list = info.bondRings.get(bond);
  if (!list || !list.length) return null;
  const b = frag.bonds[bond];
  const pa = frag.atoms[b.a];
  const pb = frag.atoms[b.b];
  const mid: [number, number] = [(pa.x + pb.x) / 2, (pa.y + pb.y) / 2];
  let best = list[0];
  let bestKey: [number, number, number] | null = null;
  for (const i of list) {
    const doubles = info.ringBonds[i].filter((id) => isDoubleLike(frag.bonds[id]?.order)).length;
    const c = centroid(info.rings[i].map((id) => pos(frag.atoms[id])));
    const key: [number, number, number] = [-doubles, info.rings[i].length, Math.hypot(c[0] - mid[0], c[1] - mid[1])];
    if (!bestKey || key[0] < bestKey[0] || (key[0] === bestKey[0] && (key[1] < bestKey[1] || (key[1] === bestKey[1] && key[2] < bestKey[2])))) {
      best = i;
      bestKey = key;
    }
  }
  return best;
}

const defaultLabelled = (frag: Fragment) => (id: Id): boolean => {
  const a = frag.atoms[id];
  return !!a && (a.element !== 'C' || !!a.label || a.show_carbon === 'always');
};

export function doubleBondSide(frag: Fragment, bond: Id, opts: PlacementOptions = {}): DoubleSide {
  const b = frag.bonds[bond];
  if (!b) return 'centre';
  if (b.double && b.double !== 'auto') return b.double;
  if (!isDoubleLike(b.order ?? 1)) return 'centre';
  const pa = frag.atoms[b.a];
  const pb = frag.atoms[b.b];
  if (!pa || !pb) return 'centre';
  const ring = ringFor(frag, bond);
  if (ring !== null) {
    const info = ringsOf(frag);
    return sideOf(pos(pa), pos(pb), centroid(info.rings[ring].map((id) => pos(frag.atoms[id])))) ?? 'centre';
  }
  const g = graphOf(frag);
  const others = (atom: Id, skip: Id): Id[] => edgesOf(g, atom).filter((e) => e.other !== skip).map((e) => e.other).sort();
  const na = others(b.a, b.b);
  const nb = others(b.b, b.a);
  if (!na.length || !nb.length) return 'centre';
  const labelled = opts.labelled ?? defaultLabelled(frag);
  if (labelled(b.a) && labelled(b.b)) return 'centre';
  let left = 0, right = 0;
  for (const id of [...na, ...nb]) {
    const s = sideOf(pos(pa), pos(pb), pos(frag.atoms[id]));
    if (s === 'left') left++;
    else if (s === 'right') right++;
  }
  if (left !== right) return left > right ? 'left' : 'right';
  for (const id of [...na, ...nb]) {
    const s = sideOf(pos(pa), pos(pb), pos(frag.atoms[id]));
    if (s) return s;
  }
  return 'centre';
}

export function doubleBondSides(frag: Fragment, opts: PlacementOptions = {}): Map<Id, DoubleSide> {
  const out = new Map<Id, DoubleSide>();
  for (const [id, b] of Object.entries(frag.bonds)) if (isDoubleLike(b.order ?? 1)) out.set(id, doubleBondSide(frag, id, opts));
  return out;
}

export const isRingAtom =(frag: Fragment, atom: Id): boolean => ringsOf(frag).atomRings.has(atom);
export const isRingBond = (frag: Fragment, bond: Id): boolean => ringsOf(frag).bondRings.has(bond);
export const ringsOfAtom = (frag: Fragment, atom: Id): Id[][] => (ringsOf(frag).atomRings.get(atom) ?? []).map((i) => ringsOf(frag).rings[i]);
