import { newId, nowIso, validate, type FormChemDocument, type Fragment, type Id } from './model';

export type PathKey = string | number | { id: string };
export type Path = PathKey[];

export interface SetOp { op: 'set'; path: Path; value?: unknown; old?: unknown }
export interface InsOp { op: 'ins'; path: Path; index?: number; value: unknown }
export interface DelOp { op: 'del'; path: Path; index?: number; id?: string; value?: unknown }
export interface MoveOp { op: 'move'; path: Path; from?: number; id?: string; to: number }
export type Op = SetOp | InsOp | DelOp | MoveOp;

export type Origin = 'user' | 'agent' | 'history' | 'system';
export const ORIGINS: readonly Origin[] = ['user', 'agent', 'history', 'system'];

export interface Transaction {
  id: Id;
  label: string;
  origin: Origin;
  ops: Op[];
  inverse: Op[];
  at: string;
  coalesce?: string;
}

export class OpError extends Error {
  errors: string[];
  constructor(message: string, errors: string[] = [message]) {
    super(message);
    this.errors = errors;
  }
}

export const PROTECTED_ROOTS: readonly string[] = ['format', 'format_version', 'id', 'created', 'modified', 'derived'];

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isIndex = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isIdStep = (k: unknown): k is { id: string } => isRec(k) && typeof k.id === 'string';
const has = (o: Rec, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v));

const matchesId = (item: unknown, id: string): boolean => (isRec(item) && item.id === id) || item === id;

function findIndexById(list: unknown[], id: string): number {
  const i = list.findIndex((x) => matchesId(x, id));
  if (i < 0) throw new OpError(`no item with id ${id}`);
  return i;
}

function locate(node: unknown, key: PathKey): string | number {
  if (Array.isArray(node)) {
    if (isIdStep(key)) return findIndexById(node, key.id);
    if (!isIndex(key) || key < 0 || key >= node.length) throw new OpError(`index ${String(key)} out of range`);
    return key;
  }
  if (isRec(node)) {
    if (typeof key !== 'string') throw new OpError('only a string key steps into an object');
    if (!has(node, key)) throw new OpError(`no key ${key}`);
    return key;
  }
  throw new OpError('cannot step into a value');
}

export function resolvePath(doc: unknown, path: Path): unknown {
  let node = doc;
  for (const key of path) node = (node as Rec)[locate(node, key) as string];
  return node;
}

function shallow(node: unknown): Rec | unknown[] {
  if (Array.isArray(node)) return node.slice();
  if (isRec(node)) return { ...node };
  throw new OpError('cannot step into a value');
}

function modify<T>(node: T, path: Path, depth: number, edit: (container: Rec | unknown[]) => void): T {
  const copy = shallow(node);
  if (depth === path.length) {
    edit(copy);
    return copy as T;
  }
  const k = locate(node, path[depth]);
  (copy as Rec)[k as string] = modify((node as Rec)[k as string], path, depth + 1, edit);
  return copy as T;
}

function checkPath(path: unknown): Path {
  if (!Array.isArray(path)) throw new OpError('path must be a list');
  for (const k of path) if (!(typeof k === 'string' || isIndex(k) || isIdStep(k))) throw new OpError('bad path key');
  if (path.length && typeof path[0] === 'string' && PROTECTED_ROOTS.includes(path[0])) throw new OpError(`${path[0]} cannot be changed by an op`);
  return path as Path;
}

export interface Step<T> { doc: T; op: Op }

