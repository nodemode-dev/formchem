import { databaseApi, type ImportMode, type ImportPreview, type Info, type Job } from '../../engine/database-api';
import { t } from '../../i18n';
import type { DbContext } from '../database/workspace-types';
import { copyButtonHtml, copyText, Dialog, flashCopied, segOn, segSet } from '../dialogs';
import { el, q, setAttr, setClass, setDisabled, setHidden, setStyleVar, setText } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { desktop, pickBrowserFile, pickImportPath } from './files';
import { baseName, count, errText, fillSelect } from './shared';

const POLL_MS = 250;

type Phase = 'empty' | 'reading' | 'ready' | 'checking' | 'checked' | 'running' | 'done';

const typeName = (type: string): string => ({
  integer: t('Integer'), real: t('Real number'), text: t('Text'), richtext: t('Rich text'), datetime: t('Date and time'), boolean: t('Yes or no'),
  choice: t('Choice'), multichoice: t('Several choices'), structure: t('Structure'), reaction: t('Reaction'), image: t('Image'), file: t('File'), link: t('Link'), computed: t('Computed'),
})[type] ?? type;

class ImportDialog extends Dialog {
  private readonly choose: HTMLButtonElement;
  private readonly fileName = el('<span class="fc-dbf-imp-file"></span>');
  private readonly fileMeta = el('<span class="fc-dbf-imp-meta"></span>');
  private readonly mode = el('<div class="fc-seg" role="group"><button type="button" data-v="new"></button><button type="button" data-v="append"></button><button type="button" data-v="merge"></button></div>');
  private readonly key = el<HTMLSelectElement>('<select class="fc-input"></select>');
  private readonly stage = el('<div class="fc-dbf-imp-stage"></div>');
  private readonly table = el('<div class="fc-dbf-imp-map" role="table"></div>');
  private readonly report = el('<div class="fc-dbf-imp-report" hidden><div class="fc-dbf-imp-report-head"><span></span></div><ol class="fc-dbf-imp-report-list"></ol></div>');
  private readonly placeholder = el('<p class="fc-note fc-dbf-imp-hint"></p>');
  private readonly bar = el('<div class="fc-dbf-imp-progress"><div class="fc-dbf-imp-track"><div class="fc-dbf-imp-fill"></div></div><span class="fc-dbf-imp-say" aria-live="polite"></span></div>');
  private readonly check: HTMLButtonElement;
  private readonly go: HTMLButtonElement;
  private readonly cancel: HTMLButtonElement;
  private readonly copy: HTMLButtonElement;
  private info: Info | null = null;
  private path = '';
  private preview: ImportPreview | null = null;
  private mapping: Record<string, string> = {};
  private modeV: ImportMode = 'append';
  private phase: Phase = 'empty';
  private job: Job | null = null;
  private stop = false;

