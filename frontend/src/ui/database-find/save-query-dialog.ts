import { databaseApi, type Query, type SavedQuery } from '../../engine/database-api';
import { t } from '../../i18n';
import { Dialog } from '../dialogs';
import { el, q, setDisabled, setText } from '../dom';
import { toast } from '../toast';
import { errText } from './shared';

export const cleanFolder = (s: string): string => s.split('/').map((p) => p.trim()).filter(Boolean).join('/');

class SaveQueryDialog extends Dialog {
  private readonly name = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" autocomplete="off">');
  private readonly folder = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" autocomplete="off" list="fc-dbf-folders">');
  private readonly folders = el<HTMLDataListElement>('<datalist id="fc-dbf-folders"></datalist>');
  private readonly note = el('<p class="fc-note"></p>');
  private readonly ok: HTMLButtonElement;
  private resolve: ((v: { name: string; folder: string } | null) => void) | null = null;

  constructor() {
    super(t('Save Query'), 420);
    this.field(t('Name'), this.name);
    this.field(t('Folder'), this.folder);
    this.body.append(this.folders, this.note);
    setText(this.note, t('Separate folders with a slash, for example Projects/Kinases. Leave empty for the top level.'));
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Save'), 'primary', () => this.finish({ name: this.name.value.trim(), folder: cleanFolder(this.folder.value) }));
    this.name.addEventListener('input', () => setDisabled(this.ok, !this.name.value.trim()));
    for (const i of [this.name, this.folder]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && !this.ok.disabled) { e.preventDefault(); this.ok.click(); } });
    this.onClose = () => this.finish(null);
  }

  ask(name: string, folder: string, known: string[]): Promise<{ name: string; folder: string } | null> {
    this.resolve?.(null);
    this.name.value = name;
    this.folder.value = folder;
    this.folders.replaceChildren(...known.map((f) => Object.assign(document.createElement('option'), { value: f })));
    setDisabled(this.ok, !name.trim());
    this.open(this.name);
    this.name.select();
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: { name: string; folder: string } | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: SaveQueryDialog | null = null;

export function foldersOf(list: SavedQuery[]): string[] {
  const out = new Set<string>();
  for (const s of list) {
    const parts = s.folder ? s.folder.split('/') : [];
    for (let i = 1; i <= parts.length; i++) out.add(parts.slice(0, i).join('/'));
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}

export async function askSaveQuery(db: string, query: Query, suggested: string): Promise<SavedQuery | null> {
  dialog ??= new SaveQueryDialog();
  const known = await databaseApi.queries(db).catch(() => [] as SavedQuery[]);
  const got = await dialog.ask(suggested, '', foldersOf(known));
  if (!got) return null;
  try {
    const saved = await databaseApi.saveQuery(db, got.name, got.folder, query);
    toast(t(`Saved the query "${saved.name}"`));
    return saved;
  } catch (e) {
    toast(t(`Could not save the query: ${errText(e)}`), 'error');
    return null;
  }
}
