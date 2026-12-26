import { locale, t } from '../i18n';
import { shownPath } from './android';
import { el, escapeHtml, patchList, setClass, setText, setTitle, swapMedia } from './dom';
import { icon } from './icons';

export type ListKind = 'recent' | 'templates' | 'databases' | 'trash';

export interface LibraryItem {
  id: string;
  name: string;
  path?: string;
  modified?: number | null;
  size?: number | null;
  opened?: number | null;
  deleted?: number | null;
  exists?: boolean;
  thumb?: string;
  category?: string;
  description?: string;
  count?: number;
  [extra: string]: unknown;
}

export interface Library {
  recent: LibraryItem[];
  templates: LibraryItem[];
  databases: LibraryItem[];
  trash: LibraryItem[];
  counts: Record<ListKind, number>;
}

export const EMPTY_LIBRARY: Library = { recent: [], templates: [], databases: [], trash: [], counts: { recent: 0, templates: 0, databases: 0, trash: 0 } };

export const homeIcon = (name: string, size = 16): string => icon(name, size);

const KIND_ICON: Record<ListKind, string> = { recent: 'molecule', templates: 'template', databases: 'database', trash: 'delete' };

export function ago(seconds?: number | null): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return '';
  const diff = seconds - Date.now() / 1000;
  const abs = Math.abs(diff);
  const fmt = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  if (abs < 45) return t('just now');
  if (abs < 3600) return fmt.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return fmt.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return fmt.format(Math.round(diff / 86400), 'day');
  return new Date(seconds * 1000).toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' });
}

export function sizeLabel(bytes?: number | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '';
  const nf = new Intl.NumberFormat(locale(), { maximumFractionDigits: 1 });
  if (bytes < 1024) return `${nf.format(bytes)} B`;
  if (bytes < 1024 * 1024) return `${nf.format(bytes / 1024)} KB`;
  return `${nf.format(bytes / (1024 * 1024))} MB`;
}

function extOf(item: LibraryItem): string {
  const m = /\.([a-z0-9]{1,8})$/i.exec(item.path || item.name);
  return m ? m[1].toUpperCase() : '';
}

function metaOf(kind: ListKind, item: LibraryItem): string {
  if (kind === 'recent') {
    if (item.exists === false) return t('File not found');
    return [extOf(item), sizeLabel(item.size), ago(item.modified ?? item.opened)].filter(Boolean).join(' · ');
  }
  if (kind === 'templates') return item.category ? t(item.category) : '';
  if (kind === 'databases') return typeof item.count === 'number' ? `${new Intl.NumberFormat(locale()).format(item.count)} ${item.count === 1 ? t('structure') : t('structures')}` : '';
  const when = ago(item.deleted);
  return when ? `${t('Deleted')} ${when}` : '';
}

function blank(preview: HTMLElement, kind: ListKind): void {
  preview.classList.add('is-blank');
  preview.innerHTML = homeIcon(KIND_ICON[kind], 28);
}

export function updateCard(node: HTMLElement, kind: ListKind, item: LibraryItem): void {
  setText(node.querySelector('.fc-card-name'), item.name);
  setText(node.querySelector('.fc-card-meta'), metaOf(kind, item));
  setTitle(node, shownPath(item.path ?? '') || item.description || item.name);
  setClass(node, 'is-missing', item.exists === false);
  const img = node.querySelector<HTMLImageElement>('.fc-card-preview > img');
  if (img && item.thumb && img.getAttribute('src') !== item.thumb) void swapMedia(img, item.thumb).catch(() => undefined);
}

export function cardNode(kind: ListKind, item: LibraryItem): HTMLElement {
  const more = t('More actions');
  const n = el(`<button class="fc-card" type="button" data-kind="${kind}" data-id="${escapeHtml(item.id)}"><span class="fc-card-preview" aria-hidden="true"></span><span class="fc-card-body"><span class="fc-card-name" translate="no"></span><span class="fc-card-meta"></span></span><span class="fc-card-more" role="button" tabindex="-1" title="${escapeHtml(more)}" aria-label="${escapeHtml(more)}">${icon('more3', 16)}</span></button>`);
  const preview = n.querySelector('.fc-card-preview') as HTMLElement;
  if (item.thumb) {
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    img.onerror = () => blank(preview, kind);
    img.src = item.thumb;
    preview.appendChild(img);
  } else {
    blank(preview, kind);
  }
  updateCard(n, kind, item);
  return n;
}

export function patchCards(grid: HTMLElement, kind: ListKind, items: LibraryItem[]): void {
  patchList(grid, items, { key: (x) => x.id, create: (x) => cardNode(kind, x), update: (n, x) => updateCard(n, kind, x) });
}