  constructor() {
    super(t('Import Records'), 640);
    this.frame.classList.add('fc-dbf-import');
    const fileRow = el('<div class="fc-dbf-imp-row"></div>');
    this.choose = el<HTMLButtonElement>(`<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button">${icon('upload', 14)}<span></span></button>`);
    setText(q(this.choose, 'span:not(.icon)'), t('Choose File...'));
    const fileText = el('<span class="fc-dbf-imp-filetext"></span>');
    fileText.append(this.fileName, this.fileMeta);
    fileRow.append(this.choose, fileText);
    this.field(t('File'), fileRow);
    const modeRow = el('<div class="fc-dbf-imp-row"></div>');
    modeRow.append(this.mode, this.key);
    this.field(t('Mode'), modeRow);
    const [bn, ba, bm] = Array.from(this.mode.querySelectorAll('button'));
    setText(bn, t('New'));
    setText(ba, t('Append'));
    setText(bm, t('Merge'));
    setAttr(this.key, 'aria-label', t('Merge on'));
    this.stage.append(this.placeholder, this.table, this.report);
    this.body.append(this.stage, this.bar);
    this.copy = el<HTMLButtonElement>(copyButtonHtml());
    setText(q(this.copy, '.fc-copy-label'), t('Copy Report'));
    q(this.report, '.fc-dbf-imp-report-head').appendChild(this.copy);
    this.cancel = this.button(t('Cancel'), 'ghost', () => { void this.onCancel(); });
    this.check = this.button(t('Check'), 'ghost', () => { void this.runJob(true); });
    this.go = this.button(t('Import'), 'primary', () => { if (this.phase === 'done') this.close(); else void this.runJob(false); });
    setAttr(this.check, 'title', t('Read the whole file without writing and count what would be added, updated and fail'));
    this.choose.addEventListener('click', () => { void this.pick(); });
    segOn(this.mode, (v) => { this.modeV = v as ImportMode; this.resetCheck(); this.sync(); });
    this.key.addEventListener('change', () => { this.resetCheck(); this.sync(); });
    this.table.addEventListener('change', (e) => {
      const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('select[data-col]');
      if (!sel) return;
      this.mapping[sel.dataset.col ?? ''] = sel.value;
      this.resetCheck();
      this.sync();
    });
    this.copy.addEventListener('click', () => { void copyText(this.reportText()).then((ok) => flashCopied(this.copy, ok, () => toast(t('Could not copy the report.'), 'error'))); });
    this.onClose = () => { this.stop = true; };
  }

  start(info: Info, path?: string): void {
    this.info = info;
    this.path = '';
    this.preview = null;
    this.mapping = {};
    this.job = null;
    this.stop = false;
    this.modeV = info.count ? 'append' : 'new';
    fillSelect(this.key, [{ value: 'structure', label: t('Structure (the duplicate rules)') }, ...info.fields.map((f) => ({ value: f.name, label: t(`Field ${f.label || f.name}`) }))], false);
    this.table.replaceChildren();
    this.setPhase('empty');
    this.open(this.choose);
    if (path) void this.load(path, baseName(path));
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    this.sync();
  }

  private resetCheck(): void {
    if (this.phase === 'checked') { this.job = null; this.setPhase('ready'); }
  }

  private sync(): void {
    const p = this.phase;
    const busy = p === 'reading' || p === 'checking' || p === 'running';
    segSet(this.mode, this.modeV);
    setDisabled(this.key, this.modeV !== 'merge' || busy || p === 'done');
    for (const b of Array.from(this.mode.querySelectorAll<HTMLButtonElement>('button'))) setDisabled(b, busy || p === 'done');
    setDisabled(this.choose, busy);
    setDisabled(this.check, !(p === 'ready' || p === 'checked') || !!this.info?.readonly);
    setDisabled(this.go, !(p === 'ready' || p === 'checked' || p === 'done') || (!!this.info?.readonly && p !== 'done'));
    setText(this.go, p === 'done' ? t('Done') : t('Import'));
    setText(this.cancel, busy && p !== 'reading' ? t('Stop') : p === 'done' ? t('Close') : t('Cancel'));
    for (const s of Array.from(this.table.querySelectorAll<HTMLSelectElement>('select'))) setDisabled(s, busy || p === 'done');
    const showReport = (p === 'done' || p === 'checked') && !!(this.job?.report.length || this.job?.notes.length);
    setHidden(this.report, !showReport);
    setHidden(this.table, showReport || !this.preview);
    setHidden(this.placeholder, !!this.preview);
    if (!this.preview) {
      setText(this.placeholder, this.info?.readonly ? t('This database is open read-only, so nothing can be imported into it.')
        : p === 'reading' ? t('Reading the file...') : t('Choose an SD, RD, SMILES, CSV, TSV or FormChem file. The columns and their detected types show here before anything is written.'));
    }
    this.progress();
  }

