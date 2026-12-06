import { isEmpty, makeSelection } from '../canvas/selection';
import { commitDraft, draftFor } from '../canvas/tools/common';
import { deleteSelection } from '../canvas/tools/edit';
import { imageBox, mediaUrl, naturalSize, placeImage, uploadMedia } from '../canvas/tools/image';
import type { CanvasView } from '../canvas/view';
import { commands, IS_MAC, type CommandDef } from '../commands/registry';
import type { DocumentClient } from '../engine/client-api';
import { isFragment, newId, pageSizeFor, resolveStyle, type FormChemDocument, type Id, type Page, type Point, type StyleOverride, type TextObject } from '../engine/model';
import { session } from '../engine/session';
import { t } from '../i18n';
import { request } from '../io/api';
import { copyText, anyDialogOpen } from '../ui/dialogs';
import { flashHint } from '../ui/status';
import { toast } from '../ui/toast';
import { clipFragments, clipMeta, extractClip, fragmentsDoc, pastePlan, readClip, CLIP_MIME, type MediaMap, type PastePlan } from './clip-data';
import { clipText, isReactionClip, looksLikeName, looksLikeSmarts, parseClipText, plainText, type TextFormat } from './clip-formats';
import { clipPng, clipSvg, sourceOfPicture } from './clip-picture';
import {
  blobDataUrl,
  dataUrlBlob,
  flavoursOfTransfer,
  htmlFlavour,
  imageFromHtml,
  nativeFromHtml,
  readClipboard,
  writeClipboard,
  WEB_CLIP_MIME,
  type Flavour,
  type RichFlavours,
} from './clip-system';

export interface ClipboardDeps {
  view: CanvasView;
  homeOpen(): boolean;
  createOptions(): { preset?: string; style?: StyleOverride };
  pasteName?(text: string): Promise<boolean>;
}

export interface InsertOptions {
  label: string;
  keepStyle: boolean;
  spot?: (doc: FormChemDocument, page: Page, clip: FormChemDocument) => Point;
  alsoSelect?: PastePlan[];
}

export interface Inserted { client: DocumentClient; plan: PastePlan }

export interface ClipboardApi {
  copy(e?: ClipboardEvent): Promise<boolean>;
  cut(e?: ClipboardEvent): Promise<boolean>;
  paste(e?: ClipboardEvent): Promise<boolean>;
  insert(clip: FormChemDocument, opts: InsertOptions): Promise<Inserted | null>;
  canCopy(): boolean;
  canCut(): boolean;
  canPaste(): boolean;
}

export type Payload =
  | { kind: 'drawing'; doc: FormChemDocument; keepStyle: boolean; notes: string[]; format: string }
  | { kind: 'image'; blob: Blob }
  | { kind: 'text'; text: string };

export interface Choice { id: string; label: string; detail: string; load: () => Promise<Payload | null> }

const NEED_DRAWING = 'Open or create a drawing first';
const MEDIA_LIMIT = 16 * 1024 * 1024;
const CASCADE = 10;
const MENU_POINT_MS = 20000;

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));
const typing = (n: Element | null): boolean =>
  n instanceof HTMLInputElement || n instanceof HTMLTextAreaElement || n instanceof HTMLSelectElement || (n instanceof HTMLElement && n.isContentEditable);
const short = (s: string, n = 72): string => { const one = s.replace(/\s+/g, ' ').trim(); return one.length > n ? `${one.slice(0, n - 3)}...` : one; };
const kb = (n: number): string => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const IMAGE_MIME = /^image\/(png|jpeg|gif|webp|svg\+xml)$/;

const FORMAT_NAMES: Record<string, string> = {
  formchem: 'FormChem drawing', smiles: 'SMILES', cxsmiles: 'CXSMILES', rsmiles: 'reaction SMILES', molfile: 'molfile', molfile3000: 'molfile V3000',
  sdf: 'SD file', rxn: 'RXN', rdf: 'RD file', cml: 'CML', cdxml: 'CDXML', inchi: 'InChI', inchikey: 'InChIKey', smarts: 'SMARTS', picture: 'picture',
};
const formatName = (f: string): string => t(FORMAT_NAMES[f] ?? f);

export function describeDrawing(doc: FormChemDocument): string {
  const frags = clipFragments(doc).length;
  const total = Object.keys(doc.objects).length;
  const parts: string[] = [];
  if (frags) parts.push(`${frags} ${frags === 1 ? t('structure') : t('structures')}`);
  if (isReactionClip(doc)) parts.push(t('a reaction'));
  const other = total - frags;
  if (other > 0) parts.push(`${other} ${other === 1 ? t('other object') : t('other objects')}`);
  return parts.join(', ');
}

