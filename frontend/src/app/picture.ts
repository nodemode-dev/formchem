import { mediaCache } from '../canvas/render/image';
import { preloadSpectrum } from '../canvas/render/spectrum';
import { createRenderer } from '../canvas/render';
import { union, type Box } from '../canvas/render/geom';
import { EMPTY_SELECTION } from '../canvas/selection';
import type { RenderDisplay } from '../canvas/types';
import { resolveStyle, type Derived, type FormChemDocument, type Id, type SpectrumObject } from '../engine/model';
import { t } from '../i18n';
import { post } from '../io/api';
import type { ExportChoice, PictureFormat } from '../ui/export-dialog';
import { furnitureOf, furnitureSvg, type Furniture } from '../ui/page-furniture';
import { embedInPng, embedInSvg, sourceText } from './embedded-source';
import { encodeMonoPng, encodeTiff, jpegWithDensity, thresholdInPlace, type Pixels } from './picture-raster';
import { toBase64 } from './save-file';

export type PictureBackground = 'transparent' | 'white';

export interface PictureOptions {
  scale: number;
  margin: number;
  background: PictureBackground;
  embedSource: boolean;
  fonts: 'subset' | 'full' | 'none';
  crop?: boolean;
  display?: RenderDisplay;
  furniture?: Furniture;
}

export interface Picture { svg: string; width: number; height: number; box: Box; warnings: string[] }

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const CONTENT_LAYERS = ['objects', 'bonds', 'atoms', 'text', 'stereo'];
const MAX_SIDE = 16384;
const MAX_AREA = 120_000_000;
const MEDIA_WAIT = 6000;
const FONT_FILES: Record<string, string> = {
  'Arimo|0|0': 'Arimo-VariableFont_wght.ttf',
  'Arimo|1|0': 'Arimo-VariableFont_wght.ttf',
  'Arimo|0|1': 'Arimo-Italic-VariableFont_wght.ttf',
  'Arimo|1|1': 'Arimo-Italic-VariableFont_wght.ttf',
  'Tinos|0|0': 'Tinos-Regular.ttf',
  'Tinos|1|0': 'Tinos-Bold.ttf',
  'Tinos|0|1': 'Tinos-Italic.ttf',
  'Tinos|1|1': 'Tinos-BoldItalic.ttf',
};
const CLASS_ATTRS: Record<string, Record<string, string>> = {
  'fc-mk-group': { 'font-weight': '600' },
  'fc-mk-flag': { 'font-weight': '600' },
  'fc-mk-query': { 'font-weight': '500' },
  'fc-mk-qbond': { 'font-weight': '500' },
  'fc-mk-rgdef': { 'font-weight': '500' },
  'fc-mk-rglabel': { 'font-weight': '500' },
  'fc-map': { 'fill-opacity': '0.85' },
};
const NO_WARNINGS = { valenceWarnings: false };

const fmt = (v: number): string => String(Math.round(v * 1000) / 1000);
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function bundled(familyList: string | null): string | null {
  for (const raw of (familyList ?? '').split(',')) {
    const name = raw.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
    if (['arimo', 'arial', 'helvetica', 'helvetica neue', 'sans-serif'].includes(name)) return 'Arimo';
    if (['tinos', 'times', 'times new roman', 'serif'].includes(name)) return 'Tinos';
    if (name) return null;
  }
  return null;
}

const isBold = (w: string | null): boolean => !!w && (w === 'bold' || w === 'bolder' || Number(w) >= 600);

async function fontsReady(): Promise<void> {
  const set = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!set) return;
  await Promise.all(['10px "Arimo"', 'bold 10px "Arimo"', 'italic 10px "Arimo"', 'bold italic 10px "Arimo"', '10px "Tinos"', 'bold 10px "Tinos"', 'italic 10px "Tinos"', 'bold italic 10px "Tinos"']
    .map((f) => set.load(f).catch(() => [])));
  await set.ready;
}

async function mediaReady(doc: FormChemDocument): Promise<void> {
  const media = Object.values(doc.objects).flatMap((o) => (o.kind === 'image' ? [o.media] : o.kind === 'model3d' && o.snapshot ? [o.snapshot] : []));
  const pending = (): boolean => media.some((m) => { const r = mediaCache.ref(doc, m); return !r.href && !r.failed; });
  if (!pending()) return;
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(done, MEDIA_WAIT);
    const off = mediaCache.subscribe(() => { if (!pending()) done(); });
    function done(): void { window.clearTimeout(timer); off(); resolve(); }
  });
}

