import { databaseApi, type Attachment, type Entry } from '../../engine/database-api';
import { t } from '../../i18n';
import { saveBlobToDevice } from '../../app/save-file';
import { onAndroid } from '../android';
import { promptName, segOn, segSet } from '../dialogs';
import { el, inTauri, q, setAttr, setClass, setDisabled, setHidden, setHtml, setText, setValue } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { AttachmentsList } from './attachments-list';
import { statusLabel } from './entry-list';
import { markupHtml } from './markup';
import { notebookApi, type EntryFormat, type Stoichiometry } from './notebook-api';
import { ProductsTable } from './products-table';
import { SchemeView } from './scheme-view';
import { StoichTable } from './stoich-table';
import { patchVersions, showVersion, timeText } from './versions';

const TEXT_DELAY = 600;

export interface EditorHost {
  db(): string | null;
  readonly(): boolean;
  openRecord(uid: string): void;
  leave(): void;
  back(): void;
  changed(entry: Entry): void;
}

type Patch = Partial<Pick<Entry, 'title' | 'author' | 'date' | 'procedure' | 'observations' | 'tags' | 'products'>>;
type TextPart = 'procedure' | 'observations';

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

function dateValue(seconds: number | null): string {
  if (!seconds) return '';
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

function fromDateValue(v: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 1000 : null;
}

async function save(blob: Blob, name: string): Promise<void> {
  if (onAndroid()) {
    const label = await saveBlobToDevice(blob, name);
    if (label) toast(`${t('Saved a copy on the device as')} ${label}`);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function savePath(defaultPath: string, format: EntryFormat): Promise<string | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  const filters = [{ name: format === 'html' ? t('Web page') : t('Notebook entry JSON'), extensions: [format] }];
  return invoke<string | null>('plugin:dialog|save', { options: { defaultPath, filters } });
}

export class EntryEditor {
  readonly root: HTMLElement;
  private readonly article: HTMLElement;
  private readonly none: HTMLElement;
  private readonly title: HTMLInputElement;
  private readonly date: HTMLInputElement;
  private readonly author: HTMLInputElement;
  private readonly tags: HTMLInputElement;
  private readonly number: HTMLElement;
  private readonly badge: HTMLElement;
  private readonly signed: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly signBtn: HTMLButtonElement;
  private readonly versions: HTMLElement;
  private readonly versionsNone: HTMLElement;
  private readonly texts: Record<TextPart, { area: HTMLTextAreaElement; preview: HTMLElement; seg: HTMLElement }>;
  private readonly scheme: SchemeView;
  private readonly stoich = new StoichTable();
  private readonly products: ProductsTable;
  private readonly atts: AttachmentsList;
  private entry: Entry | null = null;
  private pending: Patch = {};
  private timer = 0;
  private seq = 0;
  private saving: Promise<void> = Promise.resolve();

  constructor(private readonly host: EditorHost) {
    this.root = el(`<div class="fc-nb-editor">
<div class="fc-nb-none"><span class="fc-nb-none-icon">${icon('notes', 28)}</span><p></p></div>
<article class="fc-nb-entry" hidden>
  <header class="fc-nb-entry-head">
    <span class="fc-nb-entry-num"></span><span class="fc-nb-badge"></span>
    <span class="fc-nb-signed"></span>
    <span class="fc-nb-spacer"></span>
    <button class="fc-btn fc-btn-sm fc-btn-primary" type="button" data-act="sign">${icon('lock', 14)}<span></span></button>
    <button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="html">${icon('download', 14)}<span></span></button>
    <button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="json">${icon('code', 14)}<span></span></button>
  </header>
  <p class="fc-nb-banner" role="status" hidden>${icon('warning', 16)}<span></span></p>
  <input class="fc-nb-title" type="text" spellcheck="true">
  <div class="fc-nb-fields">
    <label class="fc-nb-field"><span data-l="date"></span><input class="fc-nb-in" type="date" data-f="date"></label>
    <label class="fc-nb-field"><span data-l="author"></span><input class="fc-nb-in" type="text" data-f="author"></label>
    <label class="fc-nb-field is-wide"><span data-l="tags"></span><input class="fc-nb-in" type="text" spellcheck="false" data-f="tags"></label>
  </div>
  <section class="fc-nb-sec" data-sec="scheme"><h3></h3></section>
  <section class="fc-nb-sec" data-sec="stoich"><h3></h3></section>
  <section class="fc-nb-sec" data-sec="procedure"><div class="fc-nb-sec-head"><h3></h3><div class="fc-seg" role="group"><button type="button" data-v="edit"></button><button type="button" data-v="preview"></button></div></div>
    <textarea class="fc-nb-text" spellcheck="true"></textarea><div class="fc-nb-preview" hidden></div></section>
  <section class="fc-nb-sec" data-sec="observations"><div class="fc-nb-sec-head"><h3></h3><div class="fc-seg" role="group"><button type="button" data-v="edit"></button><button type="button" data-v="preview"></button></div></div>
    <textarea class="fc-nb-text" spellcheck="true"></textarea><div class="fc-nb-preview" hidden></div></section>
  <section class="fc-nb-sec" data-sec="products"><h3></h3></section>
  <section class="fc-nb-sec" data-sec="attachments"><h3></h3></section>
  <section class="fc-nb-sec" data-sec="versions"><h3></h3><p class="fc-nb-muted"></p><ul class="fc-nb-ver-list"></ul></section>
</article>
</div>`);
    this.article = q(this.root, '.fc-nb-entry');
    this.none = q(this.root, '.fc-nb-none');
    this.title = q<HTMLInputElement>(this.root, '.fc-nb-title');
    this.date = q<HTMLInputElement>(this.root, '[data-f="date"]');
    this.author = q<HTMLInputElement>(this.root, '[data-f="author"]');
    this.tags = q<HTMLInputElement>(this.root, '[data-f="tags"]');
    this.number = q(this.root, '.fc-nb-entry-num');
    this.badge = q(this.root, '.fc-nb-entry-head .fc-nb-badge');
    this.signed = q(this.root, '.fc-nb-signed');
    this.banner = q(this.root, '.fc-nb-banner');
    this.signBtn = q<HTMLButtonElement>(this.root, '[data-act="sign"]');
    this.versions = q(this.root, '.fc-nb-ver-list');
    this.versionsNone = q(this.root, '[data-sec="versions"] .fc-nb-muted');
    this.scheme = new SchemeView({
      db: () => this.host.db(), entry: () => this.entry, readonly: () => this.host.readonly(),
      changed: (e) => { this.apply(e); this.host.changed(e); }, leave: () => this.host.leave(), back: () => this.host.back(),
    });
    this.products = new ProductsTable({ save: (p) => this.queue({ products: p }, 0), openRecord: (uid) => this.host.openRecord(uid) });
    this.atts = new AttachmentsList({ addFile: (f) => this.addFile(f), linkPath: (p) => this.linkPath(p), open: (a) => void this.openAttachment(a) });
    this.texts = { procedure: this.textPart('procedure'), observations: this.textPart('observations') };
    this.labels();
    q(this.root, '[data-sec="scheme"]').appendChild(this.scheme.root);
    q(this.root, '[data-sec="stoich"]').appendChild(this.stoich.root);
    q(this.root, '[data-sec="products"]').appendChild(this.products.root);
    q(this.root, '[data-sec="attachments"]').appendChild(this.atts.root);
    this.title.addEventListener('change', () => { if (this.title.value.trim()) this.queue({ title: this.title.value.trim() }, 0); else setValue(this.title, this.entry?.title ?? ''); });
    this.date.addEventListener('change', () => this.queue({ date: fromDateValue(this.date.value) }, 0));
    this.author.addEventListener('change', () => this.queue({ author: this.author.value.trim() || null }, 0));
    this.tags.addEventListener('change', () => this.queue({ tags: this.tags.value.split(',').map((s) => s.trim()).filter(Boolean) }, 0));
    this.signBtn.addEventListener('click', () => void this.sign());
    q(this.root, '[data-act="html"]').addEventListener('click', () => void this.exportAs('html'));
    q(this.root, '[data-act="json"]').addEventListener('click', () => void this.exportAs('json'));
    this.versions.addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest<HTMLElement>('[data-act="view"]')?.closest<HTMLElement>('li');
      const v = this.entry?.versions.find((x) => String(x.id) === li?.dataset.key);
      const db = this.host.db();
      if (v && db && this.entry) showVersion(db, this.entry.uid, v);
    });
  }

  current(): Entry | null { return this.entry; }
  schemeView(): SchemeView { return this.scheme; }

  private labels(): void {
    setText(q(this.root, '.fc-nb-none p'), t('Select an entry, or start one with New Entry.'));
    setText(q(this.signBtn, 'span:not(.icon)'), t('Sign'));
    setText(q(this.root, '[data-act="html"] span:not(.icon)'), t('Export HTML'));
    setText(q(this.root, '[data-act="json"] span:not(.icon)'), t('Export JSON'));
    setAttr(this.title, 'aria-label', t('Title'));
    this.title.placeholder = t('Title');
    setText(q(this.root, '[data-l="date"]'), t('Date'));
    setText(q(this.root, '[data-l="author"]'), t('Author'));
    setText(q(this.root, '[data-l="tags"]'), t('Tags'));
    this.tags.placeholder = t('Separate tags with commas');
    const heads: Record<string, string> = {
      scheme: t('Scheme'), stoich: t('Stoichiometry'), procedure: t('Procedure'), observations: t('Observations'),
      products: t('Products'), attachments: t('Attachments'), versions: t('Signed versions'),
    };
    for (const [k, v] of Object.entries(heads)) setText(q(this.root, `[data-sec="${k}"] h3`), v);
    setText(this.versionsNone, t('Not signed yet. Signing keeps the content and its hash here.'));
    setText(q(this.banner, 'span:not(.icon)'), t('Modified after signing. The signed content is kept in Signed versions, and the hash of the entry now differs from the signed hash.'));
  }

  private textPart(part: TextPart): { area: HTMLTextAreaElement; preview: HTMLElement; seg: HTMLElement } {
    const sec = q(this.root, `[data-sec="${part}"]`);
    const area = q<HTMLTextAreaElement>(sec, 'textarea');
    const preview = q(sec, '.fc-nb-preview');
    const seg = q(sec, '.fc-seg');
    setText(q(seg, '[data-v="edit"]'), t('Edit'));
    setText(q(seg, '[data-v="preview"]'), t('Preview'));
    setAttr(area, 'aria-label', part === 'procedure' ? t('Procedure') : t('Observations'));
    area.placeholder = t('Paragraphs, - bullets, **bold** and *italic*');
    segSet(seg, 'edit');
    segOn(seg, (v) => {
      const on = v === 'preview';
      if (on) setHtml(preview, markupHtml(area.value), area.value);
      setHidden(preview, !on);
      setHidden(area, on);
    });
    area.addEventListener('input', () => this.queue({ [part]: area.value } as Patch, TEXT_DELAY));
    area.addEventListener('blur', () => this.flush());
    return { area, preview, seg };
  }

  async load(uid: string | null): Promise<void> {
    const db = this.host.db();
    const seq = ++this.seq;
    if (!db || !uid) { this.apply(null); return; }
    if (this.entry && this.entry.uid !== uid) await this.flush();
    try {
      const e = await databaseApi.entry(db, uid);
      if (seq === this.seq) this.apply(e);
    } catch (e) {
      if (seq === this.seq) toast(t(`Could not open the entry: ${errText(e)}`), 'error');
    }
  }

  async reload(): Promise<void> {
    if (this.entry && !Object.keys(this.pending).length) await this.load(this.entry.uid);
  }

  apply(e: Entry | null): void {
    const switched = (e?.uid ?? null) !== (this.entry?.uid ?? null);
    this.entry = e;
    setHidden(this.article, !e);
    setHidden(this.none, !!e);
    if (!e) { this.scheme.update(null); return; }
    const locked = this.host.readonly();
    setText(this.number, t(`Entry ${e.number}`));
    setText(this.badge, statusLabel(e.status));
    this.badge.dataset.status = e.status;
    setText(this.signed, e.signed_hash ? t(`Signed by ${e.signed_by ?? ''} on ${timeText(e.signed_at)}, hash ${e.signed_hash.slice(0, 12)}`) : '');
    setAttr(this.signed, 'title', e.signed_hash ? t(`Signed hash ${e.signed_hash}`) : null);
    setHidden(this.banner, e.status !== 'modified');
    setText(q(this.signBtn, 'span:not(.icon)'), e.status === 'open' ? t('Sign') : t('Sign Again'));
    setDisabled(this.signBtn, locked);
    for (const input of [this.title, this.date, this.author, this.tags]) setDisabled(input, locked);
    setValue(this.title, e.title);
    setValue(this.date, dateValue(e.date));
    setValue(this.author, e.author ?? '');
    setValue(this.tags, e.tags.join(', '));
    for (const part of ['procedure', 'observations'] as TextPart[]) {
      const p = this.texts[part];
      if (switched || document.activeElement !== p.area) {
        if (p.area.value !== e[part] && !(part in this.pending)) p.area.value = e[part];
      }
      p.area.readOnly = locked;
      if (!p.preview.hidden) setHtml(p.preview, markupHtml(p.area.value), p.area.value);
      if (switched && !p.preview.hidden) { segSet(p.seg, 'edit'); setHidden(p.preview, true); setHidden(p.area, false); }
    }
    this.scheme.update(e);
    this.stoich.set(e.stoichiometry as Stoichiometry | null);
    if (switched || !('products' in this.pending)) this.products.set(e.products, locked);
    this.atts.set(e.attachments, locked);
    patchVersions(this.versions, e.versions);
    setHidden(this.versionsNone, e.versions.length > 0);
    setClass(this.root, 'is-readonly', locked);
  }

  private queue(patch: Patch, delay: number): void {
    if (!this.entry || this.host.readonly()) return;
    Object.assign(this.pending, patch);
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), delay);
  }

  flush(): Promise<void> {
    window.clearTimeout(this.timer);
    const db = this.host.db(), e = this.entry;
    const body = this.pending;
    if (!db || !e || !Object.keys(body).length) return this.saving;
    this.pending = {};
    this.saving = this.saving.then(async () => {
      try {
        const saved = await databaseApi.updateEntry(db, e.uid, body);
        if (this.entry?.uid === saved.uid) this.apply(saved);
        this.host.changed(saved);
      } catch (err) {
        toast(t(`Could not save the entry: ${errText(err)}`), 'error');
      }
    });
    return this.saving;
  }

  async sign(): Promise<void> {
    const db = this.host.db(), e = this.entry;
    if (!db || !e || this.host.readonly()) return;
    await this.flush();
    const by = await promptName(t(`Sign Entry ${e.number}`), e.author ?? '', t('Sign'), t('Your name'));
    if (!by) return;
    try {
      const signed = await databaseApi.signEntry(db, e.uid, by);
      this.apply(signed);
      this.host.changed(signed);
      toast(t(`Signed entry ${signed.number}, hash ${(signed.signed_hash ?? '').slice(0, 12)}.`));
    } catch (err) {
      toast(t(`Could not sign the entry: ${errText(err)}`), 'error');
    }
  }

  async exportAs(format: EntryFormat): Promise<void> {
    const db = this.host.db(), e = this.entry;
    if (!db || !e) return;
    await this.flush();
    const picture = format === 'html' ? this.scheme.currentSvg() ?? undefined : undefined;
    try {
      if (inTauri()) {
        const path = await savePath(`Entry ${e.number} ${e.title}.${format}`.replace(/[\\/:*?"<>|]+/g, ' '), format);
        if (!path) return;
        const out = await notebookApi.exportTo(db, e.uid, format, path, picture);
        toast(t(`Exported entry ${e.number} to ${out.path}.`));
      } else {
        const file = await notebookApi.download(db, e.uid, format, picture);
        await save(file.blob, file.name);
      }
    } catch (err) {
      toast(t(`Could not export the entry: ${errText(err)}`), 'error');
    }
  }

  private async addFile(file: File): Promise<void> {
    const db = this.host.db(), e = this.entry;
    if (!db || !e) return;
    try { await notebookApi.attachFile(db, e.uid, file); await this.load(e.uid); } catch (err) { toast(t(`Could not attach ${file.name}: ${errText(err)}`), 'error'); }
  }

  private async linkPath(path: string): Promise<void> {
    const db = this.host.db(), e = this.entry;
    if (!db || !e) return;
    try { await notebookApi.linkFile(db, e.uid, path); await this.load(e.uid); } catch (err) { toast(t(`Could not link the file: ${errText(err)}`), 'error'); }
  }

  private async openAttachment(a: Attachment): Promise<void> {
    const db = this.host.db();
    if (!db) return;
    try {
      const got = await notebookApi.attachment(db, a.id);
      await save(got.blob, a.name);
    } catch (err) {
      toast(t(`Could not open ${a.name}: ${errText(err)}`), 'error');
    }
  }
}
