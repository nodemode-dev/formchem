import { isEmpty } from '../canvas/selection';
import type { RenderDisplay } from '../canvas/types';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import type { DocumentClient } from '../engine/client-api';
import { isFragment, type FormChemDocument } from '../engine/model';
import { session } from '../engine/session';
import { t } from '../i18n';
import { del, get, post, request } from '../io/api';
import { live } from '../io/live';
import { promptName } from '../ui/dialogs';
import { setHidden, setText, setTitle } from '../ui/dom';
import { icon } from '../ui/icons';
import { flashHint } from '../ui/status';
import { toast } from '../ui/toast';
import type { ClipboardApi } from './clipboard';
import { htmlFlavour, toBase64Text, writeClipboard, type RichFlavours } from './clip-system';
import { sourceText, subsetDocument } from './embedded-source';
import { picturePng, pictureSvg } from './picture';
import { toBase64 } from './save-file';

export type LibraryKind = 'favourite' | 'recent' | 'template' | 'live';
export const LIBRARY_KINDS: readonly LibraryKind[] = ['favourite', 'recent', 'template', 'live'];

export interface LibraryItem {
  id: string;
  name: string;
  kinds: LibraryKind[];
  kind: 'structure' | 'reaction';
  smiles: string;
  inchikey: string;
  formula: string;
  mw: number | null;
  rev: number;
  svg: string;
  mol?: string;
  png?: string;
  width: number;
  height: number;
  created: string;
  modified: string;
  used?: string;
  tags: string[];
  method?: string;
  [extra: string]: unknown;
}

export interface LibraryIndex { format: string; format_version: number; updated: string; items: LibraryItem[] }

export interface LiveObject {
  format: 'formai-structure';
  format_version: number;
  id: string;
  rev: number;
  app: string;
  name: string;
  kind: 'structure' | 'reaction';
  smiles: string;
  inchikey: string;
  svg: string;
  molfile: string;
  width: number;
  height: number;
  [extra: string]: unknown;
}

export interface LiveLink { doc: string; id: string; rev: number; from: string; name: string }

export interface ItemPictures { svg: string; png?: string; width: number; height: number }

export const LIVE_MIME = 'application/x-formai-structure+json';
export const WEB_LIVE_MIME = `web ${LIVE_MIME}`;
export const LIVE_HTML_ATTR = 'data-formai-structure';
const BASE = '/api/structures';
const one = (id: string): string => `${BASE}/${encodeURIComponent(id)}`;

export const structuresApi = {
  list: (kind?: LibraryKind): Promise<LibraryIndex> => get<LibraryIndex>(kind ? `${BASE}?kind=${kind}` : BASE),
  add: (body: { source: unknown; name?: string; kinds: LibraryKind[] } & Partial<ItemPictures>): Promise<LibraryItem> => post<LibraryItem>(BASE, body),
  change: async (id: string, body: { name?: string; kinds?: LibraryKind[]; tags?: string[]; used?: boolean }): Promise<LibraryItem | { deleted: string }> => {
    const res = await request(one(id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { detail?: string }).detail || res.statusText);
    return res.json() as Promise<LibraryItem | { deleted: string }>;
  },
  remove: (id: string): Promise<{ deleted: string }> => del<{ deleted: string }>(one(id)),
  object: (id: string): Promise<LiveObject> => get<LiveObject>(`${one(id)}/object`),
  open: (body: { id?: string; object?: unknown; from?: string }): Promise<LiveLink> => post<LiveLink>(`${BASE}/open`, body),
  save: (id: string, body: { doc: string } & Partial<ItemPictures>): Promise<LibraryItem> => post<LibraryItem>(`${one(id)}/save`, body),
  links: (): Promise<{ links: LiveLink[] }> => get<{ links: LiveLink[] }>(`${BASE}/links`),
  pictureUrl: (item: Pick<LibraryItem, 'id' | 'rev'>): string => `${one(item.id)}/picture.svg?rev=${item.rev}`,
};

const links = new Map<string, LiveLink>();
const linkFns = new Set<() => void>();
const libraryFns = new Set<() => void>();

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

export function liveLinkOf(docId: string | null | undefined): LiveLink | null {
  return docId ? links.get(docId) ?? null : null;
}

export function onLiveLinks(fn: () => void): () => void {
  linkFns.add(fn);
  return () => { linkFns.delete(fn); };
}

