import { databaseApi, type ExportFormat, type HitList, type Info } from '../../engine/database-api';
import { t } from '../../i18n';
import { safeFileName } from '../../app/save-file';
import type { DbContext } from '../database/workspace-types';
import { onAndroid, saveToDevice } from '../android';
import { Dialog, segOn, segSet } from '../dialogs';
import { el, q, setChecked, setClass, setDisabled, setText } from '../dom';
import { toast } from '../toast';
import { desktop, downloadOnce, pickExportPath } from './files';
import { baseName, count, errText } from './shared';

type Scope = 'hitlist' | 'selection' | 'all';

const KEY = 'formchem.dbExport';
const EXT: Record<ExportFormat, string> = { sdf: 'sdf', smiles: 'smi', csv: 'csv' };
const KIND = (f: ExportFormat): string => (f === 'sdf' ? t('SD file') : f === 'smiles' ? t('SMILES file') : t('CSV table'));

interface Choice { format: ExportFormat; v3000: boolean; structureAs: 'smiles' | 'inchi' }

function remembered(): Choice {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Choice>;
    return {
      format: (['sdf', 'smiles', 'csv'] as const).find((f) => f === raw.format) ?? 'sdf',
      v3000: raw.v3000 === true,
      structureAs: raw.structureAs === 'inchi' ? 'inchi' : 'smiles',
    };
  } catch {
    return { format: 'sdf', v3000: false, structureAs: 'smiles' };
  }
}

function remember(c: Choice): void {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { return; }
}

const seg = (items: Array<[string, string]>): HTMLElement => {
  const s = el('<div class="fc-seg" role="group"></div>');
  for (const [v, label] of items) {
    const b = el<HTMLButtonElement>(`<button type="button" data-v="${v}" aria-pressed="false"></button>`);
    b.textContent = label;
    s.appendChild(b);
  }
  return s;
};

class ExportDialog extends Dialog {
  private readonly format = seg([['sdf', t('SD file')], ['smiles', t('SMILES')], ['csv', t('CSV')]]);
  private readonly scope = seg([['hitlist', ''], ['selection', ''], ['all', '']]);
  private readonly structAs = seg([['smiles', t('SMILES')], ['inchi', t('InChI')]]);
  private readonly v3000 = el<HTMLInputElement>('<input type="checkbox">');
  private readonly v3000Row: HTMLElement;
  private readonly structRow: HTMLElement;
  private readonly fieldsBox = el('<div class="fc-dbf-fieldlist" role="group"></div>');
  private readonly fieldsRow: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private choice = remembered();
  private scopeV: Scope = 'all';
  private ctx: DbContext | null = null;
  private list: HitList | null = null;

  constructor() {
    super(t('Export Records'), 480);
    this.field(t('Format'), this.format);
    this.v3000Row = el('<label class="fc-check-row"><span class="fc-check-text"></span></label>');
    this.v3000Row.prepend(this.v3000);
    setText(q(this.v3000Row, 'span'), t('Write molfiles as V3000'));
    this.body.appendChild(this.v3000Row);
    this.structRow = this.field(t('Structure column'), this.structAs);
    this.field(t('Records'), this.scope);
    this.fieldsRow = this.field(t('Fields'), this.fieldsBox);
    const all = el<HTMLButtonElement>('<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button"></button>');
    const none = el<HTMLButtonElement>('<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button"></button>');
    setText(all, t('All'));
    setText(none, t('None'));
    const tools = el('<div class="fc-dbf-fieldtools"></div>');
    tools.append(all, none);
    this.fieldsRow.appendChild(tools);
    all.addEventListener('click', () => this.tick(true));
    none.addEventListener('click', () => this.tick(false));
    this.button(t('Cancel'), 'ghost', () => this.close());
    this.ok = this.button(t('Export'), 'primary', () => { void this.run(); });
    segOn(this.format, (v) => { this.choice = { ...this.choice, format: v as ExportFormat }; this.sync(); });
    segOn(this.structAs, (v) => { this.choice = { ...this.choice, structureAs: v as 'smiles' | 'inchi' }; });
    segOn(this.scope, (v) => { this.scopeV = v as Scope; this.sync(); });
    this.v3000.addEventListener('change', () => { this.choice = { ...this.choice, v3000: this.v3000.checked }; });
  }

