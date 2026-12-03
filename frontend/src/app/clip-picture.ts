import type { RenderDisplay } from '../canvas/types';
import type { Derived, FormChemDocument } from '../engine/model';
import { readClip } from './clip-data';

export interface Picture { svg: string; width: number; height: number; box: { x: number; y: number; w: number; h: number } }
interface PictureOptions {
  scale: number;
  margin: number;
  background: 'transparent' | 'white';
  embedSource: boolean;
  fonts: 'subset' | 'full' | 'none';
  display?: RenderDisplay;
}
interface PictureModule {
  pictureSvg(doc: FormChemDocument, derived: Derived | null, opts: PictureOptions): Promise<Picture>;
  picturePng(pic: Picture, dpi: number, background: 'transparent' | 'white', source: FormChemDocument | null): Promise<Uint8Array>;
}
interface SourceModule {
  extractSource(data: Blob | Uint8Array | string): Promise<{ doc: FormChemDocument } | null>;
}

const kits = import.meta.glob(['./picture.ts', './embedded-source.ts']);

async function load<T>(path: string): Promise<T | null> {
  const get = kits[path];
  if (!get) return null;
  try { return (await get()) as T; } catch { return null; }
}

export const PNG_DPI = 192;

export async function picturesAvailable(): Promise<boolean> {
  return !!(await load<PictureModule>('./picture.ts'));
}

export async function clipSvg(doc: FormChemDocument, derived: Derived | null, display?: RenderDisplay): Promise<string | null> {
  const kit = await load<PictureModule>('./picture.ts');
  if (!kit) return null;
  const pic = await kit.pictureSvg(doc, derived, { scale: 1, margin: 4, background: 'transparent', embedSource: true, fonts: 'subset', ...(display ? { display } : {}) });
  return pic.svg;
}

export async function clipPng(doc: FormChemDocument, derived: Derived | null, display?: RenderDisplay): Promise<Blob | null> {
  const kit = await load<PictureModule>('./picture.ts');
  if (!kit) return null;
  const pic = await kit.pictureSvg(doc, derived, { scale: 1, margin: 4, background: 'transparent', embedSource: false, fonts: 'full', ...(display ? { display } : {}) });
  const bytes = await kit.picturePng(pic, PNG_DPI, 'transparent', doc);
  return new Blob([bytes as BlobPart], { type: 'image/png' });
}

export async function sourceOfPicture(data: Blob | string): Promise<FormChemDocument | null> {
  const kit = await load<SourceModule>('./embedded-source.ts');
  if (kit) {
    const found = await kit.extractSource(data).catch(() => null);
    const doc = found?.doc ? readClip(JSON.stringify(found.doc)) : null;
    if (doc && doc.pages.some((p) => p.order.length)) return doc;
  }
  return null;
}
