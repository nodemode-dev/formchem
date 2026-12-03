import { isFragment, newId, type Bounds, type DocObject, type FormChemDocument, type Fragment, type Id, type Point } from '../../engine/model';
import { angleFrom, dist, polar, snapAngle, type Rect } from '../geom';
import { snapPoint } from '../grid';
import type { Hit, Tool, ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor, moved, objectBounds, previewDraft, topLevelObjects } from './common';
import type { Draft } from './draft';

export const SNAP_STEP = 15;
export const MIN_BOX = 2;

export const objectId = (): Id => newId('o');
export const itemId = (): Id => newId('l');

export const clicks = (p: ToolPointer): number => (p as ToolPointer & { clicks?: number }).clicks ?? 1;

export function snapEnd(from: Point, to: Point, step = SNAP_STEP): Point {
  const l = dist(from, to);
  if (l < 1e-9) return to;
  return polar(from, snapAngle(angleFrom(from, to), step), l);
}

export function boxFrom(a: Point, b: Point, opts: { square?: boolean; centre?: boolean } = {}): Rect {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  if (opts.square) {
    const s = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * s;
    dy = Math.sign(dy || 1) * s;
  }
  if (opts.centre) {
    const w = Math.max(MIN_BOX, 2 * Math.abs(dx));
    const h = Math.max(MIN_BOX, 2 * Math.abs(dy));
    return { x: a[0] - w / 2, y: a[1] - h / 2, w, h };
  }
  return { x: Math.min(a[0], a[0] + dx), y: Math.min(a[1], a[1] + dy), w: Math.max(MIN_BOX, Math.abs(dx)), h: Math.max(MIN_BOX, Math.abs(dy)) };
}

const snapped = (ctx: ToolContext, q: ToolPointer, free: boolean): ToolPointer => ({ ...q, doc: snapPoint(ctx, q.doc, free) });

export const boxAround =(c: Point, w: number, h: number): Rect => ({ x: c[0] - w / 2, y: c[1] - h / 2, w, h });

export const inflateRect = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });

export function fragmentBox(frag: Fragment): Bounds | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of Object.values(frag.atoms)) {
    x0 = Math.min(x0, a.x); y0 = Math.min(y0, a.y); x1 = Math.max(x1, a.x); y1 = Math.max(y1, a.y);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function fragmentOfHit(doc: FormChemDocument, h: Hit): Fragment | null {
  if (h.kind === 'atom' || h.kind === 'bond') {
    const f = doc.objects[h.frag];
    return isFragment(f) ? f : null;
  }
  if (h.kind === 'object') {
    const f = doc.objects[h.object];
    return isFragment(f) ? f : null;
  }
  return null;
}

export function fragmentAt(doc: FormChemDocument, page: Id, p: Point, pad: number): Fragment | null {
  let best: Fragment | null = null;
  let bestArea = Infinity;
  for (const id of topLevelObjects(doc, page)) {
    const o = doc.objects[id];
    if (!isFragment(o) || o.hidden || o.locked) continue;
    const b = fragmentBox(o);
    if (!b) continue;
    const r = inflateRect(b, pad);
    if (p[0] < r.x || p[0] > r.x + r.w || p[1] < r.y || p[1] > r.y + r.h) continue;
    const area = r.w * r.h;
    if (area < bestArea) { bestArea = area; best = o; }
  }
  return best;
}

export function parentGroups(doc: FormChemDocument): Map<Id, Id> {
  const out = new Map<Id, Id>();
  for (const o of Object.values(doc.objects)) if (o.kind === 'group') for (const c of o.children) out.set(c, o.id);
  return out;
}

export function outermostGroup(doc: FormChemDocument, id: Id): Id | null {
  const parent = parentGroups(doc);
  let top = id;
  let found: Id | null = null;
  const seen = new Set<Id>();
  while (parent.has(top) && !seen.has(top)) {
    seen.add(top);
    top = parent.get(top)!;
    found = top;
  }
  return found;
}

export function groupHit(doc: FormChemDocument, h: Hit): Hit {
  const id = h.kind === 'atom' || h.kind === 'bond' ? h.frag : h.kind === 'object' ? h.object : null;
  if (!id || h.kind === 'none') return h;
  const g = outermostGroup(doc, id);
  return g ? { kind: 'object', object: g, d: h.d } : h;
}

export function boundsOf(doc: FormChemDocument, id: Id): Rect | null {
  const o = doc.objects[id];
  return o ? objectBounds(doc, o) : null;
}

export function addObjects(d: Draft, ...objs: DocObject[]): void {
  for (const o of objs) d.addObject(o);
}

export function ensureMediaMap(d: Draft): void {
  if (!d.doc.media) d.push({ op: 'set', path: ['media'], value: {} });
}

export abstract class BoxTool implements Tool {
  readonly cursor: string = 'crosshair';
  protected start: ToolPointer | null = null;
  protected oid: Id = '';

  constructor(readonly id: string, protected readonly label: string) {}

  protected abstract build(ctx: ToolContext, d: Draft, r: Rect, p: ToolPointer, dragged: boolean): boolean;

  protected abstract clickBox(ctx: ToolContext, at: Point): Rect;

  protected click(_ctx: ToolContext, _p: ToolPointer): boolean {
    return false;
  }

  deactivate(ctx: ToolContext): void {
    this.cancel(ctx);
  }

  down(_ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    this.start = p;
    this.oid = objectId();
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    if (!s) {
      ctx.setHover(p.hit);
      return;
    }
    if (!moved(s, p)) return;
    const d = draftFor(ctx);
    previewDraft(ctx, this.build(ctx, d, this.rect(snapped(ctx, s, p.alt), snapped(ctx, p, p.alt)), p, true) ? d : null);
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    this.start = null;
    if (!s) return;
    const dragged = moved(s, p);
    if (!dragged && this.click(ctx, s)) {
      ctx.client.preview(null);
      return;
    }
    const d = draftFor(ctx);
    const r = dragged ? this.rect(snapped(ctx, s, p.alt), snapped(ctx, p, p.alt)) : this.clickBox(ctx, snapPoint(ctx, s.doc, p.alt));
    if (!this.build(ctx, d, r, p, dragged)) {
      ctx.client.preview(null);
      return;
    }
    commitDraft(ctx, this.label, d);
  }

  key(ctx: ToolContext, e: KeyboardEvent): boolean {
    if (e.key === 'Escape' && this.start) {
      this.cancel(ctx);
      return true;
    }
    return false;
  }

  protected rect(s: ToolPointer, p: ToolPointer): Rect {
    return boxFrom(s.doc, p.doc, { square: p.shift, centre: p.alt });
  }

  protected cancel(ctx: ToolContext): void {
    if (this.start) ctx.client.preview(null);
    this.start = null;
  }
}