export function onLibraryChanged(fn: () => void): () => void {
  libraryFns.add(fn);
  return () => { libraryFns.delete(fn); };
}

export function libraryChanged(): void {
  for (const fn of [...libraryFns]) fn();
}

function setLink(link: LiveLink): void {
  links.set(link.doc, link);
  for (const fn of [...linkFns]) fn();
}

function dropLink(docId: string): void {
  if (links.delete(docId)) for (const fn of [...linkFns]) fn();
}

async function show(link: LiveLink): Promise<void> {
  setLink(link);
  const client = await session.attach(link.doc);
  session.activate(client.id);
}

export async function openLiveStructure(target: { id?: string; object?: unknown; from?: string }): Promise<LiveLink | null> {
  try {
    const link = await structuresApi.open(target);
    await show(link);
    libraryChanged();
    return link;
  } catch (e) {
    toast(`${t('Could not open the live structure')}: ${errText(e)}`, 'error');
    return null;
  }
}

export function deepLinkTarget(url: string): { id: string; from?: string } | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'formai:') return null;
  const host = u.host || u.pathname.replace(/^\/+/, '').split('/')[0];
  const path = u.host ? u.pathname : `/${u.pathname.replace(/^\/+/, '').split('/').slice(1).join('/')}`;
  if (host !== 'formchem' || path.replace(/\/+$/, '') !== '/edit') return null;
  const id = u.searchParams.get('id') ?? '';
  if (!/^s[a-z0-9]{10}$/.test(id)) return null;
  const from = u.searchParams.get('from') ?? '';
  return from ? { id, from } : { id };
}

export function handleDeepLink(url: string): boolean {
  const target = deepLinkTarget(url);
  if (!target) return false;
  void openLiveStructure(target);
  return true;
}

export interface LiveDeps {
  view: CanvasView;
  clip: ClipboardApi;
  homeOpen(): boolean;
  display?(): RenderDisplay;
  docSlot?: HTMLElement;
  leaveHome?(): void;
}

export interface Snapshot { client: DocumentClient; doc: FormChemDocument }

const PNG_WIDTH = 512;
const NEED_STRUCTURE = 'Draw or select a structure first';

export function hasStructure(doc: FormChemDocument): boolean {
  return Object.values(doc.objects).some((o) => isFragment(o) && Object.keys(o.atoms).length > 0);
}

export function snapshotOf(view: CanvasView, homeOpen: () => boolean, whole = false): Snapshot | null {
  const client = view.client;
  const page = view.page();
  if (!client || !page || homeOpen()) return null;
  const sel = view.selection();
  const pick = whole || isEmpty(sel) ? null : sel;
  const doc = subsetDocument(client.doc, page.id, pick, pick ? 'selection' : 'page');
  return hasStructure(doc) ? { client, doc } : null;
}

export async function picturesOf(snap: Snapshot, display?: RenderDisplay): Promise<ItemPictures> {
  const derived = snap.client.derived;
  const base = { scale: 1, margin: 4, background: 'transparent' as const, embedSource: true, ...(display ? { display } : {}) };
  const pic = await pictureSvg(snap.doc, derived, { ...base, fonts: 'subset' });
  let png: string | undefined;
  try {
    const full = await pictureSvg(snap.doc, derived, { ...base, fonts: 'full' });
    png = toBase64(await picturePng(full, (PNG_WIDTH / Math.max(1, full.width)) * 72, 'transparent', snap.doc));
  } catch {
    png = undefined;
  }
  return { svg: pic.svg, width: +pic.width.toFixed(1), height: +pic.height.toFixed(1), ...(png ? { png } : {}) };
}

export function liveHtml(obj: LiveObject, native: string): string {
  const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
  const img = `<img ${LIVE_HTML_ATTR}="${toBase64Text(JSON.stringify(obj))}" src="data:image/svg+xml;base64,${toBase64Text(obj.svg)}" width="${Math.round(obj.width * 4 / 3)}" height="${Math.round(obj.height * 4 / 3)}" alt="${esc(obj.name || obj.smiles)}">`;
  const outer = htmlFlavour(native, obj.name || obj.smiles);
  return outer.replace(/<span>[^<]*<\/span>/, img);
}

