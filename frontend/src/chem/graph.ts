import type { Atom, Bond, BondOrder, Fragment, Id, Point } from '../engine/model';

export interface Edge { bond: Bond; other: Id }

export interface Graph {
  frag: Fragment;
  atoms: Id[];
  bonds: Id[];
  adj: Map<Id, Edge[]>;
}

const cache = new WeakMap<Fragment, Graph>();

export function graphOf(frag: Fragment): Graph {
  const hit = cache.get(frag);
  if (hit) return hit;
  const atoms = Object.keys(frag.atoms).sort();
  const bonds = Object.keys(frag.bonds).sort();
  const adj = new Map<Id, Edge[]>();
  for (const id of atoms) adj.set(id, []);
  for (const id of bonds) {
    const b = frag.bonds[id];
    const ea = adj.get(b.a);
    const eb = adj.get(b.b);
    if (!ea || !eb) continue;
    ea.push({ bond: b, other: b.b });
    eb.push({ bond: b, other: b.a });
  }
  const g: Graph = { frag, atoms, bonds, adj };
  cache.set(frag, g);
  return g;
}

export const edgesOf = (g: Graph, atom: Id): Edge[] => g.adj.get(atom) ?? [];
export const degree = (g: Graph, atom: Id): number => edgesOf(g, atom).length;

export const orderOf = (b: Bond): BondOrder => b.order ?? 1;

export function valenceContribution(order: BondOrder): number {
  return typeof order === 'number' && order !== 1.5 ? order : 0;
}

export const isAromatic = (b: Bond): boolean => orderOf(b) === 1.5;

export const pos = (a: Atom): Point => [a.x, a.y];

export function sub(p: Point, q: Point): Point { return [p[0] - q[0], p[1] - q[1]]; }
export function cross(u: Point, v: Point): number { return u[0] * v[1] - u[1] * v[0]; }
export function dot(u: Point, v: Point): number { return u[0] * v[0] + u[1] * v[1]; }
export function len(u: Point): number { return Math.hypot(u[0], u[1]); }

export function angleBetween(u: Point, v: Point): number {
  const l = len(u) * len(v);
  if (l === 0) return 0;
  return (Math.acos(Math.max(-1, Math.min(1, dot(u, v) / l))) * 180) / Math.PI;
}

export function centroid(points: Point[]): Point {
  let x = 0, y = 0;
  for (const p of points) { x += p[0]; y += p[1]; }
  const n = points.length || 1;
  return [x / n, y / n];
}

export type Side = 'left' | 'right';

export function sideOf(a: Point, b: Point, p: Point, eps = 1e-9): Side | null {
  const c = cross(sub(b, a), sub(p, a));
  if (Math.abs(c) <= eps) return null;
  return c > 0 ? 'right' : 'left';
}

export function sideNormal(a: Point, b: Point, side: Side): Point {
  const d = sub(b, a);
  const l = len(d) || 1;
  return side === 'right' ? [-d[1] / l, d[0] / l] : [d[1] / l, -d[0] / l];
}

export function typicalBondLength(frag: Fragment, fallback = 14.4): number {
  const ls: number[] = [];
  for (const b of Object.values(frag.bonds)) {
    const p = frag.atoms[b.a];
    const q = frag.atoms[b.b];
    if (p && q) ls.push(Math.hypot(p.x - q.x, p.y - q.y));
  }
  if (!ls.length) return fallback;
  ls.sort((x, y) => x - y);
  return ls[ls.length >> 1] || fallback;
}
