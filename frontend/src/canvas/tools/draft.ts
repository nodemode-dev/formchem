import {
  bondBetween,
  bondsOf,
  emptyFragment,
  isFragment,
  newId,
  type Atom,
  type Bond,
  type DocObject,
  type FormChemDocument,
  type Fragment,
  type Id,
  type Point,
} from '../../engine/model';
import { apply, atomPath, bondPath, objectPath, pagePath, type Op } from '../../engine/ops';
import { dist } from '../geom';
import { mergedStereo, repoint, repointRGroups, repointStep, type Renamed } from './merge';

export type AtomPatch = { [K in keyof Atom]?: Atom[K] | undefined };
export type BondPatch = { [K in keyof Bond]?: Bond[K] | undefined };

export interface AtomRef { frag: Id; atom: Id }

const BULK_MOVE = 8;

export class Draft {
  doc: FormChemDocument;
  readonly ops: Op[] = [];
  readonly page: Id;

  constructor(doc: FormChemDocument, page: Id) {
    this.doc = doc;
    this.page = page;
  }

  push(...ops: Op[]): void {
    for (const op of ops) {
      this.doc = apply(this.doc, op);
      this.ops.push(op);
    }
  }

  get empty(): boolean {
    return this.ops.length === 0;
  }

  frag(fid: Id): Fragment {
    const o = this.doc.objects[fid];
    if (!isFragment(o)) throw new Error(`no fragment ${fid}`);
    return o;
  }

  atom(fid: Id, aid: Id): Atom {
    const a = this.frag(fid).atoms[aid];
    if (!a) throw new Error(`no atom ${aid}`);
    return a;
  }

  pos(fid: Id, aid: Id): Point {
    const a = this.atom(fid, aid);
    return [a.x, a.y];
  }

  newFragment(): Id {
    const f = emptyFragment(newId('f'));
    this.push({ op: 'set', path: objectPath(f.id), value: f }, { op: 'ins', path: pagePath(this.page, 'order'), value: f.id });
    return f.id;
  }

  addObject(obj: DocObject): Id {
    this.push({ op: 'set', path: objectPath(obj.id), value: obj }, { op: 'ins', path: pagePath(this.page, 'order'), value: obj.id });
    return obj.id;
  }

  addAtom(fid: Id, p: Point, element = 'C', extra: Partial<Atom> = {}): Id {
    const id = newId('a');
    const atom: Atom = { ...extra, id, element, x: p[0], y: p[1] };
    this.push({ op: 'set', path: atomPath(fid, id), value: atom });
    return id;
  }

  addBond(fid: Id, a: Id, b: Id, props: Partial<Bond> = {}): Id {
    const id = newId('b');
    const bond: Bond = { order: 1, ...props, id, a, b };
    this.push({ op: 'set', path: bondPath(fid, id), value: bond });
    return id;
  }