async function spectraReady(doc: FormChemDocument, scale: number): Promise<void> {
  const list = Object.values(doc.objects).filter((o): o is SpectrumObject => o.kind === 'spectrum' && !o.hidden);
  if (!list.length) return;
  const wait = new Promise<void>((resolve) => window.setTimeout(resolve, MEDIA_WAIT));
  await Promise.race([wait, Promise.all(list.map((o) => preloadSpectrum(doc, o, scale).catch(() => undefined)))]);
}

function hiddenHost(): HTMLDivElement {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-100000px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict;';
  document.body.appendChild(host);
  return host;
}

function flatten(doc: FormChemDocument, ids: readonly Id[], out: Id[] = []): Id[] {
  for (const id of ids) {
    const o = doc.objects[id];
    if (!o || o.hidden) continue;
    if (o.kind === 'group') flatten(doc, o.children, out);
    else out.push(id);
  }
  return out;
}

function inlineClasses(root: Element): void {
  for (const node of [root, ...Array.from(root.querySelectorAll('*'))]) {
    const cls = node.getAttribute('class');
    if (cls) {
      for (const name of cls.split(/\s+/)) {
        const extra = CLASS_ATTRS[name];
        if (extra) for (const [k, v] of Object.entries(extra)) if (!node.hasAttribute(k)) node.setAttribute(k, v);
      }
      node.removeAttribute('class');
    }
    for (const a of Array.from(node.attributes)) if (a.name.startsWith('data-')) node.removeAttribute(a.name);
    const style = node.getAttribute('style');
    if (style !== null) {
      const kept = style.split(';').map((s) => s.trim()).filter((s) => s && !s.startsWith('--'));
      if (kept.length) node.setAttribute('style', kept.join(';'));
      else node.removeAttribute('style');
    }
  }
}

async function inlineMedia(root: Element, warnings: string[]): Promise<void> {
  const cache = new Map<string, string | null>();
  for (const img of Array.from(root.querySelectorAll('image'))) {
    const href = img.getAttribute('href') ?? img.getAttributeNS(XLINK_NS, 'href') ?? '';
    if (!href || href.startsWith('data:')) continue;
    if (!cache.has(href)) {
      try {
        const res = await fetch(href);
        if (!res.ok) throw new Error(String(res.status));
        const mime = res.headers.get('content-type')?.split(';')[0] || 'image/png';
        cache.set(href, `data:${mime};base64,${toBase64(new Uint8Array(await res.arrayBuffer()))}`);
      } catch {
        cache.set(href, null);
      }
    }
    const data = cache.get(href);
    if (data) img.setAttribute('href', data);
    else { img.remove(); warnings.push('A picture inside the drawing could not be read and was left out.'); }
  }
}

interface FaceUse { family: string; bold: boolean; italic: boolean; chars: Set<string> }

function usedFaces(root: Element): FaceUse[] {
  const out = new Map<string, FaceUse>();
  const walk = (node: Element, fam: string | null, weight: string | null, style: string | null): void => {
    const f = node.getAttribute('font-family') ?? fam;
    const w = node.getAttribute('font-weight') ?? weight;
    const s = node.getAttribute('font-style') ?? style;
    const tag = node.localName;
    if (tag === 'text' || tag === 'tspan') {
      let own = '';
      for (const c of Array.from(node.childNodes)) if (c.nodeType === Node.TEXT_NODE) own += c.textContent ?? '';
      const family = bundled(f);
      if (own && family) {
        const key = `${family}|${isBold(w) ? 1 : 0}|${s === 'italic' || s === 'oblique' ? 1 : 0}`;
        let use = out.get(key);
        if (!use) out.set(key, (use = { family, bold: isBold(w), italic: s === 'italic' || s === 'oblique', chars: new Set() }));
        for (const ch of own) use.chars.add(ch);
      }
    }
    for (const kid of Array.from(node.children)) walk(kid, f, w, s);
  };
  walk(root, null, null, null);
  return [...out.values()];
}

