import type { FormChemDocument, Id, ImageObject } from '../../engine/model';
import { signedUrl } from '../../io/signed-url';
import { fmt } from './geom';
import type { MediaRef, ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import { label, rotatedBox, rotation } from './paint';
import type { Attrs, NodeSpec } from './svg';

export type MediaUrl = (doc: FormChemDocument, media: Id) => string;

const engineMediaUrl: MediaUrl = (doc, media) => `/api/documents/${encodeURIComponent(doc.id)}/media/${encodeURIComponent(media)}`;

type LoadState = 'loading' | 'ok' | 'error';

export class MediaCache {
  private state = new Map<string, LoadState>();
  private listeners = new Set<() => void>();
  private resolve: MediaUrl = engineMediaUrl;
  epoch = 0;

  setUrl(fn: MediaUrl | null): void {
    this.resolve = fn ?? engineMediaUrl;
    this.state.clear();
    this.bump();
  }

  url(doc: FormChemDocument, media: Id): string {
    return this.resolve(doc, media);
  }

  ref(doc: FormChemDocument, media: Id): MediaRef {
    const url = this.resolve(doc, media);
    let s = this.state.get(url);
    if (!s) {
      s = 'loading';
      this.state.set(url, s);
      this.load(url);
    }
    return { href: s === 'ok' ? signedUrl(url) : null, failed: s === 'error' };
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private load(url: string): void {
    if (typeof Image === 'undefined') {
      this.state.set(url, 'error');
      return;
    }
    const img = new Image();
    img.onload = () => this.settle(url, 'ok');
    img.onerror = () => this.settle(url, 'error');
    img.src = signedUrl(url);
  }

  private settle(url: string, s: LoadState): void {
    if (this.state.get(url) !== 'loading') return;
    this.state.set(url, s);
    this.bump();
  }

  private bump(): void {
    this.epoch++;
    for (const fn of this.listeners) fn();
  }
}

export const mediaCache = new MediaCache();

export const setMediaUrl = (fn: MediaUrl | null): void => mediaCache.setUrl(fn);

function placeholder(obj: ImageObject, ctx: ObjectCtx, failed: boolean): NodeSpec[] {
  const { x, y, w, h } = obj;
  const c = ctx.colour;
  const a: Attrs = { fill: 'none', stroke: c, 'stroke-opacity': '0.35', 'stroke-width': fmt(ctx.style.line_width), class: 'fc-ln fc-image-missing' };
  const out: NodeSpec[] = [
    { tag: 'rect', a: { ...a, x: fmt(x), y: fmt(y), width: fmt(w), height: fmt(h), 'stroke-dasharray': `${fmt(3)} ${fmt(2)}` } },
    { tag: 'path', a: { ...a, d: `M${fmt(x)} ${fmt(y)}L${fmt(x + w)} ${fmt(y + h)}M${fmt(x + w)} ${fmt(y)}L${fmt(x)} ${fmt(y + h)}` } },
  ];
  const name = ctx.doc.media?.[obj.media]?.name;
  if (failed && name && w > 20 && h > 12) {
    const font = ctx.style.caption_font;
    const lab = label(name, [x + w / 2, y + h / 2 + font.size * 0.3], font, Math.min(font.size, h / 3), c, 'middle');
    lab.spec.a['fill-opacity'] = '0.6';
    out.push(lab.spec);
  }
  return out;
}

function imageView(obj: ImageObject, ctx: ObjectCtx): ObjectView {
  const { x, y, w, h } = obj;
  const ref = ctx.media(obj.media);
  const specs: NodeSpec[] = [];
  if (ref.href) {
    const cr = obj.crop ?? { l: 0, t: 0, r: 0, b: 0 };
    const fw = Math.max(0.01, 1 - cr.l - cr.r), fh = Math.max(0.01, 1 - cr.t - cr.b);
    const W = w / fw, H = h / fh;
    const a: Attrs = { href: ref.href, x: fmt(x - cr.l * W), y: fmt(y - cr.t * H), width: fmt(W), height: fmt(H), preserveAspectRatio: 'none' };
    const cropped = cr.l || cr.t || cr.r || cr.b;
    if (cropped) {
      const id = `fc-clip-${obj.id}`;
      specs.push({ tag: 'clipPath', a: { id }, kids: [{ tag: 'rect', a: { x: fmt(x), y: fmt(y), width: fmt(w), height: fmt(h) } }] });
      a['clip-path'] = `url(#${id})`;
    }
    specs.push({ tag: 'image', a });
  } else {
    specs.push(...placeholder(obj, ctx, ref.failed));
  }
  const g: Attrs = {};
  const tf = rotation(obj.rot, x + w / 2, y + h / 2);
  if (tf) g.transform = tf;
  if (obj.opacity !== undefined && obj.opacity < 1) g.opacity = fmt(Math.max(0, obj.opacity));
  return { specs: Object.keys(g).length ? [{ tag: 'g', a: g, kids: specs }] : specs, box: rotatedBox({ x, y, w, h }, obj.rot) };
}

function imageDeps(obj: ImageObject, doc: FormChemDocument): unknown[] {
  return [doc.id, doc.media?.[obj.media], mediaCache.epoch];
}

export const imageKind: ObjectKindDef<'image'> = { view: imageView, deps: imageDeps };
