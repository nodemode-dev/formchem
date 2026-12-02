import { isFragment, type Bounds, type FormChemDocument, type Fragment, type Id, type Page } from '../engine/model';
import { selectionKey, type Hit, type Selection } from './types';

const NONE: ReadonlySet<string> = new Set<string>();

export const EMPTY_SELECTION: Selection = Object.freeze({ atoms: NONE, bonds: NONE, objects: NONE });

export function makeSelection(atoms: Iterable<string> = [], bonds: Iterable<string> = [], objects: Iterable<string> = []): Selection {
  const a = new Set(atoms), b = new Set(bonds), o = new Set(objects);
  if (!a.size && !b.size && !o.size) return EMPTY_SELECTION;
  return Object.freeze({ atoms: a.size ? a : NONE, bonds: b.size ? b : NONE, objects: o.size ? o : NONE });
}

export const splitKey = (key: string): [Id, Id] => {
  const at = key.indexOf('/');
  return [key.slice(0, at), key.slice(at + 1)];
};

export const isEmpty = (s: Selection): boolean => !s.atoms.size && !s.bonds.size && !s.objects.size;

export const selectionSize = (s: Selection): number => s.atoms.size + s.bonds.size + s.objects.size;

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const k of a) if (!b.has(k)) return false;
  return true;
}

export const sameSelection = (a: Selection, b: Selection): boolean =>
  a === b || (sameSet(a.atoms, b.atoms) && sameSet(a.bonds, b.bonds) && sameSet(a.objects, b.objects));

export function hitKey(hit: Hit): { set: 'atoms' | 'bonds' | 'objects'; key: string } | null {
  if (hit.kind === 'atom') return { set: 'atoms', key: selectionKey(hit.frag, hit.atom) };
  if (hit.kind === 'bond') return { set: 'bonds', key: selectionKey(hit.frag, hit.bond) };
  if (hit.kind === 'object') return { set: 'objects', key: hit.object };
  return null;
}

export function hasHit(s: Selection, hit: Hit): boolean {
  const k = hitKey(hit);
  return !!k && s[k.set].has(k.key);
}

function edit(s: Selection, set: 'atoms' | 'bonds' | 'objects', change: (into: Set<string>) => void): Selection {
  const next = { atoms: new Set(s.atoms), bonds: new Set(s.bonds), objects: new Set(s.objects) };
  change(next[set]);
  return makeSelection(next.atoms, next.bonds, next.objects);
}

export function selectHit(hit: Hit): Selection {
  const k = hitKey(hit);
  if (!k) return EMPTY_SELECTION;
  return makeSelection(k.set === 'atoms' ? [k.key] : [], k.set === 'bonds' ? [k.key] : [], k.set === 'objects' ? [k.key] : []);
}

export function addHit(s: Selection, hit: Hit): Selection {
  const k = hitKey(hit);
  if (!k || s[k.set].has(k.key)) return s;
  return edit(s, k.set, (into) => into.add(k.key));
}

export function removeHit(s: Selection, hit: Hit): Selection {
  const k = hitKey(hit);
  if (!k || !s[k.set].has(k.key)) return s;
  return edit(s, k.set, (into) => into.delete(k.key));
}

export const toggleHit = (s: Selection, hit: Hit): Selection => (hasHit(s, hit) ? removeHit(s, hit) : addHit(s, hit));

export const clearSelection = (): Selection => EMPTY_SELECTION;

export function union(a: Selection, b: Selection): Selection {
  if (isEmpty(a)) return b;
  if (isEmpty(b)) return a;
  return makeSelection([...a.atoms, ...b.atoms], [...a.bonds, ...b.bonds], [...a.objects, ...b.objects]);
}

export function subtract(a: Selection, b: Selection): Selection {
  if (isEmpty(a) || isEmpty(b)) return a;
  return makeSelection([...a.atoms].filter((k) => !b.atoms.has(k)), [...a.bonds].filter((k) => !b.bonds.has(k)), [...a.objects].filter((k) => !b.objects.has(k)));
}

export function fragmentSelection(frag: Fragment): Selection {
  return makeSelection(Object.keys(frag.atoms).map((a) => selectionKey(frag.id, a)), Object.keys(frag.bonds).map((b) => selectionKey(frag.id, b)), [frag.id]);
}

export function selectFragment(doc: FormChemDocument, s: Selection, fragId: Id, add = false): Selection {
  const o = doc.objects[fragId];
  if (!isFragment(o)) return add ? s : EMPTY_SELECTION;
  const whole = fragmentSelection(o);
  return add ? union(s, whole) : whole;
}

export function atomsByFragment(s: Selection): Map<Id, Id[]> {
  const out = new Map<Id, Id[]>();
  for (const key of s.atoms) {
    const [f, a] = splitKey(key);
    const list = out.get(f);
    if (list) list.push(a);
    else out.set(f, [a]);
  }
  return out;
}

export function bondsByFragment(s: Selection): Map<Id, Id[]> {
  const out = new Map<Id, Id[]>();
  for (const key of s.bonds) {
    const [f, b] = splitKey(key);
    const list = out.get(f);
    if (list) list.push(b);
    else out.set(f, [b]);
  }
  return out;
}

export function fragmentsTouched(s: Selection): Id[] {
  const ids = new Set<Id>();
  for (const k of s.atoms) ids.add(splitKey(k)[0]);
  for (const k of s.bonds) ids.add(splitKey(k)[0]);
  return [...ids];
}

