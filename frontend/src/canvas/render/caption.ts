import type { CaptionObject, FormChemDocument, TextFields, TextObject } from '../../engine/model';
import type { Box } from './geom';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import { textView } from './text';

export function captionAt(obj: CaptionObject, target: Box | null, width: number): { x: number; y: number } {
  if (!obj.target || !obj.offset || !target) return { x: obj.x, y: obj.y };
  const top = target.y + target.h + obj.offset[1];
  const cx = target.x + target.w / 2 + obj.offset[0];
  return { x: cx - width / 2, y: top };
}

export function placedCaption(obj: CaptionObject, ctx: ObjectCtx): TextFields {
  if (!obj.target || !obj.offset) return obj;
  const target = ctx.boxOf(obj.target);
  if (!target) return obj;
  const w = textView(obj, ctx.style, ctx.colour).box.w;
  return { ...obj, ...captionAt(obj, target, w) };
}

const textKindView = (obj: TextObject, ctx: ObjectCtx): ObjectView => textView(obj, ctx.style, ctx.colour);

function captionView(obj: CaptionObject, ctx: ObjectCtx): ObjectView {
  return textView(placedCaption(obj, ctx), ctx.style, ctx.colour);
}

function captionDeps(obj: CaptionObject, doc: FormChemDocument): unknown[] {
  if (!obj.target) return [];
  const t = doc.objects[obj.target];
  return t?.kind === 'group' ? [t, ...t.children.map((id) => doc.objects[id])] : [t];
}

export const textKind: ObjectKindDef<'text'> = { view: textKindView };
export const captionKind: ObjectKindDef<'caption'> = { view: captionView, deps: captionDeps };
