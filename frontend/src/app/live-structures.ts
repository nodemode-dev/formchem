import { session } from '../engine/session';
import { t } from '../i18n';
import { del, get, post, request } from '../io/api';
import { live } from '../io/live';
import { toast } from '../ui/toast';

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