export function choicesOf(flavours: Flavour[], opts: { bondLength?: number } = {}): Choice[] {
  const out: Choice[] = [];
  const text = (type: string): string => flavours.find((f) => f.type === type && f.text)?.text ?? '';
  const native = text(CLIP_MIME) || text(WEB_CLIP_MIME);
  const html = text('text/html');
  const plain = text('text/plain');
  const fromHtml = html ? nativeFromHtml(html) : null;
  const drawing = (doc: FormChemDocument | null, format = 'formchem'): Payload | null => (doc ? { kind: 'drawing', doc, keepStyle: true, notes: [], format } : null);
  if (native) out.push({ id: 'native', label: t('FormChem drawing'), detail: '', load: async () => drawing(readClip(native)) });
  if (fromHtml) out.push({ id: 'html-native', label: t('FormChem drawing (from HTML)'), detail: '', load: async () => drawing(readClip(fromHtml)) });
  const htmlImage = html ? imageFromHtml(html) : null;
  if (htmlImage && !fromHtml) out.push({ id: 'html-image-source', label: t('Picture with FormChem drawing'), detail: t('from HTML'), load: async () => { const b = await dataUrlBlob(htmlImage); return b ? drawing(await sourceOfPicture(b), 'picture') : null; } });
  const images = flavours.filter((f) => f.blob && IMAGE_MIME.test(f.blob.type || f.type));
  for (const f of images) {
    out.push({ id: `source-${f.type}`, label: t('Picture with FormChem drawing'), detail: `${f.type}, ${kb(f.blob!.size)}`, load: async () => drawing(await sourceOfPicture(f.blob!), 'picture') });
  }
  const svgText = text('image/svg+xml') || (/^\s*(<\?xml[^>]*>\s*)?<svg\b/.test(plain) ? plain : '');
  if (svgText) out.push({ id: 'source-svg-text', label: t('Picture with FormChem drawing'), detail: `image/svg+xml, ${kb(svgText.length)}`, load: async () => drawing(await sourceOfPicture(svgText), 'picture') });
  if (plain && !svgText) {
    const bondLength = opts.bondLength;
    out.push({ id: 'chem-text', label: t('Structure from text'), detail: short(plain), load: async () => {
      const r = await parseClipText(plain, { bondLength });
      return r ? { kind: 'drawing', doc: r.doc, keepStyle: r.format === 'formchem', notes: r.notes, format: r.format } : null;
    } });
    if (looksLikeSmarts(plain)) {
      out.push({ id: 'smarts-text', label: t('Query from SMARTS'), detail: short(plain), load: async () => {
        const r = await parseClipText(plain, { bondLength, format: 'smarts' });
        return r ? { kind: 'drawing', doc: r.doc, keepStyle: false, notes: r.notes, format: 'smarts' } : null;
      } });
    }
  }
  for (const f of images) out.push({ id: `image-${f.type}`, label: t('Picture'), detail: `${f.type}, ${kb(f.blob!.size)}`, load: async () => ({ kind: 'image', blob: f.blob! }) });
  if (!images.length && svgText) out.push({ id: 'image-svg-text', label: t('Picture'), detail: 'image/svg+xml', load: async () => ({ kind: 'image', blob: new Blob([svgText], { type: 'image/svg+xml' }) }) });
  if (htmlImage && !images.length) out.push({ id: 'html-image', label: t('Picture'), detail: t('from HTML'), load: async () => { const b = await dataUrlBlob(htmlImage); return b ? { kind: 'image', blob: b } : null; } });
  if (plain) out.push({ id: 'text', label: t('Text'), detail: short(plain), load: async () => ({ kind: 'text', text: plain }) });
  return out;
}

function textDoc(text: string): FormChemDocument {
  const o: TextObject = { id: newId('o'), kind: 'text', x: 0, y: 0, runs: [{ t: text.replace(/\r\n?/g, '\n') }] };
  return fragmentsDoc([], 'Text', { objects: [o] });
}

