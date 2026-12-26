import { databaseApi, type Attachment, type Info, type Record_ } from '../../engine/database-api';
import { t } from '../../i18n';
import { saveBlobToDevice } from '../../app/save-file';
import { request } from '../../io/api';
import { onAndroid } from '../android';
import { copyText, Dialog } from '../dialogs';
import { el, escapeHtml, inTauri, patchList, q, setDisabled, setHidden, setText } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { builtinLabel, builtinValue, fieldLabel, fieldText } from './columns';
import { errText } from './internal';
import { openMolfileAsDrawing } from './open-drawing';
import { setThumb, thumbBox, thumbSrc } from './thumbs';

const BUILTINS = ['formula', 'mw', 'exact_mass', 'smiles', 'inchikey', 'uid', 'created', 'modified'];

const sizeText = (n: number | null): string => {
  if (n === null || n === undefined) return '';
  if (n < 1024) return t(`${n} bytes`);
  if (n < 1024 * 1024) return t(`${(n / 1024).toFixed(1)} KB`);
  return t(`${(n / 1024 / 1024).toFixed(1)} MB`);
};

async function pickPath(): Promise<string | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  const found = await invoke<string | string[] | null>('plugin:dialog|open', { options: { directory: false, multiple: false, title: t('Link a file to the record') } });
  return (Array.isArray(found) ? found[0] : found) || null;
}

function chooseFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

export interface RecordHooks { info(): Info | null; opened(): void }

class RecordDetails extends Dialog {
  private readonly pic = thumbBox('is-detail');
  private readonly facts = el('<dl class="fc-db-rec-facts"></dl>');
  private readonly values = el('<dl class="fc-db-rec-facts"></dl>');
  private readonly atts = el('<div class="fc-db-rec-atts"></div>');
  private readonly attsEmpty = el(`<p class="fc-note">${escapeHtml(t('No attachments.'))}</p>`);
  private readonly addBtn = el<HTMLButtonElement>(`<button class="fc-btn fc-btn-sm" type="button">${icon('plus', 14)}<span>${escapeHtml(t('Add File...'))}</span></button>`);
  private readonly linkBtn = el<HTMLButtonElement>(`<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button">${icon('link', 14)}<span>${escapeHtml(t('Link File...'))}</span></button>`);
  private readonly drawBtn: HTMLButtonElement;
  private hooks: RecordHooks | null = null;
  private rec: Record_ | null = null;
  private uid = '';
  private seq = 0;

