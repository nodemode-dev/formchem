import { databaseApi, type Info, type KnownDatabase } from '../../engine/database-api';
import { t } from '../../i18n';
import { onAndroid, shownPath } from '../android';
import { pickBrowserFile } from '../database-find/files';
import { Dialog } from '../dialogs';
import { el, escapeHtml, inTauri, patchList, q, setAttr, setClass, setDisabled, setHidden, setText, setTitle } from '../dom';
import { icon } from '../icons';
import { errText } from './internal';

export async function pickDatabaseFile(title: string): Promise<string | null> {
  if (!inTauri()) return null;
  const { invoke } = await import('@tauri-apps/api/core');
  const found = await invoke<string | string[] | null>('plugin:dialog|open', {
    options: { directory: false, multiple: false, title, filters: [{ name: t('FormChem database'), extensions: ['fcdb'] }] },
  });
  return (Array.isArray(found) ? found[0] : found) || null;
}

const when = (s: number | null): string => (s ? new Date(s * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '');

class OpenDatabase extends Dialog {
  private readonly list = el('<div class="fc-db-known" role="listbox"></div>');
  private readonly empty = el('<p class="fc-note">' + escapeHtml(onAndroid() ? t('No databases opened yet. Choose a file.') : t('No databases opened yet. Type a path or choose a file.')) + '</p>');
  private readonly path = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false">');
  private readonly browse = el<HTMLButtonElement>(`<button class="fc-btn fc-btn-sm" type="button">${icon('folderOpen', 14)}<span>${escapeHtml(t('Choose...'))}</span></button>`);
  private readonly error = el('<p class="fc-note fc-db-dlg-error" role="alert" hidden></p>');
  private readonly ok: HTMLButtonElement;
  private resolve: ((v: Info | null) => void) | null = null;
  private known: KnownDatabase[] = [];
  private busy = false;

  constructor() {
    super(t('Open Database'), 520);
    this.body.append(el(`<div class="fc-dlg-section-title">${escapeHtml(t('Recent databases'))}</div>`), this.list, this.empty);
    const where = el('<div class="fc-db-dlg-where"></div>');
    where.append(this.path, this.browse);
    this.field(t('File'), where);
    this.body.appendChild(this.error);
    this.path.placeholder = t('Path of a .fcdb file');
    setHidden(this.browse, !inTauri() && !onAndroid());
    setHidden(this.path, onAndroid());
    this.browse.addEventListener('click', () => {
      if (onAndroid()) void pickBrowserFile('.fcdb').then((f) => { if (f) void this.go(f); });
      else void pickDatabaseFile(t('Open Database')).then((p) => { if (p) { this.path.value = p; void this.go(p); } });
    });
    this.list.addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>('[data-path]');
      if (item && !item.classList.contains('is-missing')) { this.path.value = item.dataset.path ?? ''; this.patch(); }
    });
    this.list.addEventListener('dblclick', (e) => {
      const item = (e.target as HTMLElement).closest<HTMLElement>('[data-path]');
      if (item && !item.classList.contains('is-missing')) void this.go(item.dataset.path ?? '');
    });
    this.path.addEventListener('input', () => this.patch());
    this.path.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.ok.click(); } });
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Open'), 'primary', () => void this.go(this.path.value.trim()));
    this.onClose = () => this.finish(null);
  }

  ask(): Promise<Info | null> {
    this.resolve?.(null);
    this.path.value = '';
    setHidden(this.error, true);
    this.patch();
    this.open(onAndroid() ? this.browse : this.path);
    void databaseApi.list().then((all) => {
      const open = new Set(all.open.map((o) => o.path));
      this.known = all.known.filter((k) => !open.has(k.path));
      this.patch();
    }).catch(() => undefined);
    return new Promise((r) => { this.resolve = r; });
  }

  private patch(): void {
    const fill = (n: HTMLElement, k: KnownDatabase): void => {
      setText(q(n, '.fc-db-known-name'), k.name);
      setText(q(n, '.fc-db-known-path'), shownPath(k.path));
      setText(q(n, '.fc-db-known-meta'), k.exists ? [k.count !== null ? t(`${k.count.toLocaleString()} records`) : '', when(k.opened)].filter(Boolean).join(' · ') : t('Missing'));
      setClass(n, 'is-missing', !k.exists);
      setClass(n, 'is-picked', k.path === this.path.value.trim());
      setAttr(n, 'aria-selected', String(k.path === this.path.value.trim()));
      setTitle(n, k.exists ? shownPath(k.path) : t(`${shownPath(k.path)} is no longer there`));
    };
    patchList(this.list, this.known, {
      key: (k) => k.path,
      create: (k) => {
        const n = el(`<div class="fc-db-known-item" role="option">${icon('database', 16)}<span class="fc-db-known-text"><span class="fc-db-known-name"></span><span class="fc-db-known-path"></span></span><span class="fc-db-known-meta"></span></div>`);
        n.dataset.path = k.path;
        fill(n, k);
        return n;
      },
      update: fill,
    });
    setHidden(this.empty, this.known.length > 0);
    setDisabled(this.ok, this.busy || !this.path.value.trim());
  }

  private async go(from: string | File): Promise<void> {
    if (!from || this.busy) return;
    this.busy = true;
    this.patch();
    try {
      this.finish(await (typeof from === 'string' ? databaseApi.open(from) : databaseApi.openUpload(from)));
    } catch (e) {
      setText(this.error, t(`The database did not open: ${errText(e)}`));
      setHidden(this.error, false);
    } finally {
      this.busy = false;
      this.patch();
    }
  }

  private finish(v: Info | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: OpenDatabase | null = null;

export function openDatabaseDialog(): Promise<Info | null> {
  dialog ??= new OpenDatabase();
  return dialog.ask();
}