  private progress(): void {
    const j = this.job, total = this.preview?.count ?? 0;
    const frac = j ? (j.state === 'running' ? (total ? Math.min(1, j.read / total) : 0) : 1) : 0;
    setStyleVar(this.bar, '--frac', String(frac));
    setClass(this.bar, 'is-idle', !j);
    let say = '';
    if (j) {
      const [r, a, u, f, pc, all] = [count(j.read), count(j.added), count(j.updated), count(j.failed), Math.round(frac * 100), count(total)];
      const stage = j.state === 'running' && total ? 'pc' : j.state === 'cancelled' ? 'stopped' : j.state === 'failed' ? 'failed' : 'plain';
      if (j.dry_run) {
        say = stage === 'pc' ? t(`A check of ${r} records: ${a} would be added, ${u} updated, ${f} would fail. (${pc}% of ${all})`)
          : stage === 'stopped' ? t(`Stopped. A check of ${r} records: ${a} would be added, ${u} updated, ${f} would fail.`)
          : stage === 'failed' ? t(`The import failed. A check of ${r} records: ${a} would be added, ${u} updated, ${f} would fail.`)
          : t(`A check of ${r} records: ${a} would be added, ${u} updated, ${f} would fail.`);
      } else {
        say = stage === 'pc' ? t(`${r} records read: ${a} added, ${u} updated, ${f} failed. (${pc}% of ${all})`)
          : stage === 'stopped' ? t(`Stopped. ${r} records read: ${a} added, ${u} updated, ${f} failed.`)
          : stage === 'failed' ? t(`The import failed. ${r} records read: ${a} added, ${u} updated, ${f} failed.`)
          : t(`${r} records read: ${a} added, ${u} updated, ${f} failed.`);
      }
    } else if (this.preview) {
      say = t(`${count(this.preview.count)} records in the file. Check counts them before anything is written.`);
    }
    setText(q(this.bar, '.fc-dbf-imp-say'), say);
  }

  private async pick(): Promise<void> {
    try {
      if (desktop()) {
        const path = await pickImportPath();
        if (path) await this.load(path, baseName(path));
        return;
      }
      const file = await pickBrowserFile();
      if (!file) return;
      this.setPhase('reading');
      setText(this.fileName, file.name);
      setText(this.fileMeta, t('Uploading...'));
      const up = await databaseApi.uploadFile(file);
      await this.load(up.path, file.name);
    } catch (e) {
      this.setPhase(this.preview ? 'ready' : 'empty');
      setText(this.fileMeta, '');
      toast(t(`Could not read the file: ${errText(e)}`), 'error');
    }
  }

  private async load(path: string, name: string): Promise<void> {
    const info = this.info;
    if (!info) return;
    this.path = path;
    this.job = null;
    setText(this.fileName, name);
    setText(this.fileMeta, '');
    this.setPhase('reading');
    try {
      const pv = await databaseApi.importPreview(info.db, path);
      this.preview = pv;
      this.mapping = { ...pv.mapping };
      setText(this.fileMeta, t(`${pv.format}, ${count(pv.count)} records`));
      this.buildTable(pv, info);
      this.setPhase('ready');
    } catch (e) {
      this.preview = null;
      this.setPhase('empty');
      toast(t(`Could not read the file: ${errText(e)}`), 'error');
    }
  }