export function closeBonds(doc: FormChemDocument, s: Selection): Selection {
  const extra: string[] = [];
  for (const [fid, atoms] of atomsByFragment(s)) {
    const frag = doc.objects[fid];
    if (!isFragment(frag)) continue;
    const inside = new Set(atoms);
    for (const b of Object.values(frag.bonds)) {
      const key = selectionKey(fid, b.id);
      if (inside.has(b.a) && inside.has(b.b) && !s.bonds.has(key)) extra.push(key);
    }
  }
  return extra.length ? makeSelection(s.atoms, [...s.bonds, ...extra], s.objects) : s;
}

export function withBondEnds(doc: FormChemDocument, s: Selection): Selection {
  const extra: string[] = [];
  for (const [fid, bonds] of bondsByFragment(s)) {
    const frag = doc.objects[fid];
    if (!isFragment(frag)) continue;
    for (const bid of bonds) {
      const b = frag.bonds[bid];
      if (!b) continue;
      for (const a of [b.a, b.b]) {
        const key = selectionKey(fid, a);
        if (!s.atoms.has(key)) extra.push(key);
      }
    }
  }
  return extra.length ? makeSelection([...s.atoms, ...extra], s.bonds, s.objects) : s;
}

export function wholeFragments(doc: FormChemDocument, s: Selection): Selection {
  const objects = new Set(s.objects);
  for (const fid of fragmentsTouched(s)) {
    const frag = doc.objects[fid];
    if (!isFragment(frag) || objects.has(fid)) continue;
    const atoms = Object.keys(frag.atoms);
    if (atoms.length && atoms.every((a) => s.atoms.has(selectionKey(fid, a)))) objects.add(fid);
  }
  return objects.size === s.objects.size ? s : makeSelection(s.atoms, s.bonds, objects);
}

export function prune(doc: FormChemDocument, s: Selection): Selection {
  if (isEmpty(s)) return s;
  const atoms = [...s.atoms].filter((k) => {
    const [f, a] = splitKey(k);
    const o = doc.objects[f];
    return isFragment(o) && a in o.atoms;
  });
  const bonds = [...s.bonds].filter((k) => {
    const [f, b] = splitKey(k);
    const o = doc.objects[f];
    return isFragment(o) && b in o.bonds;
  });
  const objects = [...s.objects].filter((id) => id in doc.objects);
  if (atoms.length === s.atoms.size && bonds.length === s.bonds.size && objects.length === s.objects.size) return s;
  return makeSelection(atoms, bonds, objects);
}

export function topLevel(doc: FormChemDocument, id: Id): Id {
  const parent = new Map<Id, Id>();
  for (const o of Object.values(doc.objects)) if (o.kind === 'group') for (const c of o.children) parent.set(c, o.id);
  let top = id;
  const seen = new Set<Id>();
  while (parent.has(top) && !seen.has(top)) {
    seen.add(top);
    top = parent.get(top)!;
  }
  return top;
}

export function pageObjects(doc: FormChemDocument, page: Page): Id[] {
  const out: Id[] = [];
  const walk = (ids: readonly Id[]): void => {
    for (const id of ids) {
      const o = doc.objects[id];
      if (!o) continue;
      out.push(id);
      if (o.kind === 'group') walk(o.children);
    }
  };
  walk(page.order);
  return out;
}

export function selectAllOnPage(doc: FormChemDocument, page: Page): Selection {
  const atoms: string[] = [], bonds: string[] = [], objects: string[] = [];
  for (const id of pageObjects(doc, page)) {
    const o = doc.objects[id];
    if (o.hidden || o.locked) continue;
    objects.push(id);
    if (isFragment(o)) {
      for (const a of Object.keys(o.atoms)) atoms.push(selectionKey(id, a));
      for (const b of Object.keys(o.bonds)) bonds.push(selectionKey(id, b));
    }
  }
  return makeSelection(atoms, bonds, objects);
}

export function selectedAtomPoints(doc: FormChemDocument, s: Selection): [number, number][] {
  const pts: [number, number][] = [];
  const seen = new Set<string>();
  const push = (fid: Id, aid: Id): void => {
    const key = selectionKey(fid, aid);
    if (seen.has(key)) return;
    seen.add(key);
    const o = doc.objects[fid];
    const a = isFragment(o) ? o.atoms[aid] : undefined;
    if (a) pts.push([a.x, a.y]);
  };
  for (const k of s.atoms) push(...splitKey(k));
  for (const [fid, bonds] of bondsByFragment(s)) {
    const o = doc.objects[fid];
    if (!isFragment(o)) continue;
    for (const bid of bonds) {
      const b = o.bonds[bid];
      if (b) { push(fid, b.a); push(fid, b.b); }
    }
  }
  return pts;
}

export function selectionBounds(doc: FormChemDocument, s: Selection, objectBounds: (id: Id) => Bounds | null): Bounds | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const take = (x: number, y: number, w = 0, h = 0): void => {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x + w > x1) x1 = x + w;
    if (y + h > y1) y1 = y + h;
  };
  for (const [x, y] of selectedAtomPoints(doc, s)) take(x, y);
  for (const id of s.objects) {
    if (isFragment(doc.objects[id])) continue;
    const b = objectBounds(id);
    if (b) take(b.x, b.y, b.w, b.h);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