export async function copyLiveStructure(deps: LiveDeps): Promise<boolean> {
  const snap = snapshotOf(deps.view, deps.homeOpen);
  if (!snap) { toast(t(NEED_STRUCTURE)); return false; }
  const native = sourceText(snap.doc);
  const pics = picturesOf(snap, deps.display?.());
  const item = pics.then((p) => structuresApi.add({ source: JSON.parse(native) as unknown, kinds: ['live', 'recent'], ...p }));
  const obj = item.then((it) => structuresApi.object(it.id));
  const pngBlob = pics.then((p) => {
    if (!p.png) return null;
    const bin = atob(p.png);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'image/png' });
  });
  const rich: RichFlavours = {
    [WEB_LIVE_MIME]: obj.then((o) => JSON.stringify(o)),
    'image/svg+xml': obj.then((o) => o.svg),
    'image/png': pngBlob,
    'text/html': obj.then((o) => liveHtml(o, native)),
    'text/plain': obj.then((o) => o.smiles || null),
    'chemical/x-mdl-molfile': obj.then((o) => o.molfile || null),
  };
  const title = snap.client.doc.title || t('Untitled');
  const res = await writeClipboard({ html: htmlFlavour(native, title), native }, rich);
  try {
    const done = await item;
    libraryChanged();
    if (!res.ok) { toast(`${t('Could not copy to the clipboard')}${res.error ? `: ${res.error}` : ''}`, 'error'); return false; }
    flashHint(t(`Copied ${done.name} as a live structure`));
    return true;
  } catch (e) {
    toast(`${t('Could not make the live structure')}: ${errText(e)}`, 'error');
    return false;
  }
}

export async function addToLibrary(deps: LiveDeps, kinds: LibraryKind[], name?: string): Promise<LibraryItem | null> {
  const snap = snapshotOf(deps.view, deps.homeOpen);
  if (!snap) { toast(t(NEED_STRUCTURE)); return null; }
  try {
    const pics = await picturesOf(snap, deps.display?.());
    const item = await structuresApi.add({ source: JSON.parse(sourceText(snap.doc)) as unknown, kinds, ...(name ? { name } : {}), ...pics });
    libraryChanged();
    return item;
  } catch (e) {
    toast(`${t('Could not add the structure to the library')}: ${errText(e)}`, 'error');
    return null;
  }
}

function suggestedName(view: CanvasView): string {
  const doc = view.client?.doc;
  if (!doc) return '';
  const sel = view.selection();
  for (const o of Object.values(doc.objects)) {
    if (!isFragment(o) || !o.name) continue;
    if (isEmpty(sel) || sel.objects.has(o.id) || Object.keys(o.atoms).some((a) => sel.atoms.has(`${o.id}/${a}`))) return o.name;
  }
  return doc.title && doc.title !== 'Untitled' ? doc.title : '';
}

export async function starStructure(deps: LiveDeps): Promise<boolean> {
  const item = await addToLibrary(deps, ['favourite']);
  if (item) flashHint(t(`Starred ${item.name} in the structure library`));
  return !!item;
}

export async function saveTemplateToLibrary(deps: LiveDeps, given?: string): Promise<boolean> {
  if (!snapshotOf(deps.view, deps.homeOpen)) { toast(t(NEED_STRUCTURE)); return false; }
  const name = typeof given === 'string' && given.trim() ? given.trim() : await promptName(t('Save as Template'), suggestedName(deps.view), t('Save'), t('Name'));
  if (!name) return false;
  const item = await addToLibrary(deps, ['template'], name);
  if (item) flashHint(t(`Saved ${item.name} as a template in the structure library`));
  return !!item;
}

export function liveActive(): LiveLink | null {
  return liveLinkOf(session.active?.id);
}

export async function saveLive(deps: LiveDeps): Promise<boolean> {
  const client = session.active;
  const link = liveLinkOf(client?.id);
  if (!client || !link) return false;
  const page = (deps.view.client === client ? deps.view.page() : null) ?? client.doc.pages[0];
  if (!page) return false;
  const snap: Snapshot = { client, doc: subsetDocument(client.doc, page.id, null, 'page') };
  if (!hasStructure(snap.doc)) { toast(t('A live structure needs a structure on the page.'), 'error'); return false; }
  try {
    const item = await structuresApi.save(link.id, { doc: client.id, ...(await picturesOf(snap, deps.display?.())) });
    setLink({ ...link, rev: item.rev, name: item.name });
    libraryChanged();
    flashHint(t(`Saved ${item.name} as live structure revision ${item.rev}`));
    return true;
  } catch (e) {
    toast(`${t('Could not save the live structure')}: ${errText(e)}`, 'error');
    return false;
  }
}

