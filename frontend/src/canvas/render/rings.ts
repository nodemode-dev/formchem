import type { Bond, Fragment, Id } from '../../engine/model';

export interface Ring {
  key: string;
  atoms: Id[];
  bonds: Id[];
}

export interface Topology {
  bondsRef: Fragment['bonds'];
  adj: Map<Id, { atom: Id; bond: Bond }[]>;
  rings: Ring[];
  bondRings: Map<Id, number[]>;
  atomRings: Map<Id, number[]>;
}

const MAX_RING = 24;

function shortestPath(adj: Topology['adj'], from: Id, to: Id, skip: Id): Id[] | null {
  const prev = new Map<Id, Id>([[from, from]]);
  let frontier = [from];
  let depth = 0;
  while (frontier.length && depth < MAX_RING) {
    const next: Id[] = [];
    for (const u of frontier) {
      for (const { atom: w, bond } of adj.get(u) ?? []) {
        if (bond.id === skip || prev.has(w)) continue;
        prev.set(w, u);
        if (w === to) {
          const path = [to];
          let c = to;
          while (c !== from) {
            c = prev.get(c)!;
            path.push(c);
          }
          return path.reverse();
        }
        next.push(w);
      }
    }
    frontier = next;
    depth++;
  }
  return null;
}

export function perceive(frag: Fragment): Topology {
  const adj: Topology['adj'] = new Map();
  for (const id of Object.keys(frag.atoms)) adj.set(id, []);
  for (const b of Object.values(frag.bonds)) {
    if (!adj.has(b.a) || !adj.has(b.b)) continue;
    adj.get(b.a)!.push({ atom: b.b, bond: b });
    adj.get(b.b)!.push({ atom: b.a, bond: b });
  }
  const rings: Ring[] = [];
  const seen = new Map<string, number>();
  const bondRings = new Map<Id, number[]>();
  const atomRings = new Map<Id, number[]>();
  const bondFor = (x: Id, y: Id): Id | undefined => adj.get(x)?.find((n) => n.atom === y)?.bond.id;

  for (const b of Object.values(frag.bonds)) {
    if ((adj.get(b.a)?.length ?? 0) < 2 || (adj.get(b.b)?.length ?? 0) < 2) continue;
    const path = shortestPath(adj, b.b, b.a, b.id);
    if (!path) continue;
    const key = path.slice().sort().join(' ');
    if (seen.has(key)) continue;
    const ringBonds: Id[] = [];
    for (let i = 0; i < path.length; i++) {
      const id = bondFor(path[i], path[(i + 1) % path.length]);
      if (id) ringBonds.push(id);
    }
    seen.set(key, rings.length);
    rings.push({ key, atoms: path, bonds: ringBonds });
  }

  rings.forEach((r, i) => {
    for (const id of r.bonds) bondRings.set(id, [...(bondRings.get(id) ?? []), i]);
    for (const id of r.atoms) atomRings.set(id, [...(atomRings.get(id) ?? []), i]);
  });
  return { bondsRef: frag.bonds, adj, rings, bondRings, atomRings };
}

export function ringCentre(frag: Fragment, ring: Ring): [number, number] {
  let x = 0, y = 0;
  for (const id of ring.atoms) {
    x += frag.atoms[id].x;
    y += frag.atoms[id].y;
  }
  return [x / ring.atoms.length, y / ring.atoms.length];
}
