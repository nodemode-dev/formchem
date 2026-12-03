import type { DocObject, FormChemDocument, Id } from '../../engine/model';
import { fragmentBounds } from '../../engine/model';
import type { Box } from './geom';
import { docCtx, objectView } from './objects';

const MAX_DEPTH = 32;
const cache = new WeakMap<DocObject, { doc: FormChemDocument; box: Box | null }>();

export function objectBox(obj: DocObject, doc: FormChemDocument, depth = 0): Box | null {
  if (obj.kind === 'fragment') return fragmentBounds(obj);
  const hit = cache.get(obj);
  if (hit && hit.doc === doc) return hit.box;
  const boxOf = (id: Id): Box | null => {
    const o = doc.objects[id];
    return o && depth < MAX_DEPTH ? objectBox(o, doc, depth + 1) : null;
  };
  const box = objectView(obj, docCtx(doc, obj, boxOf))?.box ?? null;
  cache.set(obj, { doc, box });
  return box;
}

export function objectBoxById(doc: FormChemDocument, id: Id): Box | null {
  const o = doc.objects[id];
  return o ? objectBox(o, doc) : null;
}