  private buildTable(pv: ImportPreview, info: Info): void {
    const head = el('<div class="fc-dbf-imp-tr is-head" role="row"><span role="columnheader"></span><span role="columnheader"></span><span role="columnheader"></span><span role="columnheader"></span></div>');
    const [h1, h2, h3, h4] = Array.from(head.children);
    setText(h1, t('Column'));
    setText(h2, t('Detected type'));
    setText(h3, t('Sample'));
    setText(h4, t('Into'));
    const body = el('<div class="fc-dbf-imp-tbody"></div>');
    for (const c of pv.columns) {
      const row = el('<div class="fc-dbf-imp-tr" role="row"><span class="fc-dbf-imp-col" role="cell"></span><span role="cell"></span><span class="fc-dbf-imp-sample" role="cell"></span><span role="cell"><select class="fc-input"></select></span></div>');
      const [a, b, s] = Array.from(row.children);
      setText(a, c.name);
      setText(b, typeName(c.type));
      const sample = c.sample.filter(Boolean).slice(0, 3).join(', ');
      setText(s, sample);
      setAttr(s as HTMLElement, 'title', sample);
      const sel = q<HTMLSelectElement>(row, 'select');
      sel.dataset.col = c.name;
      setAttr(sel, 'aria-label', t(`Where ${c.name} goes`));
      const current = this.mapping[c.name] ?? '';
      const opts = [{ value: '', label: t('Skip') }, { value: `+${c.name}`, label: t(`New field "${c.name}"`) }, ...info.fields.map((f) => ({ value: f.name, label: f.label || f.name }))];
      if (current.startsWith('+') && current !== `+${c.name}`) opts.splice(1, 0, { value: current, label: t(`New field "${current.slice(1)}"`) });
      fillSelect(sel, opts, false);
      sel.value = opts.some((o) => o.value === current) ? current : '';
      this.mapping[c.name] = sel.value;
      body.appendChild(row);
    }
    if (!pv.columns.length) body.appendChild(el(`<p class="fc-note">${t('The file has structures only, no data columns.')}</p>`));
    this.table.replaceChildren(head, body);
  }

  private async runJob(dry: boolean): Promise<void> {
    const info = this.info;
    if (!info || !this.preview || !this.path) return;
    this.stop = false;
    this.setPhase(dry ? 'checking' : 'running');
    try {
      let job = await databaseApi.importStart(info.db, {
        path: this.path, format: this.preview.format, mode: this.modeV, key: this.modeV === 'merge' ? this.key.value : undefined, mapping: this.mapping, dry_run: dry,
      });
      this.job = job;
      this.progress();
      while (job.state === 'running') {
        await new Promise((r) => window.setTimeout(r, POLL_MS));
        if (this.stop && !this.isOpen) return;
        job = await databaseApi.job(job.job);
        this.job = job;
        this.progress();
      }
      this.fillReport(job);
      this.setPhase(dry ? 'checked' : 'done');
      if (!dry && job.state === 'done') toast(t(`Imported ${count(job.added)} records, updated ${count(job.updated)}, ${count(job.failed)} failed`));
    } catch (e) {
      this.setPhase('ready');
      toast(t(`Could not import: ${errText(e)}`), 'error');
    }
  }

  private fillReport(job: Job): void {
    const failed = job.dry_run ? t(`${count(job.failed)} records would fail`) : t(`${count(job.failed)} records failed`);
    const notes = t(`Notes: ${count(job.notes.length)}`);
    setText(q(this.report, '.fc-dbf-imp-report-head span'), job.notes.length ? `${failed} · ${notes}` : failed);
    const list = q(this.report, 'ol');
    list.replaceChildren(...[...job.report, ...job.notes].map((r) => {
      const li = el('<li><span class="fc-dbf-imp-rec"></span><span></span></li>');
      setText(li.children[0], r.record ? t(`Record ${r.record}`) : t('File'));
      setText(li.children[1], t(r.reason));
      return li;
    }));
  }

  private reportText(): string {
    const j = this.job;
    if (!j) return '';
    const head = t(`Import of ${this.fileName.textContent ?? ''}: ${j.read} read, ${j.added} added, ${j.updated} updated, ${j.failed} failed`);
    return [head, ...[...j.report, ...j.notes].map((r) => `${r.record || ''}\t${r.reason}`)].join('\n');
  }

  private async onCancel(): Promise<void> {
    const j = this.job;
    if (j && j.state === 'running') {
      this.stop = true;
      try { this.job = await databaseApi.cancelJob(j.job); } catch (e) { toast(t(`Could not stop the import: ${errText(e)}`), 'error'); }
      return;
    }
    this.close();
  }
}

let dialog: ImportDialog | null = null;

export function openImport(ctx: DbContext, path?: string): void {
  const info = ctx.info();
  if (!info) { toast(t('Open a database first.')); return; }
  dialog ??= new ImportDialog();
  dialog.start(info, path);
}
