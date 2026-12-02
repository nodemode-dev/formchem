import type { Atom, Bond, BondOrder } from '../../engine/model';

const VALENCES: Readonly<Record<string, readonly number[]>> = {
  H: [1], B: [3], C: [4], N: [3, 5], O: [2], F: [1],
  Si: [4], P: [3, 5], S: [2, 4, 6], Cl: [1, 3, 5, 7],
  Ge: [4], As: [3, 5], Se: [2, 4, 6], Br: [1, 3, 5, 7],
  Sn: [2, 4], Sb: [3, 5], Te: [2, 4, 6], I: [1, 3, 5, 7],
  At: [1], Al: [3], Ga: [3],
};

const GROUP_15_17 = new Set(['N', 'P', 'As', 'Sb', 'O', 'S', 'Se', 'Te', 'F', 'Cl', 'Br', 'I', 'At']);
const GROUP_13 = new Set(['B', 'Al', 'Ga']);

export const HETERO_ORGANIC = new Set(Object.keys(VALENCES).filter((e) => e !== 'C' && e !== 'H'));

export function orderValue(order: BondOrder | undefined): number {
  return typeof order === 'number' ? order : order === undefined ? 1 : 0;
}

export function bondSum(bonds: readonly Bond[]): number {
  let sum = 0;
  let aromatic = 0;
  for (const b of bonds) {
    if (b.order === 1.5) aromatic++;
    else sum += orderValue(b.order);
  }
  return sum + (aromatic ? aromatic + 1 : 0);
}

function shifted(element: string, v: number, charge: number): number {
  if (!charge) return v;
  if (GROUP_15_17.has(element)) return v + charge;
  if (GROUP_13.has(element)) return v - charge;
  return v - Math.abs(charge);
}

function radicalElectrons(atom: Atom): number {
  const r = atom.radical ?? 'none';
  return r === 'doublet' ? 1 : r === 'none' ? 0 : 2;
}

export function implicitHydrogens(atom: Atom, bonds: readonly Bond[]): number {
  if (atom.hydrogens !== undefined) return atom.hydrogens;
  const table = VALENCES[atom.element];
  if (!table) return 0;
  const used = bondSum(bonds) + radicalElectrons(atom);
  const charge = atom.charge ?? 0;
  for (const base of table) {
    const target = shifted(atom.element, base, charge);
    if (target >= used) return Math.max(0, target - used);
  }
  return 0;
}
