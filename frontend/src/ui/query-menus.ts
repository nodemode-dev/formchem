import { atomQueryOps, bondQueryOps, bondTopologyOps, clearStereoGroupOps, groupOf, nextGroupNumber, stereoGroupOps, type GroupKind } from '../app/chem-edits';
import type { CommandDef } from '../commands/registry';
import type { AtomQuery, BondQuery, BondTopology, Fragment, Id, QueryGeneric } from '../engine/model';
import type { Op } from '../engine/ops';
import { t } from '../i18n';
import type { SubMenu } from './menu';

export type TempCommand = Omit<CommandDef, 'id' | 'group'> & { id: string };
export type Commit = (label: string, ops: Op[]) => void;

export interface BondTarget { frag: Fragment; bonds: Id[] }
export interface AtomTarget { frag: Fragment; atoms: Id[] }

export const BOND_QUERY_LABELS: ReadonlyArray<[BondQuery, string]> = [
  ['any', 'Any Bond'],
  ['single_or_double', 'Single or Double'],
  ['single_or_aromatic', 'Single or Aromatic'],
  ['double_or_aromatic', 'Double or Aromatic'],
];

export const TOPOLOGY_LABELS: ReadonlyArray<[BondTopology | null, string]> = [
  [null, 'Ring or Chain'],
  ['ring', 'In a Ring'],
  ['chain', 'In a Chain'],
];

export const GENERIC_LABELS: ReadonlyArray<[QueryGeneric, string]> = [
  ['A', 'Any Atom (A)'],
  ['Q', 'Any Heteroatom (Q)'],
  ['X', 'Any Halogen (X)'],
  ['M', 'Any Metal (M)'],
];

const every = <T>(ids: readonly Id[], get: (id: Id) => T | undefined, test: (v: T) => boolean): boolean => ids.length > 0 && ids.every((id) => { const v = get(id); return v !== undefined && test(v); });

export function queryBondSubmenu(prefix: string, look: () => BondTarget | null, commit: Commit, temp: TempCommand[]): SubMenu {
  const items: string[] = [];
  const allBonds = (test: (b: Fragment['bonds'][string]) => boolean): boolean => {
    const l = look();
    return !!l && every(l.bonds, (id) => l.frag.bonds[id], test);
  };
  for (const [q, name] of BOND_QUERY_LABELS) {
    const id = `${prefix}qbond-${q}`;
    temp.push({
      id, label: () => t(name), mutates: true,
      checked: () => allBonds((b) => b.query === q),
      run: () => { const l = look(); if (l) commit(t('Set Query Bond'), bondQueryOps(l.frag, l.bonds, allBonds((b) => b.query === q) ? null : q)); },
    });
    items.push(id);
  }
  items.push('-');
  for (const [topo, name] of TOPOLOGY_LABELS) {
    const id = `${prefix}qtopo-${topo ?? 'either'}`;
    temp.push({
      id, label: () => t(name), mutates: true,
      checked: () => allBonds((b) => (b.topology ?? null) === topo),
      run: () => { const l = look(); if (l) commit(t('Set Bond Topology'), bondTopologyOps(l.frag, l.bonds, topo)); },
    });
    items.push(id);
  }
  items.push('-');
  const clear = `${prefix}qbond-clear`;
  temp.push({
    id: clear, label: () => t('Clear Bond Query'), mutates: true,
    enabled: () => { const l = look(); return !!l && l.bonds.some((b) => l.frag.bonds[b]?.query || l.frag.bonds[b]?.topology); },
    run: () => { const l = look(); if (l) commit(t('Clear Bond Query'), [...bondQueryOps(l.frag, l.bonds, null), ...bondTopologyOps(l.frag, l.bonds, null)]); },
  });
  items.push(clear);
  return { label: 'Query Bond', items };
}

