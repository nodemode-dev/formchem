import type { Anchor, ArrowObject, FormChemDocument, Fragment, Id } from '../../engine/model';
import { isFragment } from '../../engine/model';
import { add, dirOf, mid, mul, unit, type V } from './geom';
import type { ChemGeometry } from './objects';

export const ANCHOR_GAP = 0.15;

function fallbackPair(frag: Fragment, atom: Id, at: V, index: number, L: number): V {
  let sx = 0, sy = 0;
  for (const b of Object.values(frag.bonds)) {
    const other = b.a === atom ? b.b : b.b === atom ? b.a : null;
    const o = other ? frag.atoms[other] : undefined;
    if (!o) continue;
    const d = unit([o.x - at[0], o.y - at[1]]);
    sx += d[0];
    sy += d[1];
  }
  const away = Math.hypot(sx, sy) > 1e-6 ? Math.atan2(sy, -sx) : Math.PI / 2;
  const turn = [0, 1, -1, 2][index % 4] * (Math.PI / 2.5);
  return add(at, mul(dirOf(away + turn), 0.33 * L));
}

export function anchorPoint(anchor: Anchor, doc: FormChemDocument, chem: ChemGeometry): V | null {
  const frag = doc.objects[anchor.object];
  if (!isFragment(frag)) return null;
  const pos = (a: Id): V | null => chem.atomPos(anchor.object, a);
  if ('bond' in anchor) {
    const b = frag.bonds[anchor.bond];
    const p = b ? pos(b.a) : null, q = b ? pos(b.b) : null;
    return p && q ? mid(p, q) : null;
  }
  if ('between' in anchor) {
    const p = pos(anchor.between[0]), q = pos(anchor.between[1]);
    return p && q ? mid(p, q) : null;
  }
  const p = pos(anchor.atom);
  if (!p) return null;
  if (anchor.lone_pair === undefined) return p;
  return chem.lonePair(anchor.object, anchor.atom, anchor.lone_pair) ?? fallbackPair(frag, anchor.atom, p, anchor.lone_pair, chem.bondLength(anchor.object));
}

export interface ArrowEnds { tail: V; head: V; trimTail: number; trimHead: number }

export function arrowEnds(obj: ArrowObject, doc: FormChemDocument, chem: ChemGeometry): ArrowEnds {
  let tail: V = [obj.x1, obj.y1], head: V = [obj.x2, obj.y2];
  let trimTail = 0, trimHead = 0;
  const t = obj.anchors?.tail, h = obj.anchors?.head;
  const tp = t ? anchorPoint(t, doc, chem) : null;
  const hp = h ? anchorPoint(h, doc, chem) : null;
  if (t && tp) {
    tail = tp;
    trimTail = ANCHOR_GAP * chem.bondLength(t.object);
  }
  if (h && hp) {
    head = hp;
    trimHead = ANCHOR_GAP * chem.bondLength(h.object);
  }
  return { tail, head, trimTail, trimHead };
}

export function anchorDeps(obj: ArrowObject, doc: FormChemDocument): unknown[] {
  const out: unknown[] = [];
  for (const a of [obj.anchors?.tail, obj.anchors?.head]) if (a) out.push(doc.objects[a.object]);
  return out;
}