export function applyOp<T>(doc: T, op: Op): Step<T> {
  if (!isRec(op)) throw new OpError('an op must be an object');
  const path = checkPath((op as { path?: unknown }).path ?? []);
  if (op.op === 'set') {
    if (!path.length) throw new OpError('set needs a path');
    const parentPath = path.slice(0, -1);
    const key = path[path.length - 1];
    const parent = resolvePath(doc, parentPath);
    const value = op.value;
    if (Array.isArray(parent)) {
      if (value === undefined) throw new OpError('cannot unset a list item, use del');
      const i = locate(parent, key) as number;
      if (isIdStep(key) && !matchesId(value, key.id)) throw new OpError('a set through an id step must keep the id');
      const old = parent[i];
      const next = modify(doc, parentPath, 0, (c) => { (c as unknown[])[i] = clone(value); });
      return { doc: next, op: { op: 'set', path, value, old } };
    }
    if (!isRec(parent)) throw new OpError('set on a non-container');
    if (typeof key !== 'string') throw new OpError('only a string key sets into an object');
    if (key === 'id') throw new OpError('ids cannot be changed');
    const had = has(parent, key);
    const old = parent[key];
    const next = modify(doc, parentPath, 0, (c) => {
      if (value === undefined) delete (c as Rec)[key];
      else (c as Rec)[key] = clone(value);
    });
    const norm: SetOp = { op: 'set', path };
    if (value !== undefined) norm.value = value;
    if (had) norm.old = old;
    return { doc: next, op: norm };
  }
  if (op.op === 'ins') {
    const list = resolvePath(doc, path);
    if (!Array.isArray(list)) throw new OpError('ins into a non-list');
    if (op.value === undefined) throw new OpError('ins needs a value');
    const i = op.index ?? list.length;
    if (!isIndex(i) || i < 0 || i > list.length) throw new OpError(`index ${String(i)} out of range`);
    const next = modify(doc, path, 0, (c) => { (c as unknown[]).splice(i, 0, clone(op.value)); });
    return { doc: next, op: { op: 'ins', path, index: i, value: op.value } };
  }
  if (op.op === 'del') {
    const list = resolvePath(doc, path);
    if (!Array.isArray(list)) throw new OpError('del from a non-list');
    let i: number;
    if (typeof op.id === 'string') i = findIndexById(list, op.id);
    else {
      if (!isIndex(op.index) || op.index < 0 || op.index >= list.length) throw new OpError(`index ${String(op.index)} out of range`);
      i = op.index;
    }
    const value = list[i];
    const next = modify(doc, path, 0, (c) => { (c as unknown[]).splice(i, 1); });
    return { doc: next, op: { op: 'del', path, index: i, value } };
  }
  if (op.op === 'move') {
    const list = resolvePath(doc, path);
    if (!Array.isArray(list)) throw new OpError('move in a non-list');
    let from: number;
    if (typeof op.id === 'string') from = findIndexById(list, op.id);
    else {
      if (!isIndex(op.from) || op.from < 0 || op.from >= list.length) throw new OpError(`index ${String(op.from)} out of range`);
      from = op.from;
    }
    const to = op.to;
    if (!isIndex(to) || to < 0 || to >= list.length) throw new OpError(`index ${String(to)} out of range`);
    const next = modify(doc, path, 0, (c) => {
      const arr = c as unknown[];
      const [item] = arr.splice(from, 1);
      arr.splice(to, 0, item);
    });
    return { doc: next, op: { op: 'move', path, from, to } };
  }
  throw new OpError(`unknown op ${String((op as { op?: unknown }).op)}`);
}

export const apply = <T>(doc: T, op: Op): T => applyOp(doc, op).doc;

export function normalize<T>(doc: T, ops: Op[]): Step<T>[] {
  const out: Step<T>[] = [];
  let cur = doc;
  for (const op of ops) {
    const s = applyOp(cur, op);
    out.push(s);
    cur = s.doc;
  }
  return out;
}

export function applyOps<T>(doc: T, ops: Op[]): { doc: T; ops: Op[] } {
  if (!Array.isArray(ops)) throw new OpError('ops must be a list');
  const steps = normalize(doc, ops);
  return { doc: steps.length ? steps[steps.length - 1].doc : doc, ops: steps.map((s) => s.op) };
}

export function invert(op: Op): Op {
  if (op.op === 'set') {
    const inv: SetOp = { op: 'set', path: op.path };
    if (op.old !== undefined) inv.value = op.old;
    if (op.value !== undefined) inv.old = op.value;
    return inv;
  }
  if (op.op === 'ins') {
    if (!isIndex(op.index)) throw new OpError('ins is not normalised');
    return { op: 'del', path: op.path, index: op.index, value: op.value };
  }
  if (op.op === 'del') {
    if (!isIndex(op.index) || op.value === undefined) throw new OpError('del is not normalised');
    return { op: 'ins', path: op.path, index: op.index, value: op.value };
  }
  if (op.op === 'move') {
    if (!isIndex(op.from)) throw new OpError('move is not normalised');
    return { op: 'move', path: op.path, from: op.to, to: op.from };
  }
  throw new OpError('unknown op');
}

export const inverseOf = (ops: Op[]): Op[] => ops.slice().reverse().map(invert);

export function makeTransaction(
  doc: FormChemDocument,
  label: string,
  ops: Op[],
  opts: { origin?: Origin; coalesce?: string; id?: Id; at?: string } = {},
): Transaction {
  const norm = applyOps(doc, ops).ops;
  const tx: Transaction = { id: opts.id ?? newId('x'), label, origin: opts.origin ?? 'user', ops: norm, inverse: inverseOf(norm), at: opts.at ?? nowIso() };
  if (opts.coalesce) tx.coalesce = opts.coalesce;
  return tx;
}

export function applyTransaction(doc: FormChemDocument, tx: Transaction, opts: { validate?: boolean } = {}): { doc: FormChemDocument; tx: Transaction } {
  if (!isRec(tx)) throw new OpError('a transaction must be an object');
  if (!ORIGINS.includes(tx.origin)) throw new OpError(`unknown origin ${String(tx.origin)}`);
  const res = applyOps(doc, tx.ops);
  if (opts.validate !== false) {
    const errors = validate(res.doc);
    if (errors.length) throw new OpError(`invalid document: ${errors[0]}`, errors);
  }
  return { doc: res.doc, tx: { ...tx, ops: res.ops, inverse: inverseOf(res.ops) } };
}