export function atomQuerySubmenu(prefix: string, look: () => AtomTarget | null, commit: Commit, temp: TempCommand[], openList: () => void): SubMenu {
  const items: string[] = [];
  const allAtoms = (test: (q: AtomQuery) => boolean): boolean => {
    const l = look();
    return !!l && every(l.atoms, (id) => l.frag.atoms[id]?.query ?? {}, test);
  };
  const list = `${prefix}qatom-list`;
  temp.push({ id: list, label: () => t('Atom List...'), icon: 'atomList', mutates: true, run: openList });
  items.push(list, '-');
  for (const [g, name] of GENERIC_LABELS) {
    const id = `${prefix}qatom-generic-${g}`;
    temp.push({
      id, label: () => t(name), mutates: true,
      checked: () => allAtoms((q) => q.generic === g),
      run: () => { const l = look(); if (l) commit(t('Set Atom Query'), atomQueryOps(l.frag, l.atoms, allAtoms((q) => q.generic === g) ? { generic: undefined } : { generic: g, list: undefined, not: undefined })); },
    });
    items.push(id);
  }
  items.push('-');
  const flags: Array<[string, string, (q: AtomQuery) => boolean, (on: boolean) => Partial<AtomQuery>]> = [
    ['aromatic', 'Aromatic', (q) => q.aromatic === true, (on) => ({ aromatic: on ? true : undefined })],
    ['aliphatic', 'Aliphatic', (q) => q.aromatic === false, (on) => ({ aromatic: on ? false : undefined })],
    ['unsat', 'Unsaturated', (q) => !!q.unsat, (on) => ({ unsat: on || undefined })],
    ['subst', 'Substitution as Drawn', (q) => q.subst === -2, (on) => ({ subst: on ? -2 : undefined })],
    ['ring', 'Ring Bonds as Drawn', (q) => q.ring_bonds === -2, (on) => ({ ring_bonds: on ? -2 : undefined })],
  ];
  for (const [key, name, test, patch] of flags) {
    const id = `${prefix}qatom-${key}`;
    temp.push({
      id, label: () => t(name), mutates: true,
      checked: () => allAtoms(test),
      run: () => { const l = look(); if (l) commit(t('Set Atom Query'), atomQueryOps(l.frag, l.atoms, patch(!allAtoms(test)))); },
    });
    items.push(id);
  }
  items.push('-');
  const clear = `${prefix}qatom-clear`;
  temp.push({
    id: clear, label: () => t('Clear Atom Query'), mutates: true,
    enabled: () => { const l = look(); return !!l && l.atoms.some((a) => !!l.frag.atoms[a]?.query); },
    run: () => { const l = look(); if (l) commit(t('Clear Atom Query'), atomQueryOps(l.frag, l.atoms, null)); },
  });
  items.push(clear);
  return { label: 'Atom Query', items };
}

export function stereoGroupSubmenu(prefix: string, look: () => AtomTarget | null, commit: Commit, temp: TempCommand[], openPopover?: () => void): SubMenu {
  const items: string[] = [];
  const current = (): string | null => {
    const l = look();
    if (!l || !l.atoms.length) return null;
    const keys = new Set(l.atoms.map((a) => { const g = groupOf(l.frag, a); return g ? `${g.kind}${g.kind === 'abs' ? '' : g.n ?? 1}` : ''; }));
    return keys.size === 1 ? [...keys][0] : null;
  };
  const add = (id: string, label: () => string, kind: GroupKind, n: (f: Fragment) => number | undefined, key: (f: Fragment) => string): void => {
    temp.push({
      id, label, mutates: true,
      checked: () => { const l = look(); return !!l && current() === key(l.frag); },
      run: () => { const l = look(); if (l) commit(t('Set Stereo Group'), stereoGroupOps(l.frag, l.atoms, kind, n(l.frag))); },
    });
    items.push(id);
  };
  add(`${prefix}sg-abs`, () => t('Absolute (abs)'), 'abs', () => undefined, () => 'abs');
  const existing = (): Array<{ kind: GroupKind; n: number }> => {
    const l = look();
    return (l?.frag.stereo_groups ?? []).filter((g) => g.kind !== 'abs').map((g) => ({ kind: g.kind, n: g.n ?? 1 }));
  };
  for (const g of existing()) add(`${prefix}sg-${g.kind}${g.n}`, () => `${g.kind === 'and' ? t('AND group') : t('OR group')} ${g.n} (${g.kind}${g.n})`, g.kind, () => g.n, () => `${g.kind}${g.n}`);
  add(`${prefix}sg-and-new`, () => t('New AND Group'), 'and', (f) => nextGroupNumber(f, 'and'), () => '');
  add(`${prefix}sg-or-new`, () => t('New OR Group'), 'or', (f) => nextGroupNumber(f, 'or'), () => '');
  items.push('-');
  const clear = `${prefix}sg-clear`;
  temp.push({
    id: clear, label: () => t('Clear Stereo Group'), mutates: true,
    enabled: () => { const l = look(); return !!l && l.atoms.some((a) => l.frag.stereo_groups?.some((g) => g.atoms?.includes(a))); },
    run: () => { const l = look(); if (l) commit(t('Clear Stereo Group'), clearStereoGroupOps(l.frag, l.atoms)); },
  });
  items.push(clear);
  if (openPopover) {
    const more = `${prefix}sg-more`;
    temp.push({ id: more, label: () => t('Stereo Group...'), icon: 'stereoGroup', run: openPopover });
    items.push('-', more);
  }
  return { label: 'Enhanced Stereo', items };
}