export function mountClipboard(deps: ClipboardDeps): ClipboardApi {
  const { view } = deps;
  let pointer: Point | null = null;
  let menuAt: { p: Point; at: number } | null = null;
  let cascade = { key: '', n: 0 };

  view.root.addEventListener('pointermove', (e) => { if (view.client) pointer = view.toDoc(e.clientX, e.clientY); });
  view.root.addEventListener('pointerleave', () => { pointer = null; });
  view.root.addEventListener('contextmenu', (e) => { if (view.client) menuAt = { p: view.toDoc(e.clientX, e.clientY), at: performance.now() }; });

  const open = (): boolean => !!view.client && !deps.homeOpen();

  const snapshot = (): { client: DocumentClient; page: Page; clip: FormChemDocument } | null => {
    const client = view.client;
    const page = view.page();
    if (!client || !page || deps.homeOpen()) return null;
    const clip = extractClip(client.doc, page, view.selection());
    return clip ? { client, page, clip } : null;
  };

  const quickText = (client: DocumentClient, clip: FormChemDocument): string => {
    if (isReactionClip(clip)) return '';
    const frags = clipFragments(clip);
    if (!frags.length) return plainText(clip);
    const parts: string[] = [];
    for (const f of frags) {
      const live = client.doc.objects[f.id];
      const smiles = client.derived?.fragments[f.id]?.smiles;
      if (!isFragment(live) || Object.keys(live.atoms).length !== Object.keys(f.atoms).length || !smiles) return '';
      parts.push(smiles);
    }
    return parts.join('.');
  };

  const withMedia = async (client: DocumentClient, clip: FormChemDocument): Promise<FormChemDocument> => {
    const ids = Object.keys(clip.media ?? {});
    if (!ids.length) return clip;
    const data: Record<Id, string> = {};
    let total = 0;
    for (const id of ids) {
      try {
        const res = await request(`${mediaUrl(client.id)}/${encodeURIComponent(id)}`);
        if (!res.ok) continue;
        const blob = await res.blob();
        total += blob.size;
        if (total > MEDIA_LIMIT) break;
        data[id] = await blobDataUrl(blob);
      } catch { continue; }
    }
    const meta = clipMeta(clip);
    return meta ? { ...clip, meta: { ...clip.meta, clipboard: { ...meta, media: data } } } : clip;
  };

  const copyClip = async (snap: { client: DocumentClient; clip: FormChemDocument }, event?: ClipboardEvent): Promise<boolean> => {
    const { client, clip } = snap;
    const native = JSON.stringify(clip);
    const quick = quickText(client, clip);
    const title = client.doc.title || t('Untitled');
    const derived = client.derived;
    const hasChem = clipFragments(clip).length > 0;
    const png = hasChem || Object.keys(clip.objects).length ? clipPng(clip, derived).catch(() => null) : Promise.resolve(null);
    const rich: RichFlavours = {
      [WEB_CLIP_MIME]: withMedia(client, clip).then((d) => JSON.stringify(d)),
      'image/png': png,
      'image/svg+xml': clipSvg(clip, derived).catch(() => null),
      'text/html': png.then((b) => (b ? blobDataUrl(b) : undefined)).then((url) => htmlFlavour(native, title, url)).catch(() => htmlFlavour(native, title)),
    };
    if (hasChem) rich['text/plain'] = clipText(clip, 'smiles').then((r) => r.text || quick || null, () => quick || plainText(clip) || null);
    else if (quick) rich['text/plain'] = Promise.resolve(quick);
    const res = await writeClipboard({ text: quick || undefined, html: htmlFlavour(native, title), native }, rich, event);
    if (!res.ok) toast(`${t('Could not copy to the clipboard')}${res.error ? `: ${res.error}` : ''}`, 'error');
    else flashHint(`${t('Copied')}: ${describeDrawing(clip)}`);
    return res.ok;
  };

  const copy = async (event?: ClipboardEvent): Promise<boolean> => {
    const snap = snapshot();
    if (!snap) { if (view.client) toast(t('There is nothing on the page to copy.')); return false; }
    return copyClip(snap, event);
  };

  const cut = async (event?: ClipboardEvent): Promise<boolean> => {
    if (!view.client || isEmpty(view.selection())) return false;
    const snap = snapshot();
    if (!snap) return false;
    const done = copyClip(snap, event);
    const ctx = view.context;
    const d = draftFor(ctx);
    deleteSelection(d, view.selection());
    if (commitDraft(ctx, t('Cut'), d)) view.clearSelection();
    return done;
  };

  const target = async (): Promise<DocumentClient | null> => {
    if (session.active) return session.active;
    try { return await session.create(deps.createOptions()); } catch (e) {
      toast(`${t('Could not create a drawing')}: ${errText(e)}`, 'error');
      return null;
    }
  };

  const placement = (client: DocumentClient, page: Page): Point => {
    if (menuAt && performance.now() - menuAt.at < MENU_POINT_MS) { const p = menuAt.p; menuAt = null; return p; }
    if (pointer && view.client === client) return pointer;
    const r = view.root.getBoundingClientRect();
    if (view.client === client && r.width && r.height) return view.toDoc(r.left + r.width / 2, r.top + r.height / 2);
    const size = page.size === 'auto' ? pageSizeFor() : page.size;
    return [size.w / 2, size.h / 2];
  };

  const pageOf = (client: DocumentClient): Page | null => (view.client === client ? view.page() : null) ?? client.doc.pages[0] ?? null;

  const resolveMedia = async (clip: FormChemDocument, client: DocumentClient): Promise<MediaMap> => {
    const out: MediaMap = {};
    const meta = clipMeta(clip);
    for (const [id, rec] of Object.entries(clip.media ?? {})) {
      const there = client.doc.media?.[id];
      if (there && (meta?.from === client.id || (rec.sha256 && there.sha256 === rec.sha256))) { out[id] = { id, media: null }; continue; }
      let blob: Blob | null = meta?.media?.[id] ? await dataUrlBlob(meta.media[id]) : null;
      if (!blob && meta?.from) {
        try {
          const res = await request(`${mediaUrl(meta.from)}/${encodeURIComponent(id)}`);
          if (res.ok) blob = await res.blob();
        } catch { blob = null; }
      }
      if (!blob) continue;
      try {
        const sent = await uploadMedia(client.id, new File([blob], rec.name || 'picture', { type: rec.mime || blob.type }));
        out[id] = { id: sent.id, media: { ...sent.media, ...(rec.w && sent.media.w === undefined ? { w: rec.w, h: rec.h } : {}) } };
      } catch { continue; }
    }
    return out;
  };

  const insertDrawing = async (clip: FormChemDocument, keepStyle: boolean, label: string, opts: Partial<InsertOptions> = {}): Promise<Inserted | null> => {
    const client = await target();
    if (!client) return null;
    const page = pageOf(client);
    if (!page) { toast(t('The drawing has no page to insert into.'), 'error'); return null; }
    let at: Point;
    if (opts.spot) at = opts.spot(client.doc, page, clip);
    else {
      at = placement(client, page);
      const key = `${clip.id}|${client.id}|${at[0].toFixed(1)},${at[1].toFixed(1)}`;
      cascade = cascade.key === key ? { key, n: cascade.n + 1 } : { key, n: 0 };
      if (cascade.n) at = [at[0] + CASCADE * cascade.n, at[1] + CASCADE * cascade.n];
    }
    const media = clip.media && Object.keys(clip.media).length ? await resolveMedia(clip, client) : {};
    const plan = pastePlan(client.doc, page.id, clip, { at, keepStyle, media });
    if (!plan) { toast(t('There was nothing to paste.'), 'error'); return null; }
    let errors: string[] = [];
    const off = client.on((e) => { if (e.type === 'rejected') errors = e.errors; });
    const tx = client.commit(label, plan.ops);
    off();
    if (!tx) { toast(`${opts.spot ? t('Could not insert') : t('Could not paste')}: ${errors[0] ?? ''}`, 'error'); return null; }
    if (view.client === client) {
      const all = [...(opts.alsoSelect ?? []), plan];
      view.setSelection(makeSelection(all.flatMap((p) => p.atoms), all.flatMap((p) => p.bonds), all.flatMap((p) => p.objects)));
      view.focus();
    }
    return { client, plan };
  };

  const insertImage = async (blob: Blob): Promise<boolean> => {
    const client = await target();
    if (!client || view.client !== client) return false;
    const page = pageOf(client);
    if (!page) return false;
    const ext = (blob.type.split('/')[1] ?? 'png').replace('svg+xml', 'svg').replace('jpeg', 'jpg');
    const file = blob instanceof File ? blob : new File([blob], `pasted.${ext}`, { type: blob.type || 'image/png' });
    const at = placement(client, page);
    const box = imageBox([0, 0], await naturalSize(file), null);
    const id = await placeImage(view.context, [at[0] - box.w / 2, at[1] - box.h / 2], null, file);
    if (!id) return false;
    view.setSelection(makeSelection([], [], [id]));
    view.focus();
    return true;
  };

  const run = async (payload: Payload): Promise<boolean> => {
    if (payload.kind === 'image') return insertImage(payload.blob);
    if (payload.kind === 'text') return !!(await insertDrawing(textDoc(payload.text), false, t('Paste Text')));
    const ok = !!(await insertDrawing(payload.doc, payload.keepStyle, t('Paste')));
    if (ok) {
      const note = payload.notes[0];
      flashHint(`${t('Pasted')}: ${describeDrawing(payload.doc)}${payload.format !== 'formchem' ? ` (${formatName(payload.format)})` : ''}`);
      if (note) toast(note);
    }
    return ok;
  };

  const bondLength = (): number | undefined => (session.active ? resolveStyle(session.active.doc).bond_length : undefined);

  const pasteFlavours = async (flavours: Flavour[]): Promise<boolean> => {
    const choices = choicesOf(flavours, { bondLength: bondLength() });
    if (!choices.length) { toast(t('The clipboard holds nothing FormChem can paste.'), 'error'); return false; }
    for (const c of choices) {
      let payload: Payload | null = null;
      try { payload = await c.load(); } catch (e) {
        if (c.id === 'chem-text') continue;
        toast(`${t('Could not paste')}: ${errText(e)}`, 'error');
        return false;
      }
      if (!payload) continue;
      if (payload.kind === 'text') {
        if (looksLikeName(payload.text) && deps.pasteName && await deps.pasteName(payload.text)) return true;
        toast(t('No structure was found in the text, so it was pasted as text.'));
      }
      return run(payload);
    }
    toast(t('The clipboard holds nothing FormChem can paste.'), 'error');
    return false;
  };

  const paste = async (event?: ClipboardEvent): Promise<boolean> => {
    if (deps.homeOpen()) return false;
    let flavours: Flavour[];
    if (event) {
      event.preventDefault();
      flavours = flavoursOfTransfer(event.clipboardData);
      if (!flavours.length) flavours = (await readClipboard()).flavours;
    } else {
      const r = await readClipboard();
      if (!r.flavours.length) {
        toast(r.denied ? t('FormChem may not read the clipboard here. Press Ctrl+V on the canvas, or allow clipboard access for this page.').replace('Ctrl+V', IS_MAC ? 'Cmd+V' : 'Ctrl+V') : t('The clipboard is empty.'), r.denied ? 'error' : 'info');
        return false;
      }
      flavours = r.flavours;
    }
    return pasteFlavours(flavours);
  };

  const copyAs = async (format: TextFormat | 'svg' | 'png'): Promise<void> => {
    const snap = snapshot();
    if (!snap) { toast(t('There is nothing on the page to copy.')); return; }
    const { client, clip } = snap;
    let res;
    let notes: string[] = [];
    if (format === 'png') {
      const blob = clipPng(clip, client.derived);
      const html = blob.then((b) => (b ? blobDataUrl(b) : null)).then((url) => (url ? `<img src="${url}" alt="">` : null));
      res = await writeClipboard({}, { 'image/png': blob, 'text/html': html });
      if (!res.ok && !(await blob)) { toast(t('Pictures arrive with the export module of this version; it is not available in this build.'), 'error'); return; }
    } else if (format === 'svg') {
      const svg = clipSvg(clip, client.derived);
      res = await writeClipboard({}, { 'image/svg+xml': svg, 'text/plain': svg });
      if (!res.ok && !(await svg)) { toast(t('Pictures arrive with the export module of this version; it is not available in this build.'), 'error'); return; }
    } else {
      const out = clipText(clip, format);
      res = await writeClipboard({}, { 'text/plain': out.then((r) => r.text || null) });
      try {
        const done = await out;
        notes = done.notes;
        if (!done.text) { toast(t('The engine wrote no text for this format.'), 'error'); return; }
        if (!res.ok) res = { ...res, ok: await copyText(done.text) };
      } catch (e) {
        toast(`${t('Could not copy')}: ${errText(e)}`, 'error');
        return;
      }
    }
    if (!res.ok) { toast(t('Could not copy to the clipboard'), 'error'); return; }
    toast(`${t('Copied as')} ${formatName(format === 'svg' ? 'SVG' : format === 'png' ? 'PNG' : isReactionClip(clip) && format === 'smiles' ? 'rsmiles' : isReactionClip(clip) && format === 'molfile' ? 'rxn' : format)}${notes[0] ? ` (${notes[0]})` : ''}`);
  };

  const textSelected = (): boolean => {
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return false;
    return !view.root.contains(s.getRangeAt(0).commonAncestorContainer);
  };
  const ours = (e: Event): boolean => {
    if (!open() || anyDialogOpen() || typing(document.activeElement)) return false;
    return e.type.endsWith('paste') || !textSelected();
  };

  document.addEventListener('beforecopy', (e) => { if (ours(e)) e.preventDefault(); });
  document.addEventListener('beforecut', (e) => { if (ours(e) && !isEmpty(view.selection())) e.preventDefault(); });
  document.addEventListener('beforepaste', (e) => { if (ours(e)) e.preventDefault(); });
  document.addEventListener('copy', (e) => { if (ours(e)) void copy(e); });
  document.addEventListener('cut', (e) => { if (ours(e)) void cut(e); });
  let middleIn3d = -Infinity;
  document.addEventListener('pointerdown', (e) => {
    if (e.button === 1) middleIn3d = (e.target as Element | null)?.closest?.('.fc-v3d') ? performance.now() : -Infinity;
  }, { capture: true });
  document.addEventListener('paste', (e) => { if (ours(e) && performance.now() - middleIn3d > 3000) void paste(e); });
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.shiftKey || !(IS_MAC ? e.metaKey : e.ctrlKey) || typing(document.activeElement)) return;
    const k = e.key.toLowerCase();
    if (k === 'c' || k === 'x' || k === 'v') e.stopImmediatePropagation();
  }, { capture: true });

  const as = (id: string, label: string, format: TextFormat | 'svg' | 'png', description: string): CommandDef => ({
    id, label: () => t(label), group: 'Edit', icon: 'copy', description, when: NEED_DRAWING, enabled: open, run: () => copyAs(format),
  });
  const SCOPE = 'the selection, or the whole page when nothing is selected';
  commands.register(
    as('copy-smiles', 'Copy as SMILES', 'smiles', `Copies ${SCOPE}, as canonical SMILES (reaction SMILES for a reaction).`),
    as('copy-cxsmiles', 'Copy as CXSMILES', 'cxsmiles', `Copies ${SCOPE}, as CXSMILES with coordinates and enhanced stereo.`),
    as('copy-molfile', 'Copy as Molfile', 'molfile', `Copies ${SCOPE}, as an MDL molfile (V3000 when V2000 cannot hold it; RXN for a reaction).`),
    as('copy-inchi', 'Copy as InChI', 'inchi', `Copies the standard InChI of ${SCOPE}.`),
    as('copy-inchikey', 'Copy as InChIKey', 'inchikey', `Copies the standard InChIKey of ${SCOPE}.`),
    as('copy-svg', 'Copy as SVG', 'svg', `Copies ${SCOPE}, as an SVG picture with the editable drawing inside.`),
    as('copy-png', 'Copy as PNG', 'png', `Copies ${SCOPE}, as a PNG picture with the editable drawing inside.`),
    as('copy-cdxml', 'Copy as CDXML', 'cdxml', `Copies ${SCOPE}, as CDXML text.`),
    { id: 'paste-special', label: () => t('Paste Special...'), group: 'Edit', keys: ['Shift+Mod+V'], icon: 'paste', mutates: true, description: 'Lists what the clipboard holds (FormChem drawing, picture with its drawing, structure text, SMARTS, picture, text) and pastes the one the person picks at the pointer or the middle of the view, selected, as one undo step.', enabled: () => !deps.homeOpen(), run: () => pasteSpecial() },
  );

  const pasteSpecial = async (): Promise<void> => {
    const r = await readClipboard();
    if (!r.flavours.length) {
      toast(r.denied ? t('FormChem may not read the clipboard here. Allow clipboard access for this page and try again.') : t('The clipboard is empty.'), r.denied ? 'error' : 'info');
      return;
    }
    const { askPasteSpecial } = await import('../ui/paste-special-dialog');
    const choice = await askPasteSpecial(choicesOf(r.flavours, { bondLength: bondLength() }), r.flavours.map((f) => f.type));
    if (!choice) return;
    try {
      const payload = await choice.load();
      if (!payload) { toast(`${choice.label}: ${t('nothing could be read from the clipboard in this form.')}`, 'error'); return; }
      await run(payload);
    } catch (e) {
      toast(`${t('Could not paste')}: ${errText(e)}`, 'error');
    }
  };

  return {
    copy,
    cut,
    paste,
    insert: (clip, opts) => insertDrawing(clip, opts.keepStyle, opts.label, opts),
    canCopy: open,
    canCut: () => open() && !isEmpty(view.selection()),
    canPaste: () => !deps.homeOpen(),
  };
}
