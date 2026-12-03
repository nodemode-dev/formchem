import { splitKey } from '../canvas/selection';
import type { Selection } from '../canvas/types';
import { FORMAT, isFragment, type DocObject, type FormChemDocument, type Fragment, type Id, type Page, type Reaction } from '../engine/model';
import { toBase64 } from './save-file';

export const SOURCE_MIME = 'application/x-formchem+json';
export const PNG_KEYWORD = SOURCE_MIME;
export const SVG_NS_SOURCE = 'https://formai.tools/ns/formchem/1';

export type SourceScope = 'page' | 'selection' | 'structure';
export interface EmbeddedSource { doc: FormChemDocument; scope: SourceScope }

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const EPS_LINE = '%FormChemSource:';
const PDF_MARK = '/Subtype /application#2Fx-formchem+json';
const SCOPES: readonly SourceScope[] = ['page', 'selection', 'structure'];
const enc = new TextEncoder();
const dec = new TextDecoder();

function wholeSet(doc: FormChemDocument, ids: Iterable<Id>): Set<Id> {
  const out = new Set<Id>();
  const add = (id: Id): void => {
    const o = doc.objects[id];
    if (!o || out.has(id)) return;
    out.add(id);
    if (o.kind === 'group') for (const k of o.children) add(k);
  };
  for (const id of ids) add(id);
  return out;
}

function trimFragment(frag: Fragment, keep: Set<Id>): Fragment {
  const atoms: Fragment['atoms'] = {};
  for (const [id, a] of Object.entries(frag.atoms)) if (keep.has(id)) atoms[id] = a;
  const bonds: Fragment['bonds'] = {};
  for (const [id, b] of Object.entries(frag.bonds)) if (keep.has(b.a) && keep.has(b.b)) bonds[id] = b;
  const out: Fragment = { ...frag, atoms, bonds };
  if (frag.stereo_groups) {
    const groups = frag.stereo_groups.map((g) => ({ ...g, ...(g.atoms ? { atoms: g.atoms.filter((a) => keep.has(a)) } : {}) })).filter((g) => !g.atoms || g.atoms.length);
    if (groups.length) out.stereo_groups = groups;
    else delete out.stereo_groups;
  }
  return out;
}

function pickObjects(doc: FormChemDocument, page: Page, pick: Selection | Id[] | null): { ids: Set<Id>; trimmed: Map<Id, Fragment> } {
  const trimmed = new Map<Id, Fragment>();
  if (pick === null) return { ids: wholeSet(doc, page.order), trimmed };
  if (Array.isArray(pick)) return { ids: wholeSet(doc, pick), trimmed };
  const atoms = new Map<Id, Set<Id>>();
  const bonds = new Map<Id, Set<Id>>();
  for (const k of pick.atoms) {
    const [f, a] = splitKey(k);
    if (!atoms.has(f)) atoms.set(f, new Set());
    atoms.get(f)!.add(a);
  }
  for (const k of pick.bonds) {
    const [f, b] = splitKey(k);
    if (!bonds.has(f)) bonds.set(f, new Set());
    bonds.get(f)!.add(b);
  }
  const ids = wholeSet(doc, pick.objects);
  for (const fid of new Set([...atoms.keys(), ...bonds.keys()])) {
    const frag = doc.objects[fid];
    if (!isFragment(frag) || ids.has(fid)) continue;
    const keep = new Set(atoms.get(fid) ?? []);
    for (const bid of bonds.get(fid) ?? []) {
      const b = frag.bonds[bid];
      if (b) { keep.add(b.a); keep.add(b.b); }
    }
    if (!keep.size) continue;
    ids.add(fid);
    if (keep.size < Object.keys(frag.atoms).length) trimmed.set(fid, trimFragment(frag, keep));
  }
  return { ids, trimmed };
}

function reactionsWithin(reactions: Reaction[] | undefined, ids: Set<Id>): Reaction[] {
  const out: Reaction[] = [];
  for (const r of reactions ?? []) {
    const steps = r.steps.filter((s) => ids.has(s.arrow)).map((s) => ({
      ...s,
      reactants: s.reactants.filter((x) => ids.has(x)),
      products: s.products.filter((x) => ids.has(x)),
      agents: s.agents.filter((x) => ids.has(x)),
      ...(s.conditions ? { conditions: s.conditions.filter((x) => ids.has(x)) } : {}),
    }));
    if (steps.length) out.push({ ...r, steps });
  }
  return out;
}

