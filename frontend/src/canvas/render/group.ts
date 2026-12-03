import type { FormChemDocument, GroupObject } from '../../engine/model';
import { union, type Box } from './geom';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';

function groupView(obj: GroupObject, ctx: ObjectCtx): ObjectView {
  const boxes: Box[] = [];
  for (const id of obj.children) {
    const b = ctx.boxOf(id);
    if (b) boxes.push(b);
  }
  return { specs: [], box: union(boxes) };
}

function groupDeps(obj: GroupObject, doc: FormChemDocument): unknown[] {
  return obj.children.map((id) => doc.objects[id]);
}

export const groupKind: ObjectKindDef<'group'> = { view: groupView, deps: groupDeps };
