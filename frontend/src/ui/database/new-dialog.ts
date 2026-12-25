import { databaseApi, type Info } from '../../engine/database-api';
import { t } from '../../i18n';
import { onAndroid } from '../android';
import { Dialog } from '../dialogs';
import { el, escapeHtml, inTauri, setDisabled, setHidden, setText } from '../dom';
import { icon } from '../icons';
import { errText } from './internal';

export async function pickFolder(title: string): Promise<string | null> {
  if (!inTauri()) return null;
  const { invoke } = await import('@tauri-apps/api/core');
  const found = await invoke<string | string[] | null>('plugin:dialog|open', { options: { directory: true, multiple: false, title } });
  return (Array.isArray(found) ? found[0] : found) || null;
}

const safeName = (s: string): string => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Database';

class NewDatabase extends Dialog {
  private readonly title = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" maxlength="200">');
  private readonly folder = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false">');
  private readonly browse = el<HTMLButtonElement>(`<button class="fc-btn fc-btn-sm" type="button">${icon('folderOpen', 14)}<span>${escapeHtml(t('Choose...'))}</span></button>`);
  private readonly note = el('<p class="fc-note fc-db-dlg-note"></p>');
  private readonly error = el('<p class="fc-note fc-db-dlg-error" role="alert" hidden></p>');
  private readonly ok: HTMLButtonElement;
  private resolve: ((v: Info | null) => void) | null = null;
  private busy = false;

  constructor() {
    super(t('New Database'), 480);
    this.field(t('Title'), this.title);
    const where = el('<div class="fc-db-dlg-where"></div>');
    where.append(this.folder, this.browse);
    setHidden(this.field(t('Folder'), where), onAndroid());
    this.body.append(this.note, this.error);
    this.folder.placeholder = t('Databases in the FormChem data folder');
    setHidden(this.browse, !inTauri());
    this.browse.addEventListener('click', () => void pickFolder(t('Choose a folder for the database')).then((p) => { if (p) { this.folder.value = p; this.patch(); } }));
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Create'), 'primary', () => void this.create());
    for (const i of [this.title, this.folder]) {
      i.addEventListener('input', () => this.patch());
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.ok.click(); } });
    }
    this.onClose = () => this.finish(null);
  }

  ask(): Promise<Info | null> {
    this.resolve?.(null);
    this.title.value = t('Compounds');
    this.folder.value = '';
    setHidden(this.error, true);
    this.patch();
    this.open(this.title);
    this.title.select();
    return new Promise((r) => { this.resolve = r; });
  }

  private target(): string | undefined {
    const dir = this.folder.value.trim().replace(/[\\/]+$/, '');
    if (!dir) return undefined;
    if (/\.fcdb$/i.test(dir)) return dir;
    const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
    return `${dir}${sep}${safeName(this.title.value)}.fcdb`;
  }

  private patch(): void {
    const name = `${safeName(this.title.value)}.fcdb`;
    const path = this.target();
    setText(this.note, path ? t(`The database is saved as ${path}`) : t(`The database is saved as ${name} in the Databases folder of your FormChem data folder.`));
    setDisabled(this.ok, this.busy || !this.title.value.trim());
  }

  private async create(): Promise<void> {
    const title = this.title.value.trim();
    if (!title || this.busy) return;
    this.busy = true;
    this.patch();
    try {
      const info = await databaseApi.create(title, this.target());
      this.finish(info);
    } catch (e) {
      setText(this.error, t(`The database was not created: ${errText(e)}`));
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

let dialog: NewDatabase | null = null;

export function newDatabaseDialog(): Promise<Info | null> {
  dialog ??= new NewDatabase();
  return dialog.ask();
}