const faceRule = (u: { family: string; bold: boolean; italic: boolean }, src: string): string =>
  `@font-face{font-family:'${u.family}';font-weight:${u.bold ? 700 : 400};font-style:${u.italic ? 'italic' : 'normal'};src:url(${src});}`;

async function fullFace(u: FaceUse): Promise<string | null> {
  const file = FONT_FILES[`${u.family}|${u.bold ? 1 : 0}|${u.italic ? 1 : 0}`];
  try {
    const res = await fetch(`/fonts/${file}`);
    if (!res.ok) return null;
    const rule = faceRule(u, `data:font/ttf;base64,${toBase64(new Uint8Array(await res.arrayBuffer()))}`);
    return u.family === 'Arimo' ? rule.replace(`font-weight:${u.bold ? 700 : 400}`, 'font-weight:400 700') : rule;
  } catch {
    return null;
  }
}

async function fontRules(faces: FaceUse[], mode: PictureOptions['fonts'], warnings: string[]): Promise<string> {
  if (mode === 'none' || !faces.length) return '';
  const rules: string[] = [];
  let left = faces;
  if (mode === 'subset') {
    try {
      const out = await post<{ faces: { family: string; bold: boolean; italic: boolean; woff: string }[] }>('/api/pictures/fonts', {
        faces: faces.map((f) => ({ family: f.family, bold: f.bold, italic: f.italic, text: [...f.chars].join('') })),
      });
      for (const f of out.faces) rules.push(faceRule(f, `data:font/woff;base64,${f.woff}`));
      left = faces.filter((f) => !out.faces.some((g) => g.family === f.family && g.bold === f.bold && g.italic === f.italic));
    } catch {
      left = faces;
    }
  }
  for (const f of left) {
    const rule = await fullFace(f);
    if (rule) rules.push(rule);
    else warnings.push(`The ${f.family} font could not be embedded; viewers fall back to a matching system font.`);
  }
  return rules.join('');
}

function contentBox(renderer: ReturnType<typeof createRenderer>, layers: SVGGElement[], ids: Id[]): Box | null {
  const boxes: Box[] = [];
  for (const id of ids) {
    const b = renderer.objectBox(id);
    if (b) boxes.push(b);
  }
  for (const g of layers) {
    try {
      const b = g.getBBox();
      if (b.width > 0 || b.height > 0) boxes.push({ x: b.x, y: b.y, w: b.width, h: b.height });
    } catch { continue; }
  }
  return union(boxes);
}

