import type { FormChemDocument, Id, Model3dObject } from '../../engine/model';
import { fmt } from './geom';
import { mediaCache } from './image';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import { label } from './paint';
import type { Attrs, NodeSpec } from './svg';

const shown = new Map<Id, string>();

function snapshotHref(obj: Model3dObject, ctx: ObjectCtx): string | null {
  if (obj.snapshot) {
    const ref = ctx.media(obj.snapshot);
    if (ref.href) {
      shown.set(obj.id, ref.href);
      return ref.href;
    }
    if (!ref.failed) return shown.get(obj.id) ?? null;
  }
  return null;
}

function placeholder(obj: Model3dObject, ctx: ObjectCtx): NodeSpec[] {
  const { x, y, w, h } = obj;
  const c = ctx.colour;
  const lw = fmt(ctx.style.line_width);
  const a: Attrs = { fill: 'none', stroke: c, 'stroke-opacity': '0.4', 'stroke-width': lw, class: 'fc-ln fc-model3d-empty' };
  const s = Math.min(w, h) * 0.22;
  const cx = x + w / 2, cy = y + h / 2 - (h > 40 ? s * 0.35 : 0);
  const k = (dx: number, dy: number): string => `${fmt(cx + dx * s)} ${fmt(cy + dy * s)}`;
  const cube = `M${k(0, -1)}L${k(0.87, -0.5)}L${k(0.87, 0.5)}L${k(0, 1)}L${k(-0.87, 0.5)}L${k(-0.87, -0.5)}Z M${k(0, 0)}L${k(0, 1)} M${k(0, 0)}L${k(-0.87, -0.5)} M${k(0, 0)}L${k(0.87, -0.5)}`;
  const out: NodeSpec[] = [
    { tag: 'rect', a: { ...a, x: fmt(x), y: fmt(y), width: fmt(w), height: fmt(h), 'stroke-dasharray': `${fmt(3)} ${fmt(2)}` } },
    { tag: 'path', a: { ...a, d: cube, 'stroke-linejoin': 'round' } },
  ];
  if (h > 40 && w > 40) {
    const font = ctx.style.caption_font;
    const size = Math.min(font.size, h / 8);
    const lab = label('3D', [cx, cy + s + size * 1.4], font, size, c, 'middle');
    lab.spec.a['fill-opacity'] = '0.55';
    out.push(lab.spec);
  }
  return out;
}

function model3dView(obj: Model3dObject, ctx: ObjectCtx): ObjectView {
  const { x, y, w, h } = obj;
  const href = snapshotHref(obj, ctx);
  const specs: NodeSpec[] = href
    ? [{ tag: 'image', a: { href, x: fmt(x), y: fmt(y), width: fmt(w), height: fmt(h), preserveAspectRatio: 'xMidYMid meet', class: 'fc-model3d-snapshot' } }]
    : placeholder(obj, ctx);
  return { specs, box: { x, y, w, h } };
}

function model3dDeps(obj: Model3dObject, doc: FormChemDocument): unknown[] {
  return [doc.id, obj.snapshot ? doc.media?.[obj.snapshot] : null, mediaCache.epoch];
}

export const model3dKind: ObjectKindDef<'model3d'> = { view: model3dView, deps: model3dDeps };