export function subsetDocument(doc: FormChemDocument, page: Id, pick: Selection | Id[] | null, scope: SourceScope): FormChemDocument {
  const p = doc.pages.find((x) => x.id === page) ?? doc.pages[0];
  if (!p) return { ...doc, pages: [], objects: {}, media: undefined };
  const { ids, trimmed } = pickObjects(doc, p, pick);
  const objects: Record<Id, DocObject> = {};
  for (const id of ids) {
    const o = trimmed.get(id) ?? doc.objects[id];
    objects[id] = o.kind === 'group' ? { ...o, children: o.children.filter((k) => ids.has(k)) } : o;
  }
  const nested = new Set<Id>();
  for (const o of Object.values(objects)) if (o.kind === 'group') for (const k of o.children) nested.add(k);
  const order = p.order.filter((id) => ids.has(id));
  for (const id of ids) if (!order.includes(id) && !nested.has(id)) order.push(id);
  const reactions = reactionsWithin(p.reactions, ids);
  const pageOut: Page = { ...p, order };
  if (reactions.length) pageOut.reactions = reactions;
  else delete pageOut.reactions;
  return { ...doc, pages: [pageOut], objects, meta: { ...doc.meta, embedded: { scope, from: doc.id } } };
}

function portable(doc: FormChemDocument): FormChemDocument {
  const images = new Set(Object.keys(doc.objects).filter((id) => doc.objects[id].kind === 'image'));
  if (!images.size && !doc.media) return doc;
  const objects: Record<Id, DocObject> = {};
  for (const [id, o] of Object.entries(doc.objects)) {
    if (images.has(id)) continue;
    objects[id] = o.kind === 'group' ? { ...o, children: o.children.filter((k) => !images.has(k)) } : o;
  }
  const pages = doc.pages.map((p) => ({ ...p, order: p.order.filter((id) => !images.has(id)) }));
  const out: FormChemDocument = { ...doc, pages, objects };
  delete out.media;
  return out;
}

export const sourceText = (doc: FormChemDocument): string => JSON.stringify(portable(doc));

export function readSourceText(text: string): EmbeddedSource | null {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!raw || typeof raw !== 'object') return null;
  const doc = raw as FormChemDocument;
  if (doc.format !== FORMAT || !Array.isArray(doc.pages) || !doc.pages.length || !doc.objects || typeof doc.objects !== 'object') return null;
  const said = (doc.meta?.embedded as { scope?: unknown } | undefined)?.scope;
  const scope = SCOPES.includes(said as SourceScope) ? said as SourceScope : 'page';
  return { doc, scope };
}

function bytesOf(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64.replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}

export function embedInSvg(svg: string, doc: FormChemDocument): string {
  const open = /<svg\b[^>]*>/.exec(svg);
  if (!open) return svg;
  const at = open.index + open[0].length;
  const block = `<metadata id="formchem-source"><fc:source xmlns:fc="${SVG_NS_SOURCE}" type="${SOURCE_MIME}" encoding="base64">${toBase64(enc.encode(sourceText(doc)))}</fc:source></metadata>`;
  return `${svg.slice(0, at)}${block}${svg.slice(at)}`;
}

export function extractFromSvg(svg: string): EmbeddedSource | null {
  let payload: string | null = null;
  if (typeof DOMParser !== 'undefined') {
    const xml = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const found = xml.getElementsByTagNameNS(SVG_NS_SOURCE, 'source')[0];
    if (found) payload = found.textContent;
  }
  if (payload === null) {
    const m = /<(?:[\w-]+:)?source\b[^>]*application\/x-formchem\+json[^>]*>([^<]*)</.exec(svg);
    payload = m ? m[1] : null;
  }
  if (!payload) return null;
  const bytes = bytesOf(payload);
  return bytes ? readSourceText(dec.decode(bytes)) : null;
}