export function undoOf(tx: Transaction, at: string = nowIso()): Transaction {
  return { id: newId('x'), label: `Undo ${tx.label}`, origin: 'history', ops: tx.inverse, inverse: tx.ops, at };
}

export function redoOf(tx: Transaction, at: string = nowIso()): Transaction {
  return { id: newId('x'), label: `Redo ${tx.label}`, origin: 'history', ops: tx.ops, inverse: tx.inverse, at };
}

export const COALESCE_WINDOW_MS = 1000;

const keyEqual = (a: PathKey, b: PathKey): boolean => (isIdStep(a) && isIdStep(b) ? a.id === b.id : a === b);
const listKey = (k: PathKey): boolean => isIndex(k) || isIdStep(k);

export const pathEqual = (p: Path, q: Path): boolean => p.length === q.length && p.every((k, i) => keyEqual(k, q[i]));

export function mayOverlap(p: Path, q: Path): boolean {
  const n = Math.min(p.length, q.length);
  for (let i = 0; i < n; i++) {
    if (keyEqual(p[i], q[i])) continue;
    if (listKey(p[i]) && listKey(q[i])) continue;
    return false;
  }
  return true;
}

export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  if (isRec(a) && isRec(b)) {
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    return ka.every((k) => has(b, k) && sameValue(a[k], b[k]));
  }
  return false;
}

export function compactOps(ops: Op[]): Op[] {
  const out: Op[] = [];
  for (const original of ops) {
    let op = original;
    if (op.op === 'set') {
      for (let j = out.length - 1; j >= 0; j--) {
        const prev = out[j];
        if (prev.op === 'set' && pathEqual(prev.path, op.path)) {
          const merged: SetOp = { op: 'set', path: op.path };
          if (op.value !== undefined) merged.value = op.value;
          if (prev.old !== undefined) merged.old = prev.old;
          out.splice(j, 1);
          op = merged;
          break;
        }
        if (mayOverlap(prev.path, op.path)) break;
      }
      if (op.value === undefined ? op.old === undefined : op.old !== undefined && sameValue(op.value, op.old)) continue;
    }
    out.push(op);
  }
  return out;
}

export function canCoalesce(prev: Transaction, next: Transaction): boolean {
  if (!prev.coalesce || prev.coalesce !== next.coalesce) return false;
  if (prev.origin !== next.origin || prev.origin === 'history') return false;
  const dt = Date.parse(next.at) - Date.parse(prev.at);
  return Number.isFinite(dt) && dt >= 0 && dt <= COALESCE_WINDOW_MS;
}

export function coalesce(prev: Transaction, next: Transaction): Transaction | null {
  if (!canCoalesce(prev, next)) return null;
  const ops = compactOps([...prev.ops, ...next.ops]);
  return { id: prev.id, label: prev.label, origin: prev.origin, ops, inverse: inverseOf(ops), at: next.at, coalesce: prev.coalesce };
}

export const objectPath =(oid: Id, ...rest: PathKey[]): Path => ['objects', oid, ...rest];
export const atomPath = (fid: Id, aid: Id, ...rest: PathKey[]): Path => ['objects', fid, 'atoms', aid, ...rest];
export const bondPath = (fid: Id, bid: Id, ...rest: PathKey[]): Path => ['objects', fid, 'bonds', bid, ...rest];
export const pagePath = (pid: Id, ...rest: PathKey[]): Path => ['pages', { id: pid }, ...rest];

export function deleteAtomsOps(frag: Fragment, atoms: Id[]): Op[] {
  const gone = new Set(atoms);
  const ops: Op[] = [];
  for (const b of Object.values(frag.bonds)) if (gone.has(b.a) || gone.has(b.b)) ops.push({ op: 'set', path: bondPath(frag.id, b.id) });
  for (const a of atoms) if (frag.atoms[a]) ops.push({ op: 'set', path: atomPath(frag.id, a) });
  return ops;
}

export interface Touched {
  objects: Map<Id, { whole: boolean; atoms: Set<Id>; bonds: Set<Id> }>;
  pages: boolean;
  style: boolean;
  other: Set<string>;
}

export function touched(ops: Op[]): Touched {
  const t: Touched = { objects: new Map(), pages: false, style: false, other: new Set() };
  for (const op of ops) {
    const p = op.path;
    const head = p[0];
    if (head === 'objects' && typeof p[1] === 'string') {
      const rec = t.objects.get(p[1]) ?? { whole: false, atoms: new Set<Id>(), bonds: new Set<Id>() };
      if (p.length === 2) rec.whole = true;
      else if (p[2] === 'atoms' && typeof p[3] === 'string') rec.atoms.add(p[3]);
      else if (p[2] === 'bonds' && typeof p[3] === 'string') rec.bonds.add(p[3]);
      else rec.whole = true;
      t.objects.set(p[1], rec);
    } else if (head === 'pages') t.pages = true;
    else if (head === 'style' || head === 'presets') t.style = true;
    else t.other.add(String(head ?? ''));
  }
  return t;
}
