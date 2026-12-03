import type { AtomQuery, BondQuery, BondTopology, Fragment, Id, RGroupDef, StereoGroup } from '../engine/model';
import { atomPath, bondPath, objectPath, sameValue, type Op } from '../engine/ops';

export type GroupKind = StereoGroup['kind'];
export type ChiralFlag = NonNullable<Fragment['chiral']>;

const setOrDrop = (path: Op['path'], before: unknown, after: unknown): Op[] => {
  if (sameValue(before, after)) return [];
  return after === undefined ? [{ op: 'set', path }] : [{ op: 'set', path, value: after }];
};

function cleanQuery(q: AtomQuery): AtomQuery | undefined {
  const out: AtomQuery = {};
  for (const [k, v] of Object.entries(q) as [keyof AtomQuery, unknown][]) {
    if (v === undefined || v === null || (v === false && k !== 'aromatic')) continue;
    if (Array.isArray(v) && !v.length) continue;
    (out as Record<string, unknown>)[k] = v;
  }
  if (!out.list) delete out.not;
  return Object.keys(out).length ? out : undefined;
}

export function atomQueryOps(frag: Fragment, atoms: readonly Id[], patch: Partial<AtomQuery> | null): Op[] {
  const ops: Op[] = [];
  for (const aid of atoms) {
    const atom = frag.atoms[aid];
    if (!atom) continue;
    const next = patch === null ? undefined : cleanQuery({ ...(atom.query ?? {}), ...patch });
    ops.push(...setOrDrop(atomPath(frag.id, aid, 'query'), atom.query, next));
  }
  return ops;
}

export function atomListOps(frag: Fragment, atoms: readonly Id[], list: readonly string[], not: boolean): Op[] {
  const ops: Op[] = [];
  const clean = [...new Set(list)];
  for (const aid of atoms) {
    const atom = frag.atoms[aid];
    if (!atom) continue;
    ops.push(...atomQueryOps(frag, [aid], clean.length ? { list: clean, not: not || undefined, generic: undefined } : { list: undefined, not: undefined }));
    if (clean.length && !not && atom.element !== clean[0] && atom.element !== 'R#') ops.push({ op: 'set', path: atomPath(frag.id, aid, 'element'), value: clean[0] });
  }
  return ops;
}

export function bondQueryOps(frag: Fragment, bonds: readonly Id[], query: BondQuery | null): Op[] {
  const ops: Op[] = [];
  for (const bid of bonds) {
    const b = frag.bonds[bid];
    if (b) ops.push(...setOrDrop(bondPath(frag.id, bid, 'query'), b.query, query ?? undefined));
  }
  return ops;
}

export function bondTopologyOps(frag: Fragment, bonds: readonly Id[], topology: BondTopology | null): Op[] {
  const ops: Op[] = [];
  for (const bid of bonds) {
    const b = frag.bonds[bid];
    if (b) ops.push(...setOrDrop(bondPath(frag.id, bid, 'topology'), b.topology, topology ?? undefined));
  }
  return ops;
}

export function nextGroupNumber(frag: Fragment, kind: GroupKind): number {
  let max = 0;
  for (const g of frag.stereo_groups ?? []) if (g.kind === kind) max = Math.max(max, g.n ?? 1);
  return max + 1;
}

export function groupOf(frag: Fragment, atom: Id): StereoGroup | null {
  let abs: StereoGroup | null = null;
  for (const g of frag.stereo_groups ?? []) {
    if (g.atoms?.includes(atom)) return g;
    if (g.kind === 'abs' && !g.atoms?.length) abs = g;
  }
  return abs;
}

function withoutAtoms(groups: readonly StereoGroup[], atoms: ReadonlySet<Id>): StereoGroup[] {
  const out: StereoGroup[] = [];
  for (const g of groups) {
    if (!g.atoms) { out.push(g); continue; }
    const left = g.atoms.filter((a) => !atoms.has(a));
    if (left.length === g.atoms.length) out.push(g);
    else if (left.length || g.kind === 'abs') out.push(left.length ? { ...g, atoms: left } : { kind: 'abs' });
  }
  return dedupeAbs(out);
}

