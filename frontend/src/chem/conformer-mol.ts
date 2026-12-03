import type { Conformer, Fragment, Id } from '../engine/model';

export interface BlockAtom { id: string; parent?: string }
export interface LocalBlock { text: string; atoms: BlockAtom[]; conformer: Id; energy: number | null; method: string }

const BOND_CODE: Record<string, number> = { '1': 1, '2': 2, '3': 3, '4': 4, '1.5': 4 };

const f = (n: number): string => n.toFixed(4).padStart(10);
const i3 = (n: number): string => String(n).padStart(3);

export function activeConformer(frag: Fragment): Conformer | null {
  const list = frag.conformers ?? [];
  if (!list.length) return null;
  return list.find((c) => c.id === frag.conformer) ?? list[0];
}

export function conformerMolblock(frag: Fragment, conf: Conformer = activeConformer(frag) as Conformer): LocalBlock | null {
  if (!conf) return null;
  const atoms: BlockAtom[] = [];
  const lines: string[] = [];
  const index = new Map<string, number>();
  const charges: string[] = [];
  for (const a of Object.values(frag.atoms)) {
    const p = conf.coords[a.id];
    if (!p) continue;
    atoms.push({ id: a.id });
    index.set(a.id, atoms.length);
    const sym = (a.element || 'C').slice(0, 3);
    lines.push(`${f(p[0])}${f(p[1])}${f(p[2])} ${sym.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`);
    if (a.charge) charges.push(`${i3(atoms.length)} ${String(a.charge).padStart(3)}`);
  }
  const bonds: string[] = [];
  for (const b of Object.values(frag.bonds)) {
    const ia = index.get(b.a), ib = index.get(b.b);
    if (!ia || !ib) continue;
    bonds.push(`${i3(ia)}${i3(ib)}${i3(BOND_CODE[String(b.order ?? 1)] ?? 1)}  0`);
  }
  for (const [parent, hs] of Object.entries(conf.h ?? {})) {
    const ip = index.get(parent);
    if (!ip) continue;
    hs.forEach((p, k) => {
      atoms.push({ id: `${parent}:h${k}`, parent });
      lines.push(`${f(p[0])}${f(p[1])}${f(p[2])} H   0  0  0  0  0  0  0  0  0  0  0  0`);
      bonds.push(`${i3(ip)}${i3(atoms.length)}  1  0`);
    });
  }
  if (atoms.length > 999 || bonds.length > 999) return null;
  const out = [frag.name ?? '', '  FormChem          3D', '', `${i3(atoms.length)}${i3(bonds.length)}  0  0  0  0  0  0  0  0999 V2000`, ...lines, ...bonds];
  for (let k = 0; k < charges.length; k += 8) {
    const chunk = charges.slice(k, k + 8);
    out.push(`M  CHG${i3(chunk.length)} ${chunk.join(' ')}`);
  }
  out.push('M  END');
  return { text: out.join('\n') + '\n', atoms, conformer: conf.id, energy: conf.energy ?? null, method: conf.method ?? '' };
}
