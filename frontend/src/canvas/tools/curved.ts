import { isFragment, type Anchor, type ArrowObject, type FormChemDocument, type Fragment, type Id, type Point } from '../../engine/model';
import { add, dist, dot, lerp, mid, norm, scale, sub } from '../geom';
import type { Hit, Tool, ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor, moved, previewDraft } from './common';
import type { Draft } from './draft';
import { objectId } from './objects';

export type CurvedHead = 'full' | 'half';

export const CURVED_BEND = 90;
export const MAX_BEND = 345;
export const ANCHOR_GAP = 0.15;
const BETWEEN_REACH = 0.35;
const BETWEEN_SPAN = 3;
const SIDE_REACH = 3;

export interface ArrowEnd { at: Point; anchor?: Anchor }

export const leftOf = (tail: Point, head: Point): Point => {
  const d = norm(sub(head, tail));
  return [d[1], -d[0]];
};

export function arcMid(tail: Point, head: Point, bend: number): Point {
  const c = dist(tail, head);
  const m = mid(tail, head);
  if (!bend || c < 1e-9) return m;
  const s = (c / 2) * Math.tan((bend * Math.PI) / 720);
  return add(m, scale(leftOf(tail, head), s));
}

export function bendThrough(tail: Point, head: Point, p: Point): number {
  const c = dist(tail, head);
  if (c < 1e-9) return 0;
  const h = dot(sub(p, mid(tail, head)), leftOf(tail, head));
  const deg = (4 * Math.atan((2 * h) / c) * 180) / Math.PI;
  return Math.max(-MAX_BEND, Math.min(MAX_BEND, deg));
}

export function anchorPoint(doc: FormChemDocument, a: Anchor): Point | null {
  const f = doc.objects[a.object];
  if (!isFragment(f)) return null;
  if ('bond' in a) {
    const b = f.bonds[a.bond];
    const p = b && f.atoms[b.a];
    const q = b && f.atoms[b.b];
    return p && q ? mid([p.x, p.y], [q.x, q.y]) : null;
  }
  if ('between' in a) {
    const p = f.atoms[a.between[0]];
    const q = f.atoms[a.between[1]];
    return p && q ? mid([p.x, p.y], [q.x, q.y]) : null;
  }
  const at = f.atoms[a.atom];
  return at ? [at.x, at.y] : null;
}

const sameAnchor = (a?: Anchor, b?: Anchor): boolean => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

function betweenAnchor(frag: Fragment, p: Point, bond: number): ArrowEnd | null {
  const atoms = Object.values(frag.atoms);
  let best: ArrowEnd | null = null;
  let bestD = BETWEEN_REACH * bond;
  for (let i = 0; i < atoms.length; i++) {
    for (let j = i + 1; j < atoms.length; j++) {
      const a = atoms[i], b = atoms[j];
      const span = dist([a.x, a.y], [b.x, b.y]);
      if (span > BETWEEN_SPAN * bond || span < 0.5 * bond) continue;
      const m = mid([a.x, a.y], [b.x, b.y]);
      const d = dist(m, p);
      if (d < bestD) {
        bestD = d;
        best = { at: m, anchor: { object: frag.id, between: [a.id, b.id] } };
      }
    }
  }
  return best;
}

export function endAt(doc: FormChemDocument, page: Id, h: Hit, p: Point, bond: number, opts: { tail: boolean; atomOnly?: boolean }): ArrowEnd {
  if (h.kind === 'atom') {
    const f = doc.objects[h.frag];
    const a = isFragment(f) ? f.atoms[h.atom] : undefined;
    if (a) {
      const anchor: Anchor = opts.tail && !opts.atomOnly && (a.lone_pairs ?? 0) > 0 ? { object: h.frag, atom: a.id, lone_pair: 0 } : { object: h.frag, atom: a.id };
      return { at: [a.x, a.y], anchor };
    }
  }
  if (h.kind === 'bond') {
    const anchor: Anchor = { object: h.frag, bond: h.bond };
    const at = anchorPoint(doc, anchor);
    if (at) return { at, anchor };
  }
  if (!opts.tail && h.kind === 'none') {
    const pg = doc.pages.find((q) => q.id === page) ?? doc.pages[0];
    let best: ArrowEnd | null = null;
    for (const id of pg.order) {
      const f = doc.objects[id];
      if (!isFragment(f)) continue;
      const e = betweenAnchor(f, p, bond);
      if (e && (!best || dist(e.at, p) < dist(best.at, p))) best = e;
    }
    if (best) return best;
  }
  return { at: p };
}

function anchoredAtoms(a?: Anchor): Id[] {
  if (!a) return [];
  if ('atom' in a) return [a.atom];
  if ('between' in a) return [...a.between];
  return [];
}

