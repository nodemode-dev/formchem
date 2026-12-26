import '../../styles/notebook.css';
import { databaseApi, type DatabaseChange, type Entry, type Info } from '../../engine/database-api';
import { t } from '../../i18n';
import { live } from '../../io/live';
import type { DatabaseWorkspace, DbContext, DbPane } from '../database/workspace-types';
import { Dialog } from '../dialogs';
import { el, q, setDisabled } from '../dom';
import { toast } from '../toast';
import { EntryEditor } from './entry-editor';
import { EntryList } from './entry-list';
import type { EntryTemplate } from './notebook-api';
import { bar } from './scheme-view';

export const NOTEBOOK_VIEW = 'notebook';
const TEMPLATES: EntryTemplate[] = ['blank', 'reaction', 'analysis', 'purification'];

let workspace: DatabaseWorkspace | null = null;
let pane: NotebookPane | null = null;

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

function templateLabel(name: EntryTemplate): string {
  switch (name) {
    case 'reaction': return t('Reaction');
    case 'analysis': return t('Analysis');
    case 'purification': return t('Purification');
    default: return t('Blank');
  }
}

class NewEntryDialog extends Dialog {
  private readonly name = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="true">');
  private readonly template = el<HTMLSelectElement>(`<select class="fc-input">${TEMPLATES.map((n) => `<option value="${n}"></option>`).join('')}</select>`);
  private readonly ok: HTMLButtonElement;
  private resolve: ((v: { title: string; template: EntryTemplate } | null) => void) | null = null;

  constructor() {
    super(t('New Entry'), 420);
    this.field(t('Title'), this.name);
    this.field(t('Template'), this.template);
    TEMPLATES.forEach((n, i) => { this.template.options[i].textContent = templateLabel(n); });
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Create'), 'primary', () => this.submit());
    this.name.addEventListener('input', () => setDisabled(this.ok, !this.name.value.trim()));
    this.name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.submit(); } });
    this.onClose = () => this.finish(null);
  }

  ask(): Promise<{ title: string; template: EntryTemplate } | null> {
    this.resolve?.(null);
    this.name.value = '';
    setDisabled(this.ok, true);
    this.open(this.name);
    return new Promise((r) => { this.resolve = r; });
  }

  private submit(): void {
    const title = this.name.value.trim();
    if (title) this.finish({ title, template: this.template.value as EntryTemplate });
  }

  private finish(v: { title: string; template: EntryTemplate } | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let newDialog: NewEntryDialog | null = null;

export class NotebookPane implements DbPane {
  readonly root: HTMLElement;
  readonly list: EntryList;
  readonly editor: EntryEditor;
  private info: Info | null = null;
  private selected: string | null = null;
  private readonly offLive: () => void;
  private stale = false;
  private shown = false;

  constructor(host: HTMLElement, private readonly ctx: DbContext) {
    this.root = el(`<div class="fc-nb" hidden><div class="fc-nb-side"></div><div class="fc-nb-main"></div></div>`);
    this.list = new EntryList({ select: (uid) => this.select(uid), failed: (m) => toast(t(`Could not list the entries: ${m}`), 'error') });
    this.editor = new EntryEditor({
      db: () => this.info?.db ?? null,
      readonly: () => !!this.info?.readonly,
      openRecord: (uid) => this.ctx.openRecord(uid),
      leave: () => workspace?.hide(),
      back: () => showNotebook(),
      changed: () => this.list.refresh(),
    });
    q(this.root, '.fc-nb-side').appendChild(this.list.root);
    q(this.root, '.fc-nb-main').appendChild(this.editor.root);
    host.appendChild(this.root);
    const offChange = live.on('database', (m) => this.onLive(m as unknown as DatabaseChange));
    const offReopen = live.onReopen(() => { if (this.info) this.onLive({ t: 'database', db: this.info.db, change: 'entries' }); });
    this.offLive = () => { offChange(); offReopen(); };
    this.setDb(ctx.info());
  }

  show(): void {
    this.root.hidden = false;
    this.shown = true;
    if (this.stale) { this.stale = false; this.list.refresh(); void this.editor.reload(); }
  }

  hide(): void {
    this.root.hidden = true;
    this.shown = false;
    void this.editor.flush();
  }

  setDb(info: Info | null): void {
    const changed = (info?.db ?? null) !== (this.info?.db ?? null);
    const lock = (info?.readonly ?? false) !== (this.info?.readonly ?? false);
    this.info = info;
    if (changed) {
      void this.editor.flush();
      this.selected = null;
      this.list.setDb(info?.db ?? null);
      this.list.setSelected(null);
      void this.editor.load(null);
    } else if (lock) {
      this.editor.apply(this.editor.current());
    }
  }

  dispose(): void {
    this.offLive();
    this.root.remove();
    if (pane === this) pane = null;
  }

  db(): Info | null { return this.info; }
  entry(): Entry | null { return this.editor.current(); }

  select(uid: string): void {
    if (uid === this.selected) return;
    this.selected = uid;
    this.list.setSelected(uid);
    void this.editor.load(uid);
  }

  async newEntry(): Promise<void> {
    const info = this.info;
    if (!info) { toast(t('Open a database first; notebook entries live inside it.'), 'error'); return; }
    if (info.readonly) { toast(t('This database is open read-only.'), 'error'); return; }
    if (!newDialog) newDialog = new NewEntryDialog();
    const got = await newDialog.ask();
    if (!got) return;
    try {
      const e = await databaseApi.addEntry(info.db, got.title, got.template);
      this.list.refresh();
      this.selected = e.uid;
      this.list.setSelected(e.uid);
      this.editor.apply(e);
    } catch (err) {
      toast(t(`Could not create the entry: ${errText(err)}`), 'error');
    }
  }

  entrySaved(e: Entry): void {
    if (e.uid === this.editor.current()?.uid) this.editor.apply(e);
    this.list.refresh();
  }

  private onLive(m: DatabaseChange): void {
    if (!this.info || m.db !== this.info.db || m.change !== 'entries') return;
    if (!this.shown) { this.stale = true; return; }
    this.list.refresh();
    if (this.selected && (!m.uids || m.uids.includes(this.selected))) void this.editor.reload();
  }
}

export function mountNotebook(host: HTMLElement, ctx: DbContext): DbPane {
  pane?.dispose();
  pane = new NotebookPane(host, ctx);
  return pane;
}

export function notebookPane(): NotebookPane | null { return pane; }

export function showNotebook(): void {
  const ws = workspace;
  if (!ws) return;
  ws.showView(NOTEBOOK_VIEW);
}

export function registerNotebookView(ws: DatabaseWorkspace): void {
  workspace = ws;
  ws.registerView({ id: NOTEBOOK_VIEW, label: t('Notebook'), icon: 'notes', order: 50, mount: mountNotebook });
  bar().bind(() => showNotebook(), (e) => pane?.entrySaved(e));
}