export async function pictureSvg(doc: FormChemDocument, derived: Derived | null, opts: PictureOptions): Promise<Picture> {
  const warnings: string[] = [];
  await fontsReady();
  await mediaReady(doc);
  const spectrumScale = 2 ** Math.ceil(Math.log2(Math.max(2, (opts.scale > 0 ? opts.scale : 1) * 2)));
  await spectraReady(doc, spectrumScale);
  const page = doc.pages[0];
  const host = hiddenHost();
  const stage = document.createElementNS(SVG_NS, 'svg');
  host.appendChild(stage);
  const renderer = createRenderer();
  try {
    renderer.mount(stage);
    renderer.setViewport({ x: 0, y: 0, zoom: spectrumScale / (window.devicePixelRatio || 1) });
    renderer.update({ doc, rev: derived?.rev ?? 0, display: opts.display ? { ...opts.display, ...NO_WARNINGS } : undefined, derived, selection: EMPTY_SELECTION, hover: { kind: 'none' }, preview: null });
    const root = stage.querySelector('.fc-root') as SVGGElement | null;
    if (!root || !page) throw new Error('nothing to draw');
    const layers = CONTENT_LAYERS.map((n) => root.querySelector(`.fc-layer-${n}`) as SVGGElement | null).filter((g): g is SVGGElement => !!g);
    const ids = flatten(doc, page.order);
    let box: Box | null;
    if (opts.crop === false && page.size !== 'auto') box = { x: 0, y: 0, w: page.size.w, h: page.size.h };
    else {
      const c = contentBox(renderer, layers, ids);
      const m = Math.max(0, opts.margin);
      box = c ? { x: c.x - m, y: c.y - m, w: c.w + 2 * m, h: c.h + 2 * m } : null;
    }
    if (!box || box.w <= 0 || box.h <= 0) throw new Error('there is nothing to export');
    const body = document.createElementNS(SVG_NS, 'g');
    for (const g of layers) if (g.childNodes.length) body.appendChild(g.cloneNode(true));
    if (opts.crop === false && page.size !== 'auto') {
      const f = opts.furniture ?? furnitureOf(doc, page, null);
      if (f.header || f.footer) {
        const g = document.createElementNS(SVG_NS, 'g');
        g.innerHTML = furnitureSvg(f, box, page.margins ?? 36, resolveStyle(doc).foreground);
        body.appendChild(g);
      }
    }
    inlineClasses(body);
    await inlineMedia(body, warnings);
    const faces = usedFaces(body);
    const style = await fontRules(faces, opts.fonts, warnings);
    const scale = opts.scale > 0 ? opts.scale : 1;
    const width = box.w * scale, height = box.h * scale;
    const title = doc.title ? `<title>${esc(doc.title)}</title>` : '';
    const bg = opts.background === 'white' ? `<rect x="${fmt(box.x)}" y="${fmt(box.y)}" width="${fmt(box.w)}" height="${fmt(box.h)}" fill="#ffffff"/>` : '';
    const inner = new XMLSerializer().serializeToString(body).replace(/^<g xmlns="http:\/\/www\.w3\.org\/2000\/svg">/, '<g>');
    let svg = `<svg xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}" version="1.1" width="${fmt(width)}pt" height="${fmt(height)}pt" viewBox="${fmt(box.x)} ${fmt(box.y)} ${fmt(box.w)} ${fmt(box.h)}">`
      + `${title}<style>${style}text{white-space:pre}</style>${bg}${inner}</svg>`;
    if (opts.embedSource) svg = embedInSvg(svg, doc);
    return { svg, width, height, box, warnings };
  } finally {
    renderer.destroy();
    host.remove();
  }
}

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

export function pngSize(pic: Picture, dpi: number): { w: number; h: number; clamped: boolean } {
  let w = Math.max(1, Math.round((pic.width / 72) * dpi));
  let h = Math.max(1, Math.round((pic.height / 72) * dpi));
  const k = Math.min(1, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_AREA / (w * h)));
  if (k < 1) { w = Math.max(1, Math.floor(w * k)); h = Math.max(1, Math.floor(h * k)); }
  return { w, h, clamped: k < 1 };
}

export type RasterFormat = 'png' | 'tiff' | 'jpeg' | 'webp';
export interface RasterOptions { format: RasterFormat; dpi: number; background: PictureBackground; mono?: boolean }

const RASTER_QUALITY = 0.92;
const JPEG_QUALITY = 0.9;