export function defaultSide(doc: FormChemDocument, tail: ArrowEnd, head: ArrowEnd, bond: number): 1 | -1 {
  const m = mid(tail.at, head.at);
  const n = leftOf(tail.at, head.at);
  const skip = new Set([...anchoredAtoms(tail.anchor), ...anchoredAtoms(head.anchor)]);
  for (const a of [tail.anchor, head.anchor]) {
    if (a && 'bond' in a) {
      const f = doc.objects[a.object];
      const b = isFragment(f) ? f.bonds[a.bond] : undefined;
      if (b) { skip.add(b.a); skip.add(b.b); }
    }
  }
  let best: Point | null = null;
  let bestD = SIDE_REACH * bond;
  for (const o of Object.values(doc.objects)) {
    if (!isFragment(o)) continue;
    for (const a of Object.values(o.atoms)) {
      if (skip.has(a.id)) continue;
      const d = dist([a.x, a.y], m);
      if (d < bestD) { bestD = d; best = [a.x, a.y]; }
    }
  }
  return best && dot(sub(best, m), n) > 0 ? -1 : 1;
}

export function curvedArrow(id: Id, head: CurvedHead, tail: ArrowEnd, tip: ArrowEnd, bend: number, bond: number, barbRight = false): ArrowObject {
  const gap = ANCHOR_GAP * bond;
  const span = dist(tail.at, tip.at);
  const k = span > 3 * gap ? gap / span : 0;
  const t = tail.anchor ? lerp(tail.at, tip.at, k) : tail.at;
  const h = tip.anchor ? lerp(tip.at, tail.at, k) : tip.at;
  const o: ArrowObject = {
    id,
    kind: 'arrow',
    type: head === 'full' ? 'curved' : 'fishhook',
    x1: t[0], y1: t[1], x2: h[0], y2: h[1],
    bend,
    head: head === 'full' ? 'full' : barbRight ? 'half_right' : 'half_left',
    tail: 'none',
  };
  if (tail.anchor || tip.anchor) {
    o.anchors = {};
    if (tail.anchor) o.anchors.tail = tail.anchor;
    if (tip.anchor) o.anchors.head = tip.anchor;
  }
  return o;
}

export class CurvedArrowTool implements Tool {
  readonly cursor = 'crosshair';
  private start: { p: ToolPointer; end: ArrowEnd } | null = null;
  private oid: Id = '';

  constructor(readonly id: string, readonly head: CurvedHead) {}

  deactivate(ctx: ToolContext): void {
    this.cancel(ctx);
  }

  down(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    const doc = ctx.client.doc;
    this.start = { p, end: endAt(doc, ctx.page(), p.hit, p.doc, ctx.style().bond_length, { tail: true, atomOnly: p.mod }) };
    this.oid = objectId();
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    if (!s) {
      ctx.setHover(p.hit);
      return;
    }
    ctx.setHover(p.hit);
    if (!moved(s.p, p)) return;
    previewDraft(ctx, this.draft(ctx, p));
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    if (!s) return;
    if (!moved(s.p, p)) {
      this.cancel(ctx);
      return;
    }
    const d = this.draft(ctx, p);
    this.start = null;
    if (!d) {
      ctx.client.preview(null);
      return;
    }
    commitDraft(ctx, this.head === 'full' ? 'Add electron-pushing arrow' : 'Add fishhook arrow', d);
  }

  key(ctx: ToolContext, e: KeyboardEvent): boolean {
    if (e.key === 'Escape' && this.start) {
      this.cancel(ctx);
      return true;
    }
    return false;
  }

  private draft(ctx: ToolContext, p: ToolPointer): Draft | null {
    const s = this.start;
    if (!s) return null;
    const bond = ctx.style().bond_length;
    const doc = ctx.client.doc;
    let tip = endAt(doc, ctx.page(), ctx.hitTest(p.doc, { near: true }), p.doc, bond, { tail: false });
    if (sameAnchor(tip.anchor, s.end.anchor)) tip = { at: p.doc };
    if (dist(s.end.at, tip.at) < 1) return null;
    const side = defaultSide(doc, s.end, tip, bond) * (p.alt ? -1 : 1);
    const d = draftFor(ctx, [s.end.anchor?.object ?? '', tip.anchor?.object ?? ''].filter(Boolean));
    d.addObject(curvedArrow(this.oid, this.head, s.end, tip, side * CURVED_BEND, bond, p.shift));
    return d;
  }

  private cancel(ctx: ToolContext): void {
    if (this.start) ctx.client.preview(null);
    this.start = null;
  }
}