  start(ctx: DbContext, info: Info, list: HitList | null): void {
    this.ctx = ctx;
    this.list = list;
    const sel = ctx.selection().length;
    const [bh, bs, ba] = Array.from(this.scope.querySelectorAll<HTMLButtonElement>('button'));
    setText(bh, list ? t(`${list.name} (${count(list.count)})`) : t('Hit list'));
    setText(bs, t(`Selection (${count(sel)})`));
    setText(ba, t(`All (${count(info.count)})`));
    setDisabled(bh, !list);
    setDisabled(bs, !sel);
    this.scopeV = list ? 'hitlist' : sel ? 'selection' : 'all';
    this.fieldsBox.replaceChildren(...info.fields.filter((f) => !['image', 'file', 'structure', 'reaction'].includes(f.type)).sort((a, b) => a.position - b.position).map((f) => {
      const row = el('<label class="fc-dbf-fieldrow"><input type="checkbox" checked><span></span></label>');
      q<HTMLInputElement>(row, 'input').value = f.name;
      setText(q(row, 'span'), f.label || f.name);
      return row;
    }));
    if (!this.fieldsBox.children.length) this.fieldsBox.appendChild(el(`<p class="fc-note">${t('This database has no fields of its own yet.')}</p>`));
    setChecked(this.v3000, this.choice.v3000);
    this.sync();
    this.open(this.ok);
  }

  private tick(on: boolean): void {
    for (const b of Array.from(this.fieldsBox.querySelectorAll<HTMLInputElement>('input'))) b.checked = on;
  }

  private sync(): void {
    segSet(this.format, this.choice.format);
    segSet(this.structAs, this.choice.structureAs);
    segSet(this.scope, this.scopeV);
    const sd = this.choice.format === 'sdf', csv = this.choice.format === 'csv';
    setDisabled(this.v3000, !sd);
    setClass(this.v3000Row, 'is-off', !sd);
    setClass(this.structRow, 'is-off', !csv);
    for (const b of Array.from(this.structAs.querySelectorAll<HTMLButtonElement>('button'))) setDisabled(b, !csv);
    setClass(this.fieldsRow, 'is-off', this.choice.format === 'smiles');
  }

  private async run(): Promise<void> {
    const ctx = this.ctx, info = ctx?.info();
    if (!ctx || !info) return;
    remember(this.choice);
    const fields = Array.from(this.fieldsBox.querySelectorAll<HTMLInputElement>('input:checked')).map((b) => b.value);
    const ext = EXT[this.choice.format];
    const stem = safeFileName(this.scopeV === 'hitlist' && this.list ? `${info.title} ${this.list.name}` : info.title);
    const body = {
      format: this.choice.format,
      v3000: this.choice.format === 'sdf' ? this.choice.v3000 : undefined,
      structure_as: this.choice.format === 'csv' ? this.choice.structureAs : undefined,
      fields: this.choice.format === 'smiles' ? undefined : fields,
      hitlist: this.scopeV === 'hitlist' && this.list ? this.list.id : undefined,
      uids: this.scopeV === 'selection' ? ctx.selection() : undefined,
    };
    setDisabled(this.ok, true);
    try {
      if (desktop()) {
        const path = await pickExportPath(`${stem}.${ext}`, ext, KIND(this.choice.format));
        if (!path) return;
        const out = await databaseApi.exportTo(info.db, { ...body, path });
        this.close();
        toast(out.skipped ? t(`Exported ${count(out.written)} records to ${baseName(out.path)}; ${count(out.skipped)} skipped`) : t(`Exported ${count(out.written)} records to ${baseName(out.path)}`));
        return;
      }
      const out = await databaseApi.exportTo(info.db, body);
      if (onAndroid()) {
        const label = await saveToDevice(out.path, `${stem}.${ext}`);
        if (!label) return;
        this.close();
        toast(out.skipped ? t(`Exported ${count(out.written)} records to ${label}; ${count(out.skipped)} skipped`) : t(`Exported ${count(out.written)} records to ${label}`));
        return;
      }
      if (!out.url) throw new Error(t('The engine gave no download address.'));
      await downloadOnce(out.url, `${stem}.${ext}`);
      this.close();
      toast(out.skipped ? t(`Downloaded ${count(out.written)} records; ${count(out.skipped)} skipped`) : t(`Downloaded ${count(out.written)} records`));
    } catch (e) {
      toast(t(`Could not export: ${errText(e)}`), 'error');
    } finally {
      setDisabled(this.ok, false);
    }
  }
}

let dialog: ExportDialog | null = null;

export async function openExport(ctx: DbContext, hitlist?: number | null): Promise<void> {
  const info = ctx.info();
  if (!info) { toast(t('Open a database first.')); return; }
  const id = hitlist ?? ctx.hitlist();
  let list: HitList | null = null;
  if (id !== null && id !== undefined) list = (await databaseApi.hitlists(info.db).catch(() => [] as HitList[])).find((h) => h.id === id) ?? null;
  dialog ??= new ExportDialog();
  dialog.start(ctx, info, list);
}