async function rasterCanvas(pic: Picture, dpi: number, opaque: boolean): Promise<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> {
  const { w, h, clamped } = pngSize(pic, dpi);
  if (clamped) pic.warnings.push('The picture was made smaller to fit the largest image the window can draw.');
  const url = URL.createObjectURL(new Blob([pic.svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'sync';
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('the window cannot draw pictures');
    const paint = (): void => {
      ctx.clearRect(0, 0, w, h);
      if (opaque) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
      ctx.drawImage(img, 0, 0, w, h);
    };
    paint();
    await frame();
    await frame();
    paint();
    return { canvas, ctx };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const encode = (canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob | null> => new Promise((r) => canvas.toBlob(r, mime, quality));

export async function pictureRaster(pic: Picture, opts: RasterOptions, source: FormChemDocument | null): Promise<Uint8Array> {
  const mono = !!opts.mono;
  const opaque = mono || opts.format === 'jpeg' || opts.background === 'white';
  const { canvas, ctx } = await rasterCanvas(pic, opts.dpi, opaque);
  const pixels = (): Pixels => { const d = ctx.getImageData(0, 0, canvas.width, canvas.height); return { data: d.data, width: d.width, height: d.height }; };
  if (opts.format === 'tiff') return encodeTiff(pixels(), opts.dpi, mono, !opaque);
  if (opts.format === 'png' && mono) return embedInPng(await encodeMonoPng(pixels()), source, opts.dpi);
  if (mono) {
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
    thresholdInPlace({ data: px.data, width: px.width, height: px.height });
    ctx.putImageData(px, 0, 0);
  }
  if (opts.format === 'png') {
    const blob = await encode(canvas, 'image/png');
    if (!blob) throw new Error('the window could not encode the PNG');
    return embedInPng(new Uint8Array(await blob.arrayBuffer()), source, opts.dpi);
  }
  const mime = opts.format === 'jpeg' ? 'image/jpeg' : 'image/webp';
  const blob = await encode(canvas, mime, opts.format === 'jpeg' ? JPEG_QUALITY : RASTER_QUALITY);
  if (!blob || blob.type !== mime) throw new Error(opts.format === 'jpeg' ? 'the window could not encode the JPEG' : 'this window cannot write WebP pictures; choose PNG or TIFF');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return opts.format === 'jpeg' ? jpegWithDensity(bytes, opts.dpi) : bytes;
}

export async function picturePng(pic: Picture, dpi: number, background: PictureBackground, source: FormChemDocument | null): Promise<Uint8Array> {
  return pictureRaster(pic, { format: 'png', dpi, background }, source);
}

export const PICTURE_TYPES: Record<PictureFormat, { mime: string; kind: () => string }> = {
  svg: { mime: 'image/svg+xml', kind: () => t('SVG picture') },
  png: { mime: 'image/png', kind: () => t('PNG picture') },
  tiff: { mime: 'image/tiff', kind: () => t('TIFF picture') },
  jpeg: { mime: 'image/jpeg', kind: () => t('JPEG picture') },
  webp: { mime: 'image/webp', kind: () => t('WebP picture') },
  pdf: { mime: 'application/pdf', kind: () => t('PDF document') },
  eps: { mime: 'application/postscript', kind: () => t('EPS picture') },
};
export const PICTURE_EXT: Record<PictureFormat, string> = { svg: 'svg', png: 'png', tiff: 'tif', jpeg: 'jpg', webp: 'webp', pdf: 'pdf', eps: 'eps' };
const RASTERS = new Set<PictureFormat>(['png', 'tiff', 'jpeg', 'webp']);

export const keepsSource = (c: Pick<ExportChoice, 'format' | 'pdfa'>): boolean => c.format === 'svg' || c.format === 'png' || (c.format === 'pdf' && !c.pdfa) || c.format === 'eps';

function bytesOf(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export interface PictureFile { name: string; mime: string; kind: string; data: Uint8Array | string; warnings: string[] }

export async function pictureFile(doc: FormChemDocument, derived: Derived | null, display: RenderDisplay | undefined, choice: ExportChoice, baseName: string): Promise<PictureFile> {
  const backend = choice.format === 'pdf' || choice.format === 'eps' || (choice.format === 'svg' && choice.svgText === 'paths');
  const embed = choice.embed && keepsSource(choice);
  const pic = await pictureSvg(doc, derived, {
    scale: choice.scale / 100, margin: choice.margin, background: choice.format === 'jpeg' || choice.mono ? 'white' : choice.background,
    embedSource: embed && choice.format === 'svg', fonts: choice.format === 'pdf' || choice.format === 'eps' ? 'none' : 'subset', display,
  });
  const type = PICTURE_TYPES[choice.format];
  const base = { name: `${baseName}.${PICTURE_EXT[choice.format]}`, mime: type.mime, kind: type.kind() };
  if (RASTERS.has(choice.format)) {
    const data = await pictureRaster(pic, { format: choice.format as RasterFormat, dpi: choice.dpi, background: choice.background, mono: choice.mono }, embed ? doc : null);
    return { ...base, data, warnings: pic.warnings };
  }
  if (!backend) return { ...base, data: pic.svg, warnings: pic.warnings };
  const format = choice.format === 'pdf' && choice.pdfa ? 'pdfa' : choice.format;
  const out = await post<{ base64: string; warnings?: string[] }>('/api/pictures/convert', {
    format, svg: pic.svg, title: doc.title, source: embed && choice.format !== 'svg' ? sourceText(doc) : null,
  });
  const data = bytesOf(out.base64);
  return { ...base, data: choice.format === 'svg' ? new TextDecoder().decode(data) : data, warnings: [...pic.warnings, ...(out.warnings ?? [])] };
}