  constructor() {
    super(t('Record'), 760);
    this.frame.classList.add('fc-db-rec-dlg');
    const left = el('<div class="fc-db-rec-left"></div>');
    left.append(this.pic, this.facts);
    const right = el('<div class="fc-db-rec-right"></div>');
    const attHead = el(`<div class="fc-db-rec-head"><span class="fc-dlg-section-title">${escapeHtml(t('Attachments'))}</span></div>`);
    attHead.append(this.addBtn, this.linkBtn);
    right.append(el(`<div class="fc-dlg-section-title">${escapeHtml(t('Fields'))}</div>`), this.values, attHead, this.atts, this.attsEmpty);
    const split = el('<div class="fc-db-rec-split"></div>');
    split.append(left, right);
    this.body.appendChild(split);
    setHidden(this.linkBtn, !inTauri());
    this.addBtn.addEventListener('click', () => void this.addFile());
    this.linkBtn.addEventListener('click', () => void this.linkFile());
    if (onAndroid()) this.atts.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest('a');
      if (!a) return;
      e.preventDefault();
      void this.takeOut(a.href, a.getAttribute('download') || 'file');
    });
    this.facts.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-copy-text]');
      if (b) void copyText(b.dataset.copyText ?? '').then((ok) => toast(ok ? t('Copied') : t('Could not copy to the clipboard'), ok ? 'info' : 'error'));
    });
    this.button(t('Close'), 'ghost', () => this.close());
    this.drawBtn = this.button(t('Open in Drawing'), 'primary', () => void this.toDrawing());
  }

  async show(uid: string, hooks: RecordHooks): Promise<void> {
    this.hooks = hooks;
    const info = hooks.info();
    if (!info) return;
    const n = ++this.seq;
    if (uid !== this.uid) { this.rec = null; this.uid = uid; this.patch(info); }
    this.open(this.drawBtn);
    try {
      const rec = await databaseApi.record(info.db, uid);
      if (n !== this.seq) return;
      this.rec = rec;
      this.patch(info);
    } catch (e) {
      if (n === this.seq) { this.close(); toast(t(`The record could not be read: ${errText(e)}`), 'error'); }
    }
  }

  private patch(info: Info): void {
    const r = this.rec;
    this.setTitle(r ? (r.batch > 1 ? t(`Record ${r.number}, batch ${r.batch}`) : t(`Record ${r.number}`)) : t('Record'));
    setThumb(this.pic, r ? thumbSrc(info.db, r.uid, 360, r.modified) : null);
    const facts = BUILTINS.map((k) => ({ k, label: builtinLabel(k), value: r ? builtinValue(r, k) : '' }));
    patchList(this.facts, facts, {
      key: (f) => f.k,
      create: (f) => { const n = el('<div class="fc-db-rec-fact"><dt></dt><dd><span class="fc-db-rec-val" translate="no"></span><button class="fc-icon-btn" type="button" data-copy-text></button></dd></div>'); this.fillFact(n, f.label, f.value); return n; },
      update: (n, f) => this.fillFact(n, f.label, f.value),
    });
    const fields = [...info.fields].sort((a, b) => a.position - b.position);
    patchList(this.values, fields, {
      key: (f) => f.name,
      create: (f) => { const n = el('<div class="fc-db-rec-fact"><dt></dt><dd><span class="fc-db-rec-val" translate="no"></span></dd></div>'); this.fillValue(n, fieldLabel(f), r ? fieldText(f, r.values?.[f.name]) : ''); return n; },
      update: (n, f) => this.fillValue(n, fieldLabel(f), r ? fieldText(f, r.values?.[f.name]) : ''),
    });
    const atts = r?.attachments ?? [];
    patchList(this.atts, atts, {
      key: (a) => String(a.id),
      create: (a) => { const n = el(`<div class="fc-db-rec-att">${icon('fileText', 16)}<span class="fc-db-rec-att-text"><span class="fc-db-rec-att-name"></span><span class="fc-db-rec-att-meta"></span></span><a class="fc-btn fc-btn-sm fc-btn-ghost" target="_blank" rel="noopener">${escapeHtml(t('Open'))}</a></div>`); this.fillAtt(n, a, info); return n; },
      update: (n, a) => this.fillAtt(n, a, info),
    });
    setHidden(this.attsEmpty, atts.length > 0 || !r);
    for (const b of [this.addBtn, this.linkBtn]) setDisabled(b, !r || info.readonly);
    setDisabled(this.drawBtn, !r?.molfile);
  }

  private fillFact(n: HTMLElement, label: string, value: string): void {
    setText(q(n, 'dt'), label);
    setText(q(n, '.fc-db-rec-val'), value);
    const b = q(n, '[data-copy-text]');
    b.dataset.copyText = value;
    if (!b.firstElementChild) b.innerHTML = icon('copy', 13);
    b.setAttribute('title', t(`Copy ${label}`));
    b.setAttribute('aria-label', t(`Copy ${label}`));
    setHidden(b, !value);
  }

  private fillValue(n: HTMLElement, label: string, value: string): void {
    setText(q(n, 'dt'), label);
    setText(q(n, '.fc-db-rec-val'), value || '');
  }

  private fillAtt(n: HTMLElement, a: Attachment, info: Info): void {
    setText(q(n, '.fc-db-rec-att-name'), a.name);
    setText(q(n, '.fc-db-rec-att-meta'), a.linked ? t('Linked file') : [sizeText(a.size), a.sha256 ? `SHA-256 ${a.sha256.slice(0, 12)}` : ''].filter(Boolean).join('  '));
    const link = q<HTMLAnchorElement>(n, 'a');
    const url = databaseApi.attachmentUrl(info.db, a.id);
    if (link.getAttribute('href') !== url) link.setAttribute('href', url);
    link.setAttribute('download', a.name);
  }

  private async takeOut(url: string, name: string): Promise<void> {
    try {
      const res = await request(url);
      if (!res.ok) throw new Error(t(`The download answered HTTP ${res.status}`));
      const label = await saveBlobToDevice(await res.blob(), name);
      if (label) toast(`${t('Saved a copy on the device as')} ${label}`);
    } catch (e) {
      toast(t(`Could not open ${name}: ${errText(e)}`), 'error');
    }
  }

  private async addFile(): Promise<void> {
    const info = this.hooks?.info(), r = this.rec;
    if (!info || !r) return;
    const file = await chooseFile();
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) { toast(t(`${file.name} is larger than 50 MB. Link it instead of storing it.`), 'error'); return; }
    try {
      await databaseApi.addAttachment(info.db, r.uid, file);
      await this.show(r.uid, this.hooks!);
    } catch (e) {
      toast(t(`The file was not attached: ${errText(e)}`), 'error');
    }
  }

  private async linkFile(): Promise<void> {
    const info = this.hooks?.info(), r = this.rec;
    if (!info || !r) return;
    const path = await pickPath();
    if (!path) return;
    try {
      await databaseApi.linkAttachment(info.db, r.uid, path);
      await this.show(r.uid, this.hooks!);
    } catch (e) {
      toast(t(`The file was not linked: ${errText(e)}`), 'error');
    }
  }

  private async toDrawing(): Promise<void> {
    const r = this.rec, info = this.hooks?.info();
    if (!r?.molfile || !info) return;
    setDisabled(this.drawBtn, true);
    try {
      await openMolfileAsDrawing(r.molfile, t(`${info.title} ${r.number}`));
      this.close();
      this.hooks?.opened();
    } catch (e) {
      toast(t(`The structure could not be opened as a drawing: ${errText(e)}`), 'error');
    } finally {
      setDisabled(this.drawBtn, false);
    }
  }
}

let dialog: RecordDetails | null = null;

export function openRecordDialog(uid: string, hooks: RecordHooks): void {
  dialog ??= new RecordDetails();
  void dialog.show(uid, hooks);
}
