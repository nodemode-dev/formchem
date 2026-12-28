import { isFragment, type DocObject, type FormChemDocument, type Id, type OrbitalObject, type Point } from '../../engine/model';
import { objectPath } from '../../engine/ops';
import { flipAbout, rectCentre, ringCentre, rotateAbout, unionRect, type Rect } from '../geom';
import type { Selection, ToolContext } from '../types';
import { atomsOfSelection, commitDraft, draftFor, objectBounds, selectionEmpty } from './common';
import type { Draft } from './draft';

export type Mapper = (p: Point) => Point;
export interface MapOpts { rotate?: number; mirror?: 'h' | 'v'; invertWedges?: boolean; base?: FormChemDocument }

export interface Unit { frag?: Id; atoms?: Set<Id>; object?: Id; rect: Rect; ref: Point }

export function units(doc: FormChemDocument, sel: Selection): Unit[] {
  const out: Unit[] = [];
  for (const [frag, atoms] of atomsOfSelection(doc, sel)) {
    const f = doc.objects[frag];
    if (!isFragment(f)) continue;
    const pts: Point[] = [...atoms].map((a) => [f.atoms[a].x, f.atoms[a].y]);
    const rect = unionRect(pts.map((p) => ({ x: p[0], y: p[1], w: 0, h: 0 })));
    if (rect) out.push({ frag, atoms, rect, ref: ringCentre(pts) });
  }
  for (const oid of sel.objects) {
    const o = doc.objects[oid];
    if (!o || isFragment(o)) continue;
    const rect = objectBounds(doc, o);
    if (rect) out.push({ object: oid, rect, ref: rectCentre(rect) });
  }
  return out;
}

export function selectionBounds(doc: FormChemDocument, sel: Selection): Rect | null {
  return unionRect(units(doc, sel).map((u) => u.rect));
}

export const ROTATE_HANDLE_PX = 24;

export function rotateHandle(doc: FormChemDocument, sel: Selection, zoom: number): Point | null {
  const r = selectionBounds(doc, sel);
  if (!r) return null;
  return [r.x + r.w / 2, r.y - ROTATE_HANDLE_PX / Math.max(zoom, 1e-6)];
}

const MIRROR_TURN: Partial<Record<OrbitalObject['type'], { h: number; v: number }>> = {
  p: { h: 180, v: 0 }, sp: { h: 180, v: 0 }, d: { h: 90, v: 90 }, pi: { h: 0, v: 180 },
};

function mapObject(d: Draft, obj: DocObject, f: Mapper, o: MapOpts, depth = 0): void {
  const set = (key: string, value: unknown): void => d.push({ op: 'set', path: objectPath(obj.id, key), value });
  const rot = (cur: number | undefined, turn = 0): number | undefined => {
    let r = cur ?? 0;
    if (o.rotate) r += o.rotate;
    if (o.mirror) r = turn - r;
    r = ((r % 360) + 360) % 360;
    return r === 0 && cur === undefined ? undefined : r;
  };
  const boxed = (x: number, y: number, w: number, h: number): void => {
    const c = f([x + w / 2, y + h / 2]);
    set('x', c[0] - w / 2);
    set('y', c[1] - h / 2);
  };
  switch (obj.kind) {
    case 'fragment':
      for (const a of Object.values(obj.atoms)) {
        const p = f([a.x, a.y]);
        d.setAtom(obj.id, a.id, { x: p[0], y: p[1] });
      }
      if (o.invertWedges) invertWedges(d, obj.id, null);
      return;
    case 'caption':
      if (obj.target && obj.offset && o.base) {
        const was = o.base.objects[obj.target];
        const now = d.doc.objects[obj.target];
        const before = was ? objectBounds(o.base, was) : null;
        const after = now ? objectBounds(d.doc, now) : null;
        const own = objectBounds(d.doc, obj);
        if (before && after && own) {
          const top = f([before.x + before.w / 2 + obj.offset[0], before.y + before.h + obj.offset[1]]);
          set('offset', [top[0] - (after.x + after.w / 2), top[1] - (after.y + after.h)]);
          set('x', top[0] - own.w / 2);
          set('y', top[1]);
          return;
        }
      }
      {
        const r = objectBounds(d.doc, obj);
        if (r) boxed(r.x, r.y, r.w, r.h);
      }
      return;
    case 'text': {
      const r = objectBounds(d.doc, obj);
      if (r) boxed(r.x, r.y, r.w, r.h);
      return;
    }
    case 'arrow': {
      const a = f([obj.x1, obj.y1]);
      const b = f([obj.x2, obj.y2]);
      set('x1', a[0]);
      set('y1', a[1]);
      set('x2', b[0]);
      set('y2', b[1]);
      if (o.mirror && obj.bend) set('bend', -obj.bend);
      return;
    }
    case 'plus':
    case 'orbital': {
      const c = f([obj.x, obj.y]);
      set('x', c[0]);
      set('y', c[1]);
      if (obj.kind === 'orbital' && (o.rotate || o.mirror)) {
        const r = rot(obj.rot, o.mirror ? MIRROR_TURN[obj.type]?.[o.mirror] : 0);
        if (r !== undefined) set('rot', r);
      }
      return;
    }
    case 'line':
      set('points', obj.points.map((p) => f(p)));
      return;
    case 'table': {
      const r = objectBounds(d.doc, obj);
      if (r) boxed(r.x, r.y, r.w, r.h);
      return;
    }
    case 'spectrum':
      boxed(obj.x, obj.y, obj.w, obj.h);
      return;
    case 'shape':
    case 'image':
    case 'bracket':
    case 'tlc':
    case 'model3d': {
      boxed(obj.x, obj.y, obj.w, obj.h);
      if (obj.kind !== 'tlc' && obj.kind !== 'model3d' && (o.rotate || (o.mirror && obj.rot))) {
        const r = rot(obj.rot);
        if (r !== undefined) set('rot', r);
      }
      return;
    }
    case 'group':
      if (depth > 32) return;
      for (const c of obj.children) {
        const child = d.doc.objects[c];
        if (child) mapObject(d, child, f, o, depth + 1);
      }
      return;
    default:
      return;
  }
}

