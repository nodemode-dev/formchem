import { CLIP_MIME, clipFragments, readClip } from './clip-data';
import { clipText, isReactionClip } from './clip-formats';

export const WEB_CLIP_MIME = `web ${CLIP_MIME}`;
export const MOL_MIME = 'chemical/x-mdl-molfile';
export const RXN_MIME = 'chemical/x-mdl-rxnfile';
export const WEB_MOL_MIME = `web ${MOL_MIME}`;
export const WEB_RXN_MIME = `web ${RXN_MIME}`;
export const HTML_SOURCE_ATTR = 'data-formchem-source';
export const HTML_MOLFILE_ATTR = 'data-molfile';

export type FlavourValue = string | Blob;
export interface Flavour { type: string; text?: string; blob?: Blob }

export interface SyncFlavours { text?: string; html?: string; native?: string }
export type RichFlavours = Partial<Record<string, Promise<FlavourValue | null>>>;

export interface WriteResult { ok: boolean; via: 'async' | 'event' | 'none'; types: string[]; error?: string }

const IMAGE_TYPES = ['image/png', 'image/svg+xml', 'image/jpeg', 'image/gif', 'image/webp'];
const SAFE_TYPES = new Set(['text/plain', 'text/html', 'image/png']);

let inEvent = false;

function fillTransfer(dt: DataTransfer, sync: SyncFlavours): string[] {
  const out: string[] = [];
  const put = (type: string, value: string | undefined): void => {
    if (!value) return;
    try { dt.setData(type, value); out.push(type); } catch { return; }
  };
  put('text/plain', sync.text);
  put('text/html', sync.html);
  put(CLIP_MIME, sync.native);
  return out;
}

export function writeEvent(e: ClipboardEvent, sync: SyncFlavours): string[] {
  if (!e.clipboardData) return [];
  e.preventDefault();
  return fillTransfer(e.clipboardData, sync);
}

function execCopy(sync: SyncFlavours): string[] {
  if (inEvent) return [];
  let types: string[] = [];
  const grab = (e: ClipboardEvent): void => {
    e.stopImmediatePropagation();
    types = writeEvent(e, sync);
  };
  inEvent = true;
  document.addEventListener('copy', grab, { capture: true });
  try { document.execCommand('copy'); } catch { types = []; } finally {
    document.removeEventListener('copy', grab, { capture: true });
    inEvent = false;
  }
  return types;
}

const supports = (type: string): boolean => {
  const C = window.ClipboardItem as (typeof ClipboardItem & { supports?: (t: string) => boolean }) | undefined;
  if (!C) return false;
  if (typeof C.supports === 'function') {
    try { return C.supports(type); } catch { return false; }
  }
  return SAFE_TYPES.has(type);
};

const asBlob = (type: string, v: FlavourValue): Blob => (typeof v === 'string' ? new Blob([v], { type }) : v.type === type ? v : new Blob([v], { type }));

async function writeAsync(all: Record<string, Promise<FlavourValue | null>>): Promise<string[]> {
  const types = Object.keys(all).filter(supports);
  if (!types.length || !navigator.clipboard?.write) return [];
  const settled = new Map<string, Promise<Blob>>();
  for (const type of types) {
    settled.set(type, all[type].then((v) => {
      if (v === null || v === undefined || (typeof v === 'string' && !v)) throw new Error(`no ${type}`);
      return asBlob(type.startsWith('web ') ? type.slice(4) : type, v);
    }));
  }
  const present = async (): Promise<string[]> => {
    const ok: string[] = [];
    for (const [type, p] of settled) if (await p.then(() => true, () => false)) ok.push(type);
    return ok;
  };
  const item = (list: string[]): ClipboardItem => new ClipboardItem(Object.fromEntries(list.map((t) => [t, settled.get(t)!])));
  try {
    await navigator.clipboard.write([item(types)]);
    return present();
  } catch {
    const ok = await present();
    const basic = ok.filter((t) => SAFE_TYPES.has(t) || t === WEB_CLIP_MIME);
    if (!basic.length) return [];
    try {
      await navigator.clipboard.write([new ClipboardItem(Object.fromEntries(basic.map((t) => [t, settled.get(t)!])))]);
      return basic;
    } catch {
      return [];
    }
  }
}

