import { docUrl } from '../../engine/client';
import type { Id, ImageObject, Media, Point } from '../../engine/model';
import { t } from '../../i18n';
import { upload } from '../../io/api';
import { toast } from '../../ui/toast';
import type { Rect } from '../geom';
import type { Tool, ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor, moved } from './common';
import { boxFrom, ensureMediaMap, objectId } from './objects';

export interface MediaUpload { id: Id; media: Media }
export type MediaUploader = (doc: Id, file: File) => Promise<MediaUpload>;

export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml';
export const IMAGE_MAX_PT = 240;
const PX_PT = 72 / 96;

export const mediaUrl = (doc: Id): string => docUrl(doc, 'media');

export const engineMediaUploader: MediaUploader = (doc, file) => upload<MediaUpload>(mediaUrl(doc), [file], 'file');

let uploader: MediaUploader = engineMediaUploader;

export function setMediaUploader(fn: MediaUploader): void {
  uploader = fn;
}

export const uploadMedia = (doc: Id, file: File): Promise<MediaUpload> => uploader(doc, file);

export function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = IMAGE_ACCEPT;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

export async function naturalSize(file: File): Promise<{ w: number; h: number } | null> {
  try {
    const bmp = await createImageBitmap(file);
    const out = { w: bmp.width, h: bmp.height };
    bmp.close();
    return out.w > 0 && out.h > 0 ? out : null;
  } catch {
    return null;
  }
}

export function imageBox(at: Point, px: { w: number; h: number } | null, drawn: Rect | null): Rect {
  const w0 = (px?.w ?? 400) * PX_PT;
  const h0 = (px?.h ?? 300) * PX_PT;
  if (drawn) {
    const k = Math.min(drawn.w / w0, drawn.h / h0);
    return { x: drawn.x, y: drawn.y, w: w0 * k, h: h0 * k };
  }
  const k = Math.min(1, IMAGE_MAX_PT / Math.max(w0, h0));
  return { x: at[0], y: at[1], w: w0 * k, h: h0 * k };
}

export async function placeImage(ctx: ToolContext, at: Point, drawn: Rect | null, file?: File | null): Promise<Id | null> {
  const chosen = file ?? (await pickImage());
  if (!chosen) return null;
  const client = ctx.client;
  const doc = client.id;
  try {
    const [px, sent] = await Promise.all([naturalSize(chosen), uploadMedia(doc, chosen)]);
    if (ctx.client.id !== doc) return null;
    const media: Media = { ...sent.media };
    if (px && media.w === undefined) { media.w = px.w; media.h = px.h; }
    const d = draftFor(ctx);
    ensureMediaMap(d);
    d.push({ op: 'set', path: ['media', sent.id], value: media });
    const r = imageBox(at, px, drawn);
    const o: ImageObject = { id: objectId(), kind: 'image', media: sent.id, x: r.x, y: r.y, w: r.w, h: r.h };
    d.addObject(o);
    return commitDraft(ctx, 'Add image', d) ? o.id : null;
  } catch (e) {
    toast(`${t('Could not add the image')}: ${t(e instanceof Error ? e.message : String(e))}`, 'error');
    return null;
  }
}

export class ImageTool implements Tool {
  readonly cursor = 'crosshair';
  private start: ToolPointer | null = null;

  constructor(readonly id: string) {}

  deactivate(ctx: ToolContext): void {
    if (this.start) ctx.band?.(null);
    this.start = null;
  }

  down(_ctx: ToolContext, p: ToolPointer): void {
    if (p.button === 0) this.start = p;
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    if (!s) {
      ctx.setHover(p.hit);
      return;
    }
    if (moved(s, p)) ctx.band?.({ kind: 'rect', a: s.doc, b: p.doc });
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    this.start = null;
    if (!s) return;
    ctx.band?.(null);
    const drawn = moved(s, p) ? boxFrom(s.doc, p.doc) : null;
    void placeImage(ctx, s.doc, drawn);
  }

  key(ctx: ToolContext, e: KeyboardEvent): boolean {
    if (e.key === 'Escape' && this.start) {
      this.deactivate(ctx);
      return true;
    }
    return false;
  }
}