export function invertWedges(d: Draft, fid: Id, atoms: Set<Id> | null): void {
  const f = d.frag(fid);
  for (const b of Object.values(f.bonds)) {
    if (atoms && !(atoms.has(b.a) && atoms.has(b.b))) continue;
    const { hollow, ...rest } = b.data ?? {};
    const plain = Object.keys(rest).length ? rest : undefined;
    if (b.stereo === 'hollow') d.setBond(fid, b.id, { stereo: 'hash', data: { ...rest, hollow: true } });
    else if (b.stereo === 'wedge') d.setBond(fid, b.id, { stereo: 'hash', ...(hollow ? { data: plain } : {}) });
    else if (b.stereo === 'hash') d.setBond(fid, b.id, hollow ? { stereo: 'hollow', data: plain } : { stereo: 'wedge' });
  }
}

export function arrowFollowers(doc: FormChemDocument, arrows: Iterable<Id>, fixed: ReadonlySet<Id> = new Set()): Id[] {
  const want = new Set<Id>();
  for (const id of arrows) if (doc.objects[id]?.kind === 'arrow') want.add(id);
  if (!want.size) return [];
  const out: Id[] = [];
  const seen = new Set<Id>(fixed);
  for (const page of doc.pages) {
    for (const r of page.reactions ?? []) {
      for (const s of r.steps ?? []) {
        if (!want.has(s.arrow)) continue;
        for (const id of [...(s.agents ?? []), ...(s.conditions ?? [])]) {
          if (seen.has(id) || !doc.objects[id] || doc.objects[id].kind === 'arrow') continue;
          seen.add(id);
          out.push(id);
        }
      }
    }
  }
  return out;
}

export function keepConditionsCentred(d: Draft, base: FormChemDocument, arrow: Id): void {
  const was = base.objects[arrow];
  const now = d.doc.objects[arrow];
  if (was?.kind !== 'arrow' || now?.kind !== 'arrow') return;
  const dx = (now.x1 + now.x2 - was.x1 - was.x2) / 2;
  const dy = (now.y1 + now.y2 - was.y1 - was.y2) / 2;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return;
  const shift: Mapper = (p) => [p[0] + dx, p[1] + dy];
  for (const id of arrowFollowers(base, [arrow], new Set([arrow]))) {
    const obj = d.doc.objects[id];
    if (obj) mapObject(d, obj, shift, { base });
  }
}

export function mapSelection(d: Draft, sel: Selection, f: Mapper, o: MapOpts = {}): void {
  const doc = d.doc;
  for (const [fid, atoms] of atomsOfSelection(doc, sel)) {
    const frag = doc.objects[fid];
    if (!isFragment(frag)) continue;
    const moves: Array<[Id, Point]> = [];
    for (const aid of atoms) {
      const a = frag.atoms[aid];
      moves.push([aid, f([a.x, a.y])]);
    }
    d.moveAtoms(fid, moves);
    if (o.invertWedges) invertWedges(d, fid, atoms);
  }
  const later: DocObject[] = [];
  for (const oid of sel.objects) {
    const obj = doc.objects[oid];
    if (!obj || isFragment(obj)) continue;
    if (obj.kind === 'caption' && obj.target) later.push(obj);
    else mapObject(d, obj, f, { ...o, base: doc });
  }
  for (const obj of later) mapObject(d, obj, f, { ...o, base: doc });
  const fixed = new Set<Id>(sel.objects);
  for (const [fid] of atomsOfSelection(doc, sel)) fixed.add(fid);
  for (const id of arrowFollowers(doc, sel.objects, fixed)) {
    const obj = d.doc.objects[id];
    if (obj) mapObject(d, obj, f, { ...o, base: doc });
  }
  for (const c of Object.values(doc.objects)) {
    if (c.kind !== 'caption' || !c.target || !c.offset || d.doc.objects[c.id] !== c) continue;
    const was = doc.objects[c.target];
    const now = d.doc.objects[c.target];
    const before = was ? objectBounds(doc, was) : null;
    const after = now ? objectBounds(d.doc, now) : null;
    const own = objectBounds(doc, c);
    if (!before || !after || !own || (before.x === after.x && before.y === after.y && before.w === after.w && before.h === after.h)) continue;
    const cx = after.x + after.w / 2 + c.offset[0];
    d.push({ op: 'set', path: objectPath(c.id, 'x'), value: cx - own.w / 2 });
    d.push({ op: 'set', path: objectPath(c.id, 'y'), value: after.y + after.h + c.offset[1] });
  }
}