  setAtom(fid: Id, aid: Id, patch: AtomPatch): void {
    const cur = this.atom(fid, aid) as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'id') continue;
      if (v === undefined) {
        if (k in cur) this.push({ op: 'set', path: atomPath(fid, aid, k) });
      } else if (cur[k] !== v) this.push({ op: 'set', path: atomPath(fid, aid, k), value: v });
    }
  }

  setBond(fid: Id, bid: Id, patch: BondPatch): void {
    const cur = this.frag(fid).bonds[bid] as unknown as Record<string, unknown>;
    if (!cur) return;
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'id' || k === 'a' || k === 'b') continue;
      if (v === undefined) {
        if (k in cur) this.push({ op: 'set', path: bondPath(fid, bid, k) });
      } else if (cur[k] !== v) this.push({ op: 'set', path: bondPath(fid, bid, k), value: v });
    }
  }

  reverseBond(fid: Id, bid: Id): void {
    const b = this.frag(fid).bonds[bid];
    if (!b) return;
    this.push({ op: 'set', path: bondPath(fid, bid), value: { ...b, a: b.b, b: b.a } });
  }

  move(fid: Id, aid: Id, p: Point): void {
    this.setAtom(fid, aid, { x: p[0], y: p[1] });
  }

  moveAtoms(fid: Id, moves: ReadonlyArray<readonly [Id, Point]>): void {
    if (moves.length < BULK_MOVE) {
      for (const [aid, p] of moves) this.setAtom(fid, aid, { x: p[0], y: p[1] });
      return;
    }
    const cur = this.frag(fid).atoms;
    const atoms: Record<Id, Atom> = { ...cur };
    let changed = false;
    for (const [aid, p] of moves) {
      const a = atoms[aid];
      if (!a || (a.x === p[0] && a.y === p[1])) continue;
      atoms[aid] = { ...a, x: p[0], y: p[1] };
      changed = true;
    }
    if (changed) this.push({ op: 'set', path: objectPath(fid, 'atoms'), value: atoms });
  }

  fragOfAtom(aid: Id): Id | undefined {
    for (const o of Object.values(this.doc.objects)) if (isFragment(o) && o.atoms[aid]) return o.id;
    return undefined;
  }

  containerOf(oid: Id): { path: Op['path']; group?: Id } | null {
    for (const p of this.doc.pages) if (p.order.includes(oid)) return { path: pagePath(p.id, 'order') };
    for (const o of Object.values(this.doc.objects)) {
      if (o.kind === 'group' && o.children.includes(oid)) return { path: objectPath(o.id, 'children'), group: o.id };
    }
    return null;
  }

  removeObject(oid: Id): void {
    if (!this.doc.objects[oid]) return;
    const where = this.containerOf(oid);
    if (where) this.push({ op: 'del', path: where.path, id: oid });
    this.dropTree(oid, 0);
    if (where?.group) {
      const g = this.doc.objects[where.group];
      if (g && g.kind === 'group' && g.children.length === 0) this.removeObject(g.id);
    }
  }

  private dropTree(oid: Id, depth: number): void {
    const o = this.doc.objects[oid];
    if (!o) return;
    this.push({ op: 'set', path: objectPath(oid) });
    if (o.kind === 'group' && depth < 32) for (const c of o.children) this.dropTree(c, depth + 1);
  }

  mergeFragments(into: Id, from: Id): void {
    if (into === from) return;
    const src = this.frag(from);
    const dst = this.frag(into);
    for (const a of Object.values(src.atoms)) this.push({ op: 'set', path: atomPath(into, a.id), value: a });
    for (const b of Object.values(src.bonds)) this.push({ op: 'set', path: bondPath(into, b.id), value: b });
    const stereo = mergedStereo(dst, src);
    this.setField(into, 'stereo_groups', stereo.groups);
    this.setField(into, 'chiral', stereo.chiral);
    if (!dst.name && src.name) this.setField(into, 'name', src.name);
    if (src.rgroups) this.setField(into, 'rgroups', { ...src.rgroups, ...dst.rgroups });
    if (src.data) this.setField(into, 'data', { ...src.data, ...dst.data });
    for (const o of Object.values(this.doc.objects)) if (isFragment(o) && o.id !== from) this.setField(o.id, 'rgroups', repointRGroups(o, from, into));
    this.repoint(new Map([[from, into]]));
    for (const p of this.doc.pages) {
      const reactions = p.reactions?.map((r) => ({ ...r, steps: r.steps.map((s) => repointStep(s, from, into)) }));
      if (reactions?.some((r, i) => r.steps.some((s, k) => s !== p.reactions![i].steps[k]))) this.push({ op: 'set', path: pagePath(p.id, 'reactions'), value: reactions });
    }
    this.removeObject(from);
  }

  replaceAtom(fid: Id, gone: Id, kept: Id): void {
    const to = new Map([[gone, kept]]);
    this.setField(fid, 'stereo_groups', repoint(this.frag(fid).stereo_groups, to));
    for (const o of Object.values(this.doc.objects)) if (isFragment(o)) this.setField(o.id, 'rgroups', repoint(o.rgroups, to));
    this.repoint(to);
  }

  repoint(to: Renamed): void {
    for (const o of Object.values(this.doc.objects)) {
      if (isFragment(o)) continue;
      const next = repoint(o, to);
      if (next === o) continue;
      for (const key of Object.keys(next) as (keyof DocObject)[]) this.setField(o.id, key, next[key]);
    }
  }

  private setField(oid: Id, key: string, value: unknown): void {
    if ((this.doc.objects[oid] as unknown as Record<string, unknown>)[key] === value) return;
    this.push({ op: 'set', path: objectPath(oid, key), ...(value === undefined ? {} : { value }) });
  }

  join(a: AtomRef, b: AtomRef): Id {
    if (a.frag === b.frag) return a.frag;
    const fa = this.frag(a.frag);
    const fb = this.frag(b.frag);
    const big = Object.keys(fa.atoms).length >= Object.keys(fb.atoms).length ? a.frag : b.frag;
    const small = big === a.frag ? b.frag : a.frag;
    this.mergeFragments(big, small);
    return big;
  }

  connect(a: AtomRef, b: AtomRef, props: Partial<Bond> = {}): { frag: Id; bond: Id; created: boolean } {
    const fid = this.join(a, b);
    const existing = bondBetween(this.frag(fid), a.atom, b.atom);
    if (existing) return { frag: fid, bond: existing.id, created: false };
    return { frag: fid, bond: this.addBond(fid, a.atom, b.atom, props), created: true };
  }

  deleteBonds(fid: Id, bids: Iterable<Id>, prune = true): void {
    const ends = new Set<Id>();
    for (const bid of bids) {
      const b = this.frag(fid).bonds[bid];
      if (!b) continue;
      ends.add(b.a);
      ends.add(b.b);
      this.push({ op: 'set', path: bondPath(fid, bid) });
    }
    if (prune) {
      const orphans: Id[] = [];
      for (const aid of ends) {
        const at = this.frag(fid).atoms[aid];
        if (at && !at.label && at.element === 'C' && bondsOf(this.frag(fid), aid).length === 0) orphans.push(aid);
      }
      if (orphans.length) this.deleteAtoms(fid, orphans);
    }
    this.dropIfEmpty(fid);
  }

  deleteAtoms(fid: Id, aids: Iterable<Id>): void {
    const gone = new Set(aids);
    const f = this.frag(fid);
    for (const b of Object.values(f.bonds)) if (gone.has(b.a) || gone.has(b.b)) this.push({ op: 'set', path: bondPath(fid, b.id) });
    for (const a of gone) if (this.frag(fid).atoms[a]) this.push({ op: 'set', path: atomPath(fid, a) });
    this.dropIfEmpty(fid);
  }

  dropIfEmpty(fid: Id): void {
    const o = this.doc.objects[fid];
    if (isFragment(o) && Object.keys(o.atoms).length === 0) this.removeObject(fid);
  }

  nearestAtom(p: Point, within: number, opts: { frag?: Id; skip?: ReadonlySet<Id> } = {}): AtomRef | null {
    let best: AtomRef | null = null;
    let bestD = within;
    for (const o of Object.values(this.doc.objects)) {
      if (!isFragment(o) || (opts.frag && o.id !== opts.frag)) continue;
      for (const a of Object.values(o.atoms)) {
        if (opts.skip?.has(a.id)) continue;
        const d = dist(p, [a.x, a.y]);
        if (d <= bestD) {
          bestD = d;
          best = { frag: o.id, atom: a.id };
        }
      }
    }
    return best;
  }
}

export function currentPage(doc: FormChemDocument, near?: Iterable<Id>): Id {
  if (near) {
    for (const oid of near) {
      for (const p of doc.pages) if (p.order.includes(oid)) return p.id;
    }
  }
  return doc.pages[0].id;
}