function connectionTable(native: string): Promise<{ type: string; text: string } | null> {
  const doc = readClip(native);
  if (!doc || !clipFragments(doc).length) return Promise.resolve(null);
  const reaction = isReactionClip(doc);
  return clipText(doc, reaction ? 'rxn' : 'molfile')
    .then((r) => (r.text ? { type: reaction ? WEB_RXN_MIME : WEB_MOL_MIME, text: r.text } : null))
    .catch(() => null);
}

export function withMolfile(html: string, molfile: string): string {
  if (html.includes(HTML_MOLFILE_ATTR)) return html;
  return html.replace(`${HTML_SOURCE_ATTR}=`, `${HTML_MOLFILE_ATTR}="${esc(molfile).replace(/\n/g, '&#10;')}" ${HTML_SOURCE_ATTR}=`);
}

export function molfileFromHtml(html: string): string | null {
  const m = new RegExp(`${HTML_MOLFILE_ATTR}="([^"]*)"`).exec(html);
  if (!m) return null;
  const box = document.createElement('textarea');
  box.innerHTML = m[1];
  return box.value || null;
}

export async function writeClipboard(sync: SyncFlavours, rich: RichFlavours, event?: ClipboardEvent): Promise<WriteResult> {
  const first = event ? writeEvent(event, sync) : execCopy(sync);
  const all: Record<string, Promise<FlavourValue | null>> = {};
  if (sync.text) all['text/plain'] = Promise.resolve(sync.text);
  if (sync.html) all['text/html'] = Promise.resolve(sync.html);
  if (sync.native) all[WEB_CLIP_MIME] = Promise.resolve(sync.native);
  for (const [type, p] of Object.entries(rich)) if (p) all[type] = p;
  if (sync.native && !all[WEB_MOL_MIME] && !all[WEB_RXN_MIME]) {
    const table = connectionTable(sync.native);
    all[WEB_MOL_MIME] = table.then((c) => (c?.type === WEB_MOL_MIME ? c.text : null));
    all[WEB_RXN_MIME] = table.then((c) => (c?.type === WEB_RXN_MIME ? c.text : null));
    const html = all['text/html'];
    if (html) all['text/html'] = Promise.all([html, table]).then(([h, c]) => (typeof h === 'string' && c ? withMolfile(h, c.text) : h));
  }
  let types: string[] = [];
  let error = '';
  try { types = await writeAsync(all); } catch (e) { error = e instanceof Error ? e.message : String(e); }
  if (types.length >= first.length && types.length) return { ok: true, via: 'async', types };
  if (first.length) return { ok: true, via: 'event', types: first };
  return { ok: false, via: 'none', types: [], ...(error ? { error } : {}) };
}

export async function writePlain(text: string, type = 'text/plain'): Promise<boolean> {
  const sync: SyncFlavours = { text };
  const rich: RichFlavours = type === 'text/plain' ? {} : { [type]: Promise.resolve(text) };
  return (await writeClipboard(sync, rich)).ok;
}

export async function writeBlob(blob: Promise<Blob | null>, type: string, alt?: SyncFlavours): Promise<WriteResult> {
  return writeClipboard(alt ?? {}, { [type]: blob });
}

const TABLE_TYPES = [MOL_MIME, WEB_MOL_MIME, RXN_MIME, WEB_RXN_MIME];