const CRC_TABLE = ((): Uint32Array => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(enc.encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

interface PngChunk { type: string; start: number; end: number; data: Uint8Array }

function pngChunks(png: Uint8Array): PngChunk[] | null {
  if (png.length < 8 || PNG_SIGNATURE.some((b, i) => png[i] !== b)) return null;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const out: PngChunk[] = [];
  let at = 8;
  while (at + 12 <= png.length) {
    const len = view.getUint32(at);
    const type = String.fromCharCode(png[at + 4], png[at + 5], png[at + 6], png[at + 7]);
    const end = at + 12 + len;
    if (end > png.length) return null;
    out.push({ type, start: at, end, data: png.subarray(at + 8, at + 8 + len) });
    at = end;
    if (type === 'IEND') break;
  }
  return out;
}

function itxtKeyword(data: Uint8Array): string {
  const zero = data.indexOf(0);
  return zero > 0 ? String.fromCharCode(...data.subarray(0, zero)) : '';
}

export function embedInPng(png: Uint8Array, doc: FormChemDocument | null, dpi?: number): Uint8Array {
  const chunks = pngChunks(png);
  if (!chunks || chunks[0]?.type !== 'IHDR') return png;
  const extra: Uint8Array[] = [];
  if (dpi && dpi > 0) {
    const phys = new Uint8Array(9);
    const ppm = Math.round(dpi / 0.0254);
    const view = new DataView(phys.buffer);
    view.setUint32(0, ppm);
    view.setUint32(4, ppm);
    phys[8] = 1;
    extra.push(chunk('pHYs', phys));
  }
  extra.push(chunk('tEXt', enc.encode('Software\0FormChem')));
  if (doc) {
    const head = enc.encode(`${PNG_KEYWORD}\0\0\0\0\0`);
    const body = enc.encode(sourceText(doc));
    const data = new Uint8Array(head.length + body.length);
    data.set(head, 0);
    data.set(body, head.length);
    extra.push(chunk('iTXt', data));
  }
  const kept = chunks.filter((c) => c.type !== 'pHYs' && !(c.type === 'iTXt' && itxtKeyword(c.data) === PNG_KEYWORD) && !(c.type === 'tEXt' && itxtKeyword(c.data) === 'Software'));
  const parts: Uint8Array[] = [png.subarray(0, 8), png.subarray(kept[0].start, kept[0].end), ...extra, ...kept.slice(1).map((c) => png.subarray(c.start, c.end))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export function extractFromPng(png: Uint8Array): EmbeddedSource | null {
  for (const c of pngChunks(png) ?? []) {
    if (c.type !== 'iTXt' || itxtKeyword(c.data) !== PNG_KEYWORD) continue;
    let at = PNG_KEYWORD.length + 1;
    if (c.data[at] !== 0) return null;
    at += 2;
    at = c.data.indexOf(0, at) + 1;
    at = c.data.indexOf(0, at) + 1;
    if (at <= 0) return null;
    return readSourceText(dec.decode(c.data.subarray(at)));
  }
  return null;
}

function latin1(bytes: Uint8Array, from = 0, to = bytes.length): string {
  let out = '';
  for (let i = from; i < to; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, Math.min(to, i + 0x8000)));
  return out;
}

export function extractFromPdf(pdf: Uint8Array): EmbeddedSource | null {
  const text = latin1(pdf);
  const mark = text.indexOf(PDF_MARK);
  if (mark < 0) return null;
  const open = text.lastIndexOf('<<', mark);
  const stream = text.indexOf('stream', mark);
  const lens = stream > 0 ? [...text.slice(open, stream).matchAll(/\/Length\s+(\d+)/g)] : [];
  const len = lens[lens.length - 1];
  if (!len) return null;
  let start = stream + 6;
  if (text[start] === '\r') start++;
  if (text[start] === '\n') start++;
  return readSourceText(dec.decode(pdf.subarray(start, start + Number(len[1]))));
}

export function extractFromEps(eps: string): EmbeddedSource | null {
  const lines = eps.split(/\r\n|\r|\n/).filter((l) => l.startsWith(EPS_LINE)).map((l) => l.slice(EPS_LINE.length).trim());
  if (!lines.length) return null;
  const bytes = bytesOf(lines.join(''));
  return bytes ? readSourceText(dec.decode(bytes)) : null;
}

const startsWith = (bytes: Uint8Array, text: string): boolean => text.split('').every((ch, i) => bytes[i] === ch.charCodeAt(0));

export async function extractSource(data: Blob | Uint8Array | string): Promise<EmbeddedSource | null> {
  if (typeof data === 'string') {
    const s = data.trimStart();
    if (s.startsWith('%!PS')) return extractFromEps(s);
    if (s.startsWith('{')) return readSourceText(s);
    return /<svg\b/.test(s) ? extractFromSvg(s) : null;
  }
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer());
  if (PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return extractFromPng(bytes);
  if (startsWith(bytes, '%PDF')) return extractFromPdf(bytes);
  if (bytes[0] === 0xc5 && bytes[1] === 0xd0 && bytes[2] === 0xd3 && bytes[3] === 0xc6) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const at = view.getUint32(4, true), len = view.getUint32(8, true);
    return extractFromEps(latin1(bytes, at, at + len));
  }
  return extractSource(dec.decode(bytes.subarray(0, Math.min(bytes.length, 64 * 1024 * 1024))));
}