export function translateSelection(d: Draft, sel: Selection, dx: number, dy: number): void {
  if (dx === 0 && dy === 0) return;
  mapSelection(d, sel, (p) => [p[0] + dx, p[1] + dy]);
}

export function rotateSelection(d: Draft, sel: Selection, deg: number, centre?: Point): void {
  const r = selectionBounds(d.doc, sel);
  if (!r || deg % 360 === 0) return;
  const c = centre ?? rectCentre(r);
  mapSelection(d, sel, (p) => rotateAbout(p, c, deg), { rotate: deg });
}

export function flipSelection(d: Draft, sel: Selection, axis: 'h' | 'v', opts: { keepWedges?: boolean } = {}): void {
  const r = selectionBounds(d.doc, sel);
  if (!r) return;
  const c = rectCentre(r);
  mapSelection(d, sel, (p) => flipAbout(p, c, axis), { mirror: axis, invertWedges: !opts.keepWedges });
}

export type AlignHow = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';

function moveUnit(d: Draft, u: Unit, dx: number, dy: number): void {
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return;
  const sel: Selection = u.object
    ? { atoms: new Set(), bonds: new Set(), objects: new Set([u.object]) }
    : { atoms: new Set([...(u.atoms ?? [])].map((a) => `${u.frag}/${a}`)), bonds: new Set(), objects: new Set() };
  translateSelection(d, sel, dx, dy);
}

export function alignSelection(d: Draft, sel: Selection, how: AlignHow): void {
  const us = units(d.doc, sel);
  if (us.length < 2) return;
  const all = unionRect(us.map((u) => u.rect))!;
  for (const u of us) {
    let dx = 0;
    let dy = 0;
    if (how === 'left') dx = all.x - u.rect.x;
    else if (how === 'right') dx = all.x + all.w - (u.rect.x + u.rect.w);
    else if (how === 'centre') dx = all.x + all.w / 2 - u.ref[0];
    else if (how === 'top') dy = all.y - u.rect.y;
    else if (how === 'bottom') dy = all.y + all.h - (u.rect.y + u.rect.h);
    else dy = all.y + all.h / 2 - u.ref[1];
    moveUnit(d, u, dx, dy);
  }
}

export function distributeSelection(d: Draft, sel: Selection, axis: 'h' | 'v'): void {
  const i = axis === 'h' ? 0 : 1;
  const us = units(d.doc, sel).sort((a, b) => a.ref[i] - b.ref[i]);
  if (us.length < 3) return;
  const first = us[0].ref[i];
  const step = (us[us.length - 1].ref[i] - first) / (us.length - 1);
  us.forEach((u, k) => {
    const delta = first + step * k - u.ref[i];
    moveUnit(d, u, axis === 'h' ? delta : 0, axis === 'v' ? delta : 0);
  });
}

function run(ctx: ToolContext, label: string, fn: (d: Draft, sel: Selection) => void, coalesce?: string): boolean {
  const sel = ctx.selection();
  if (selectionEmpty(sel)) return false;
  const d = draftFor(ctx);
  fn(d, sel);
  return commitDraft(ctx, label, d, coalesce ? { coalesce } : undefined);
}

export const flipHorizontal = (ctx: ToolContext, opts: { keepWedges?: boolean } = {}): boolean =>
  run(ctx, 'Flip horizontal', (d, s) => flipSelection(d, s, 'h', opts));

export const flipVertical = (ctx: ToolContext, opts: { keepWedges?: boolean } = {}): boolean =>
  run(ctx, 'Flip vertical', (d, s) => flipSelection(d, s, 'v', opts));

export const rotate90 = (ctx: ToolContext, dir: 'left' | 'right'): boolean =>
  run(ctx, dir === 'left' ? 'Rotate 90 left' : 'Rotate 90 right', (d, s) => rotateSelection(d, s, dir === 'left' ? 90 : -90));

export const rotateBy = (ctx: ToolContext, deg: number): boolean => run(ctx, 'Rotate', (d, s) => rotateSelection(d, s, deg));

export const align = (ctx: ToolContext, how: AlignHow): boolean => run(ctx, 'Align', (d, s) => alignSelection(d, s, how));

export const distribute = (ctx: ToolContext, axis: 'h' | 'v'): boolean => run(ctx, 'Distribute', (d, s) => distributeSelection(d, s, axis));

export const nudge = (ctx: ToolContext, dx: number, dy: number): boolean =>
  run(ctx, 'Nudge', (d, s) => translateSelection(d, s, dx, dy), 'nudge');
