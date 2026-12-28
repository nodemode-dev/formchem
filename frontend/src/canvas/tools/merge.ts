import type { Fragment, Id, ReactionStep, StereoGroup } from '../../engine/model';

type Rec = Record<string, unknown>;
export type Renamed = ReadonlyMap<Id, Id>;

const ROLES = ['reactants', 'products', 'agents', 'conditions'] as const;
const REFERENCE = new Set(['target', 'fragment', 'object', 'atom']);
const REFERENCES = new Set(['between', 'atoms', 'members']);
const DIRECTED: ReadonlySet<string | undefined> = new Set(['wedge', 'hash', 'hollow']);

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

function renameId(id: string, to: Renamed): string {
  const at = id.indexOf(':');
  const next = to.get(at < 0 ? id : id.slice(0, at));
  return next === undefined ? id : at < 0 ? next : next + id.slice(at);
}

function renameList(list: unknown[], to: Renamed, unique: boolean): unknown[] {
  const next = list.map((x) => (typeof x === 'string' ? renameId(x, to) : x));
  if (next.every((x, i) => x === list[i])) return list;
  return unique ? [...new Set(next)] : next;
}

export function repoint<T>(value: T, to: Renamed): T {
  if (Array.isArray(value)) {
    const next = value.map((x) => repoint(x, to));
    return next.every((x, i) => x === value[i]) ? value : next as T;
  }
  if (!isRec(value)) return value;
  let out: Rec = value;
  for (const [key, x] of Object.entries(value)) {
    let next: unknown;
    if (typeof x === 'string') next = REFERENCE.has(key) ? renameId(x, to) : x;
    else if (Array.isArray(x) && REFERENCES.has(key)) next = renameList(x, to, key !== 'between');
    else if (key === 'attach' && isRec(x)) next = renameKeys(renameValues(x, to), to);
    else next = repoint(x, to);
    if (next !== x) out = { ...out, [key]: next };
  }
  return out as T;
}

function renameValues(rec: Rec, to: Renamed): Rec {
  const next = Object.entries(rec).map(([k, v]): [string, unknown] => [k, Array.isArray(v) ? renameList(v, to, true) : v]);
  return next.every(([k, v]) => v === rec[k]) ? rec : Object.fromEntries(next);
}

function renameKeys<T>(rec: Record<Id, T>, to: Renamed): Record<Id, T> {
  if (!Object.keys(rec).some((k) => to.has(k))) return rec;
  const out: Record<Id, T> = {};
  for (const [k, v] of Object.entries(rec)) if (!to.has(k)) out[k] = v;
  for (const [k, v] of Object.entries(rec)) {
    const next = to.get(k);
    if (next !== undefined && !(next in out)) out[next] = v;
  }
  return out;
}

export function repointStep(step: ReactionStep, from: Id, into: Id): ReactionStep {
  const named = ROLES.some((r) => step[r]?.includes(from)) || !!step.coefficients?.[from] || !!step.stoich?.components?.[from]
    || step.stoich?.limiting === from || step.stoich?.product === from;
  if (!named) return step;
  const placed = ROLES.some((r) => step[r]?.includes(into));
  const to = new Map([[from, into]]);
  const next: ReactionStep = { ...step };
  for (const r of ROLES) {
    const list = step[r];
    if (list?.includes(from)) next[r] = placed ? list.filter((id) => id !== from) : list.map((id) => (id === from ? into : id));
  }
  if (step.coefficients) next.coefficients = renameKeys(step.coefficients, to);
  if (step.stoich) {
    next.stoich = { ...step.stoich, components: renameKeys(step.stoich.components ?? {}, to) };
    if (step.stoich.limiting === from) next.stoich.limiting = into;
    if (step.stoich.product === from) next.stoich.product = into;
  }
  return next;
}

export function repointRGroups(frag: Fragment, from: Id, into: Id): Fragment['rgroups'] {
  if (!frag.rgroups) return undefined;
  if (frag.id !== into) return repoint(frag.rgroups, new Map([[from, into]]));
  if (!Object.values(frag.rgroups).some((def) => def.members.includes(from))) return frag.rgroups;
  return Object.fromEntries(Object.entries(frag.rgroups).map(([n, def]) => {
    const attach = def.attach && Object.fromEntries(Object.entries(def.attach).filter(([m]) => m !== from));
    return [n, { ...def, members: def.members.filter((m) => m !== from), ...(attach ? { attach } : {}) }];
  }));
}

function centres(frag: Fragment): Id[] {
  const out = new Set<Id>();
  for (const b of Object.values(frag.bonds)) if (DIRECTED.has(b.stereo)) out.add(b.a);
  return [...out];
}

function nextNumber(groups: readonly StereoGroup[], kind: StereoGroup['kind']): number {
  return Math.max(0, ...groups.filter((g) => g.kind === kind).map((g) => g.n ?? 1)) + 1;
}

function spelledOut(frag: Fragment): StereoGroup[] {
  const groups = frag.stereo_groups ?? [];
  const grouped = new Set(groups.flatMap((g) => g.atoms ?? []));
  const rest = centres(frag).filter((a) => !grouped.has(a));
  const out = groups.flatMap((g): StereoGroup[] => (g.kind === 'abs' && !g.atoms?.length ? (rest.length ? [{ ...g, atoms: rest }] : []) : [g]));
  const kind = frag.chiral === 'racemic' ? 'and' : frag.chiral === 'relative' ? 'or' : null;
  if (kind && rest.length) out.push({ kind, n: nextNumber(out, kind), atoms: rest });
  return out;
}

export interface MergedStereo { groups: StereoGroup[] | undefined; chiral: Fragment['chiral'] }

export function mergedStereo(into: Fragment, from: Fragment): MergedStereo {
  const added = spelledOut(from);
  const open = into.chiral === 'racemic' || into.chiral === 'relative';
  if (!added.length && !(open && centres(from).length)) return { groups: into.stereo_groups, chiral: into.chiral };
  const groups = open ? spelledOut(into) : [...(into.stereo_groups ?? [])];
  for (const g of added) {
    const taken = g.kind !== 'abs' && groups.some((x) => x.kind === g.kind && (x.n ?? 1) === (g.n ?? 1));
    groups.push(g.kind === 'abs' ? g : { ...g, n: taken ? nextNumber(groups, g.kind) : g.n ?? nextNumber(groups, g.kind) });
  }
  return { groups: groups.length ? groups : undefined, chiral: open ? undefined : into.chiral };
}
