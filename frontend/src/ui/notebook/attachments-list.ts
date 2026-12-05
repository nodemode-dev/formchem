import type { Attachment } from '../../engine/database-api';
import { t } from '../../i18n';
import { el, inTauri, patchList, q, setAttr, setDisabled, setHidden, setText } from '../dom';
import { icon } from '../icons';

export interface AttachmentsHost {
  addFile(file: File): Promise<void>;
  linkPath(path: string): Promise<void>;
  open(a: Attachment): void;
}

export function sizeText(n: number | null): string {
  if (n === null || n === undefined) return '';
  if (n >= 1024 * 1024) return t(`${(n / 1024 / 1024).toFixed(1)} MB`);
  if (n >= 1024) return t(`${(n / 1024).toFixed(1)} KB`);
  return t(`${n} bytes`);
}

async function pickPath(): Promise<string | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  const found = await invoke<string | string[] | null>('plugin:dialog|open', { options: { multiple: false, directory: false, title: t('Link a File') } });
  return Array.isArray(found) ? found[0] ?? null : found;
}

export class AttachmentsList {
  readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly file: HTMLInputElement;
  private readonly addBtn: HTMLButtonElement;
  private readonly linkBtn: HTMLButtonElement;
  private items: Attachment[] = [];
  private locked = false;

  constructor(private readonly host: AttachmentsHost) {
    this.root = el(`<div class="fc-nb-atts">
<ul class="fc-nb-att-list"></ul>
<p class="fc-nb-muted fc-nb-att-empty"></p>
<div class="fc-nb-att-actions">
  <button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="add">${icon('upload', 14)}<span></span></button>
  <button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="link">${icon('link', 14)}<span></span></button>
  <input type="file" hidden>
</div>
</div>`);
    this.list = q(this.root, '.fc-nb-att-list');
    this.empty = q(this.root, '.fc-nb-att-empty');
    this.file = q<HTMLInputElement>(this.root, 'input[type="file"]');
    this.addBtn = q<HTMLButtonElement>(this.root, '[data-act="add"]');
    this.linkBtn = q<HTMLButtonElement>(this.root, '[data-act="link"]');
    setText(q(this.addBtn, 'span:not(.icon)'), t('Add File'));
    setText(q(this.linkBtn, 'span:not(.icon)'), t('Link File'));
    setAttr(this.linkBtn, 'title', t('Keep only the path and hash of a large file'));
    setText(this.empty, t('No attachments.'));
    setHidden(this.linkBtn, !inTauri());
    this.addBtn.addEventListener('click', () => this.file.click());
    this.file.addEventListener('change', () => {
      const f = this.file.files?.[0];
      this.file.value = '';
      if (f) void this.busy(() => this.host.addFile(f));
    });
    this.linkBtn.addEventListener('click', () => void this.busy(async () => {
      const path = await pickPath();
      if (path) await this.host.linkPath(path);
    }));
    this.list.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act="open"]');
      const li = b?.closest<HTMLElement>('li');
      const a = li ? this.items.find((x) => String(x.id) === li.dataset.key) : undefined;
      if (a) this.host.open(a);
    });
  }

  set(items: Attachment[], locked: boolean): void {
    this.items = items;
    this.locked = locked;
    setHidden(this.empty, items.length > 0);
    setDisabled(this.addBtn, locked);
    setDisabled(this.linkBtn, locked);
    patchList(this.list, items, {
      key: (a) => String(a.id),
      create: (a) => {
        const li = el(`<li class="fc-nb-att"><span class="fc-nb-att-icon">${icon('load', 14)}</span><span class="fc-nb-att-name"></span><span class="fc-nb-att-size"></span><span class="fc-nb-att-hash"></span><span class="fc-nb-att-kind"></span><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="open"></button></li>`);
        setText(q(li, '[data-act="open"]'), t('Open'));
        this.fill(li, a);
        return li;
      },
      update: (li, a) => this.fill(li, a),
    });
  }

  private fill(li: HTMLElement, a: Attachment): void {
    setText(q(li, '.fc-nb-att-name'), a.name);
    setText(q(li, '.fc-nb-att-size'), sizeText(a.size));
    setText(q(li, '.fc-nb-att-hash'), a.sha256 ? a.sha256.slice(0, 12) : '');
    setAttr(q(li, '.fc-nb-att-hash'), 'title', a.sha256 ? t(`SHA-256 ${a.sha256}`) : null);
    setText(q(li, '.fc-nb-att-kind'), a.linked ? t('Linked') : t('Stored'));
  }

  private async busy(fn: () => Promise<void>): Promise<void> {
    setDisabled(this.addBtn, true);
    setDisabled(this.linkBtn, true);
    try { await fn(); } finally { setDisabled(this.addBtn, this.locked); setDisabled(this.linkBtn, this.locked); }
  }
}