function mountLiveBadge(slot: HTMLElement): () => void {
  const badge = document.createElement('span');
  badge.className = 'fc-live-badge';
  badge.hidden = true;
  badge.innerHTML = `${icon('link', 12)}<span class="fc-live-badge-text"></span>`;
  const text = badge.querySelector<HTMLElement>('.fc-live-badge-text')!;
  slot.appendChild(badge);
  const sync = (): void => {
    const link = liveActive();
    setHidden(badge, !link);
    if (!link) return;
    setText(text, link.from ? t(`Live structure from ${link.from}`) : t('Live structure'));
    setTitle(badge, t(`Saving writes library item ${link.id}, now at revision ${link.rev}; Save As makes an ordinary copy.`));
  };
  const offs = [session.onActive(sync), onLiveLinks(sync)];
  return () => { for (const off of offs) off(); badge.remove(); };
}

export function mountLiveStructures(deps: LiveDeps): { dispose(): void } {
  const open = (): boolean => !!deps.view.client && !deps.homeOpen();
  const defs: CommandDef[] = [
    { id: 'copy-live-structure', label: () => t('Copy As Live Structure'), group: 'Edit', icon: 'link', when: NEED_STRUCTURE,
      description: 'Copies the selection, or the whole page, as a live structure for FormDeck, FormTxt, form.md and other Form apps: the picture with the drawing inside, the molfile and SMILES, and adds it to the structure library with the live kind.',
      enabled: open, run: () => copyLiveStructure(deps) },
    { id: 'star-structure', label: () => t('Star Structure'), group: 'Structure', icon: 'pin', when: NEED_STRUCTURE, mutates: false,
      description: 'Adds the selection, or the whole drawing, to the shared structure library as a favourite that every Form app can insert.',
      enabled: open, run: () => starStructure(deps) },
    { id: 'library-save-template', label: () => t('Save as Template to Library...'), group: 'File', icon: 'template', when: NEED_STRUCTURE,
      params: { name: { type: 'string', description: 'Template name; asked when left out' } },
      description: 'Saves the selection, or the whole drawing, to the shared structure library as a template.',
      enabled: open, run: (p) => saveTemplateToLibrary(deps, typeof p?.name === 'string' ? p.name : undefined) },
    { id: 'open-live-structure', label: () => t('Edit Live Structure'), group: 'File', mutates: false,
      params: { id: { type: 'string', required: true, description: 'Library item id, s and 10 letters or digits' }, from: { type: 'string', description: 'The sibling app asking' } },
      description: 'Opens a library item as a live structure drawing; saving it updates the picture in every Form app that holds it.',
      run: (p) => {
        const id = typeof p?.id === 'string' ? p.id : '';
        if (!id) return undefined;
        return openLiveStructure({ id, ...(typeof p?.from === 'string' && p.from ? { from: p.from } : {}) }).then((l) => (l ? `Opened live structure ${l.id} rev ${l.rev} as drawing ${l.doc}` : undefined));
      } },
  ];
  const offCommands = commands.register(...defs);
  const offLinks = followLiveLinks(() => deps.leaveHome?.());
  const offBadge = deps.docSlot ? mountLiveBadge(deps.docSlot) : () => undefined;
  return { dispose: () => { offCommands(); offLinks(); offBadge(); } };
}

export function followLiveLinks(onOpened?: () => void): () => void {
  const offs = [
    live.on('live-open', (m) => {
      if (typeof m.doc !== 'string' || typeof m.id !== 'string') return;
      const link: LiveLink = { doc: m.doc, id: m.id, rev: Number(m.rev) || 1, from: typeof m.from === 'string' ? m.from : '', name: typeof m.name === 'string' ? m.name : '' };
      void show(link).then(() => onOpened?.()).catch(() => undefined);
    }),
    live.on('live-structure', (m) => {
      for (const link of links.values()) if (link.id === m.id && typeof m.rev === 'number') setLink({ ...link, rev: m.rev });
      libraryChanged();
    }),
    live.on('closed', (m) => { if (typeof m.doc === 'string') dropLink(m.doc); }),
    live.onStatus((s) => {
      if (s !== 'open') return;
      void structuresApi.links().then((r) => { for (const link of r.links ?? []) setLink(link); }).catch(() => undefined);
    }),
  ];
  return () => { for (const off of offs) off(); };
}
