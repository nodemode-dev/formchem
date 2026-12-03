import { isFragment, type BracketObject, type FormChemDocument, type Id, type Point } from '../../engine/model';
import { objectPath } from '../../engine/ops';
import { inRect, type Rect } from '../geom';
import type { ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor, topLevelObjects } from './common';
import type { Draft } from './draft';
import { BoxTool, boxAround, clicks, fragmentBox, fragmentOfHit, inflateRect } from './objects';

export type BracketShape = BracketObject['shape'];

export const BRACKET_PAD = 0.4;
export const BRACKET_CLICK_BONDS = 3;
export const REPEAT_LABEL = 'n';

export interface Enclosed { fragment: Id; atoms: Id[]; crossing: number }

export function enclosed(doc: FormChemDocument, page: Id, r: Rect): Enclosed | null {
  let found: Enclosed | null = null;
  for (const id of topLevelObjects(doc, page)) {
    const f = doc.objects[id];
    if (!isFragment(f)) continue;
    const inside = new Set(Object.values(f.atoms).filter((a) => inRect([a.x, a.y], r)).map((a) => a.id));
    if (!inside.size) continue;
    if (found) return null;
    let crossing = 0;
    for (const b of Object.values(f.bonds)) if (inside.has(b.a) !== inside.has(b.b)) crossing += 1;
    found = { fragment: f.id, atoms: [...inside], crossing };
  }
  return found;
}

export function bracketObject(id: Id, shape: BracketShape, r: Rect, inside: Enclosed | null): BracketObject {
  const o: BracketObject = { id, kind: 'bracket', shape, sides: 'both', x: r.x, y: r.y, w: r.w, h: r.h };
  if (inside) {
    o.fragment = inside.fragment;
    o.atoms = inside.atoms;
    if (inside.crossing === 2) {
      o.semantic = 'sru';
      o.label = REPEAT_LABEL;
    }
  }
  return o;
}

export function editBracketLabel(ctx: ToolContext, oid: Id): boolean {
  const o = ctx.client.doc.objects[oid];
  if (!o || o.kind !== 'bracket') return false;
  const before = o.label ?? '';
  ctx.editText([o.x + o.w, o.y + o.h], before, (text) => {
    if (text === null) return;
    const value = text.trim();
    if (value === before) return;
    const d = draftFor(ctx, [oid]);
    if (d.doc.objects[oid]?.kind !== 'bracket') return;
    d.push(value ? { op: 'set', path: objectPath(oid, 'label'), value } : { op: 'set', path: objectPath(oid, 'label') });
    commitDraft(ctx, 'Set bracket label', d);
  });
  return true;
}

export class BracketTool extends BoxTool {
  constructor(id: string, readonly shape: BracketShape) {
    super(id, 'Add bracket');
  }

  protected click(ctx: ToolContext, p: ToolPointer): boolean {
    const h = p.hit;
    if (h.kind === 'object' && ctx.client.doc.objects[h.object]?.kind === 'bracket') {
      if (clicks(p) >= 2) editBracketLabel(ctx, h.object);
      return true;
    }
    const f = fragmentOfHit(ctx.client.doc, h);
    if (!f) return false;
    const b = fragmentBox(f);
    if (!b) return false;
    const r = inflateRect(b, BRACKET_PAD * ctx.style().bond_length);
    const d = draftFor(ctx, [f.id]);
    d.addObject(bracketObject(this.oid, this.shape, r, { fragment: f.id, atoms: Object.keys(f.atoms), crossing: 0 }));
    commitDraft(ctx, this.label, d);
    return true;
  }

  protected clickBox(ctx: ToolContext, at: Point): Rect {
    const s = ctx.style().bond_length * BRACKET_CLICK_BONDS;
    return boxAround(at, s, s);
  }

  protected build(_ctx: ToolContext, d: Draft, r: Rect, _p: ToolPointer, dragged: boolean): boolean {
    d.addObject(bracketObject(this.oid, this.shape, r, dragged ? enclosed(d.doc, d.page, r) : null));
    return true;
  }
}