export function promoteConnectionTable(flavours: Flavour[]): Flavour[] {
  if (flavours.some((f) => (f.type === CLIP_MIME || f.type === WEB_CLIP_MIME) && f.text)) return flavours;
  let table = flavours.find((f) => TABLE_TYPES.includes(f.type) && f.text)?.text ?? null;
  const html = flavours.find((f) => f.type === 'text/html' && f.text)?.text;
  if (!table && html && !html.includes(HTML_SOURCE_ATTR)) table = molfileFromHtml(html);
  if (!table || !/M {2}END|\$RXN/.test(table)) return flavours;
  return [{ type: 'text/plain', text: table }, ...flavours];
}

export function flavoursOfTransfer(dt: DataTransfer | null): Flavour[] {
  return promoteConnectionTable(transferFlavours(dt));
}

function transferFlavours(dt: DataTransfer | null): Flavour[] {
  if (!dt) return [];
  const out: Flavour[] = [];
  for (const type of Array.from(dt.types)) {
    if (type === 'Files') continue;
    let text = '';
    try { text = dt.getData(type); } catch { text = ''; }
    if (text) out.push({ type, text });
  }
  for (const f of Array.from(dt.files ?? [])) if (IMAGE_TYPES.includes(f.type) || /\.(png|svg|jpe?g|gif|webp)$/i.test(f.name)) out.push({ type: f.type || 'image/png', blob: f });
  if (!dt.files?.length) {
    for (const it of Array.from(dt.items ?? [])) {
      if (it.kind !== 'file') continue;
      const f = it.getAsFile();
      if (f) out.push({ type: f.type || it.type, blob: f });
    }
  }
  return out;
}

export interface ReadResult { flavours: Flavour[]; denied: boolean; error?: string }

export async function readClipboard(): Promise<ReadResult> {
  let denied = false;
  let error = '';
  if (navigator.clipboard?.read) {
    try {
      const items = await navigator.clipboard.read();
      const out: Flavour[] = [];
      for (const item of items) {
        for (const type of item.types) {
          try {
            const blob = await item.getType(type);
            if (type.startsWith('text/') || type.startsWith('web ') || type === CLIP_MIME) out.push({ type, text: await blob.text() });
            else out.push({ type, blob });
          } catch { continue; }
        }
      }
      return { flavours: promoteConnectionTable(out), denied: false };
    } catch (e) {
      denied = e instanceof DOMException && e.name === 'NotAllowedError';
      error = e instanceof Error ? e.message : String(e);
    }
  }
  if (navigator.clipboard?.readText) {
    try {
      const text = await navigator.clipboard.readText();
      return { flavours: text ? [{ type: 'text/plain', text }] : [], denied: false };
    } catch (e) {
      denied = denied || (e instanceof DOMException && e.name === 'NotAllowedError');
      error = error || (e instanceof Error ? e.message : String(e));
    }
  }
  return { flavours: [], denied, ...(error ? { error } : {}) };
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ESCAPES[c]);

export function toBase64Text(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export function fromBase64Text(b64: string): string | null {
  try {
    const bin = atob(b64.replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch { return null; }
}

export function htmlFlavour(native: string, title: string, imageUrl?: string): string {
  const img = imageUrl ? `<img src="${esc(imageUrl)}" alt="${esc(title)}">` : `<span>${esc(title)}</span>`;
  return `<meta charset="utf-8"><div ${HTML_SOURCE_ATTR}="${toBase64Text(native)}" title="${esc(title)}">${img}</div>`;
}

export function nativeFromHtml(html: string): string | null {
  const m = new RegExp(`${HTML_SOURCE_ATTR}="([A-Za-z0-9+/=\\s]+)"`).exec(html);
  return m ? fromBase64Text(m[1]) : null;
}

export function imageFromHtml(html: string): string | null {
  const m = /<img\b[^>]*\bsrc="(data:image\/[a-z+]+;base64,[^"]+)"/i.exec(html);
  return m ? m[1] : null;
}

export async function dataUrlBlob(url: string): Promise<Blob | null> {
  try { return await (await fetch(url)).blob(); } catch { return null; }
}

export function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error('could not read the picture'));
    r.readAsDataURL(blob);
  });
}