function dedupeAbs(groups: StereoGroup[]): StereoGroup[] {
  const abs = groups.filter((g) => g.kind === 'abs');
  if (abs.length < 2) return groups;
  const atoms = abs.flatMap((g) => g.atoms ?? []);
  const merged: StereoGroup = abs.some((g) => !g.atoms?.length) ? { kind: 'abs' } : { kind: 'abs', atoms };
  return [merged, ...groups.filter((g) => g.kind !== 'abs')];
}

export function stereoGroupOps(frag: Fragment, atoms: readonly Id[], kind: GroupKind, n?: number): Op[] {
  const chosen = new Set(atoms.filter((a) => !!frag.atoms[a]));
  if (!chosen.size) return [];
  let groups = withoutAtoms(frag.stereo_groups ?? [], chosen);
  if (kind === 'abs') {
    const abs = groups.find((g) => g.kind === 'abs');
    if (!abs) groups = [{ kind: 'abs', atoms: [...chosen] }, ...groups];
    else if (abs.atoms?.length) groups = groups.map((g) => (g === abs ? { kind: 'abs', atoms: [...(abs.atoms ?? []), ...chosen] } : g));
  } else {
    const num = n ?? nextGroupNumber({ ...frag, stereo_groups: groups }, kind);
    const at = groups.findIndex((g) => g.kind === kind && (g.n ?? 1) === num);
    if (at >= 0) groups = groups.map((g, i) => (i === at ? { ...g, atoms: [...(g.atoms ?? []), ...chosen] } : g));
    else groups = [...groups, { kind, n: num, atoms: [...chosen] }];
  }
  return setOrDrop(objectPath(frag.id, 'stereo_groups'), frag.stereo_groups, groups.length ? groups : undefined);
}

export function clearStereoGroupOps(frag: Fragment, atoms: readonly Id[]): Op[] {
  const groups = withoutAtoms(frag.stereo_groups ?? [], new Set(atoms));
  const keep = groups.filter((g) => g.kind !== 'abs' || g.atoms?.length || groups.some((o) => o.kind !== 'abs'));
  return setOrDrop(objectPath(frag.id, 'stereo_groups'), frag.stereo_groups, keep.length ? keep : undefined);
}

export function chiralFlagOps(frag: Fragment, flag: ChiralFlag | null): Op[] {
  return setOrDrop(objectPath(frag.id, 'chiral'), frag.chiral, flag ?? undefined);
}

export function rgroupOps(core: Fragment, n: number, def: RGroupDef | null): Op[] {
  const key = String(n);
  const next: Record<string, RGroupDef> = { ...(core.rgroups ?? {}) };
  if (def) next[key] = def;
  else delete next[key];
  return setOrDrop(objectPath(core.id, 'rgroups'), core.rgroups, Object.keys(next).length ? next : undefined);
}

export function rgroupAtomOps(frag: Fragment, atoms: readonly Id[], n: number): Op[] {
  const ops: Op[] = [];
  for (const aid of atoms) {
    const a = frag.atoms[aid];
    if (!a) continue;
    if (a.element !== 'R#') ops.push({ op: 'set', path: atomPath(frag.id, aid, 'element'), value: 'R#' });
    ops.push(...setOrDrop(atomPath(frag.id, aid, 'rgroup'), a.rgroup, n));
    if (a.label !== undefined) ops.push({ op: 'set', path: atomPath(frag.id, aid, 'label') });
    if (a.query !== undefined) ops.push({ op: 'set', path: atomPath(frag.id, aid, 'query') });
  }
  return ops;
}

export function usedRGroups(objects: Readonly<Record<Id, unknown>>): Set<number> {
  const out = new Set<number>();
  for (const o of Object.values(objects)) {
    const f = o as Fragment;
    if (f?.kind !== 'fragment') continue;
    for (const a of Object.values(f.atoms)) if (a.element === 'R#' && a.rgroup) out.add(a.rgroup);
    for (const k of Object.keys(f.rgroups ?? {})) out.add(Number(k));
  }
  return out;
}
