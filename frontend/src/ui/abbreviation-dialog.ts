import { atomsByFragment } from '../canvas/selection';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import { analysisApi, type Abbreviation } from '../engine/analysis-api';
import type { Fragment } from '../engine/model';
import { t } from '../i18n';
import { del, get, post } from '../io/api';
import { Dialog } from './dialogs';
import { el, patchList, pendingClass, q, setClass, setDisabled, setHidden, setHtml, setStyleVar, setText } from './dom';
import { icon } from './icons';
import { templateThumb } from './template-thumb';
import { toast } from './toast';

export interface AbbreviationRequest {
  title: string;
  okLabel: string;
  initial?: string;
  hint?: string;
  browse?: boolean;
}

interface Preview { label: string; smiles: string; kind: string; formula: string; attachments: number; fragment: Fragment; method: string }

const LABEL = /^[A-Za-z][A-Za-z0-9()*+-]{0,15}$/;
const ROWS = 9;
const ROW_H = 30;
const PREVIEW_MS = 180;
const API = '/api/analysis/abbreviations';
const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

async function fetchPreview(label: string, smiles = ''): Promise<Preview | null> {
  const qs = new URLSearchParams(smiles ? { smiles } : { label });
  try {
    return await get<Preview>(`${API}/preview?${qs.toString()}`);
  } catch {
    return null;
  }
}

function previewBox(): HTMLElement {
  const box = el(`<div class="fc-abbr-preview" style="display:grid;grid-template-columns:120px minmax(0,1fr);gap:var(--space-3);align-items:center;height:120px">
<div class="fc-abbr-thumb" style="width:120px;height:120px;border:1px solid var(--line-2);border-radius:var(--radius-md);background:var(--surface-field);color:var(--text-primary);padding:6px;box-sizing:border-box"></div>
<div style="display:grid;gap:4px;align-content:center;min-width:0"><span class="fc-abbr-formula" translate="no" style="font:600 var(--fc-13)/1.3 var(--font-mono);color:var(--text-primary)"></span><span class="fc-note fc-abbr-kind"></span><span class="fc-note fc-abbr-points"></span><span class="fc-note fc-abbr-smiles" translate="no" style="font-family:var(--font-mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span></div>
</div>`);
  return box;
}

function paintPreview(box: HTMLElement, p: Preview | null, empty: string): void {
  const svg = p ? templateThumb([p.fragment], [p.fragment.id]) : '';
  setHtml(q(box, '.fc-abbr-thumb'), svg, p ? `p:${p.smiles}` : 'blank');
  setText(q(box, '.fc-abbr-formula'), p ? p.formula : '');
  const kind = !p ? empty : p.kind === 'condensed' ? t('Read as a condensed formula') : p.kind === 'library' ? t('Library abbreviation') : t('Structure');
  setText(q(box, '.fc-abbr-kind'), kind);
  setText(q(box, '.fc-abbr-points'), p && p.attachments > 1 ? t(`${p.attachments} ordered attachment points`) : '');
  setText(q(box, '.fc-abbr-smiles'), p ? p.smiles : '');
}

export const validAbbreviation = (s: string): boolean => LABEL.test(s.trim());

class AbbreviationDialog extends Dialog {
  private readonly name: HTMLInputElement;
  private readonly hint: HTMLElement;
  private readonly filter: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private readonly preview = previewBox();
  private readonly remove: HTMLButtonElement;
  private readonly cancel: HTMLButtonElement;
  private all: Abbreviation[] = [];
  private loaded = false;
  private browse = false;
  private raf = 0;
  private timer = 0;
  private ticket = 0;
  private shown = '';
  private resolve: ((v: string | null) => void) | null = null;

  constructor() {
    super(t('Abbreviation'), 460);
    this.name = el<HTMLInputElement>('<input class="fc-input fc-abbr-name" type="text" spellcheck="false" autocomplete="off" translate="no">');
    this.field(t('Label'), this.name);
    this.hint = el('<p class="fc-note fc-abbr-hint"></p>');
    this.body.appendChild(this.hint);
    this.body.appendChild(this.preview);
    const lib = el(`<div class="fc-abbr-lib">
<label class="fc-search">${icon('search', 14)}<input type="search" spellcheck="false" autocomplete="off"></label>
<div class="fc-abbr-list" role="listbox"></div>
<p class="fc-note fc-abbr-empty" hidden></p>
</div>`);
    this.filter = q<HTMLInputElement>(lib, 'input');
    this.filter.placeholder = t('Search the library');
    this.list = q(lib, '.fc-abbr-list');
    this.list.style.setProperty('--fc-abbr-rows', String(ROWS));
    for (let i = 0; i < ROWS; i++) this.list.appendChild(el(`<div class="fc-abbr-skel" data-key="~${i}" aria-hidden="true"></div>`));
    this.empty = q(lib, '.fc-abbr-empty');
    this.body.appendChild(lib);
    this.list.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('.fc-abbr-row');
      if (!row?.dataset.key) return;
      this.name.value = row.dataset.key;
      this.sync();
      this.name.focus();
    });
    this.list.addEventListener('dblclick', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('.fc-abbr-row');
      if (row?.dataset.key) this.finish(row.dataset.key);
    });
    this.filter.addEventListener('input', () => { this.list.scrollTop = 0; this.paint(); });
    this.list.addEventListener('scroll', () => {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); });
    }, { passive: true });
    this.name.addEventListener('input', () => this.sync());
    this.name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!this.ok.disabled) this.ok.click(); } });
    this.remove = this.button(t('Remove from My Library'), 'danger', () => { void this.removeChosen(); });
    this.cancel = this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('OK'), 'primary', () => this.finish(this.browse ? null : this.name.value.trim()));
    this.onClose = () => this.finish(null);
  }

  ask(req: AbbreviationRequest): Promise<string | null> {
    this.resolve?.(null);
    this.browse = !!req.browse;
    this.setTitle(req.title);
    setText(this.ok, req.okLabel);
    setHidden(this.cancel, this.browse);
    setText(this.hint, req.hint ?? '');
    setHidden(this.hint, !req.hint);
    this.name.value = req.initial ?? '';
    this.filter.value = '';
    this.shown = '\u0000';
    this.sync();
    this.load();
    this.open(this.name);
    this.name.select();
    return new Promise((r) => { this.resolve = r; });
  }

  reload(): void {
    this.loaded = false;
    if (this.isOpen) this.load(true);
  }

  private async removeChosen(): Promise<void> {
    const label = this.name.value.trim();
    try {
      await del(`${API}/${encodeURIComponent(label)}`);
      toast(t(`Removed ${label} from your abbreviation library.`));
      this.name.value = '';
      this.reload();
      this.sync();
    } catch (e) {
      toast(errText(e), 'error');
    }
  }

  private schedulePreview(): void {
    const label = this.name.value.trim();
    if (label === this.shown) return;
    this.shown = label;
    window.clearTimeout(this.timer);
    const mine = ++this.ticket;
    if (!label || !validAbbreviation(label)) {
      paintPreview(this.preview, null, label ? '' : t('Pick an entry or type a label to see its structure.'));
      return;
    }
    this.timer = window.setTimeout(() => {
      void fetchPreview(label).then((p) => {
        if (mine !== this.ticket) return;
        paintPreview(this.preview, p, t('Not in the library and not a condensed formula: the label is kept as text.'));
      });
    }, PREVIEW_MS);
  }

  private load(fresh = false): void {
    if (this.loaded) { this.paint(); return; }
    const done = pendingClass(this.list, 200, 250);
    analysisApi.abbreviations(fresh).then((list) => {
      this.all = [...list].sort((a, b) => a.label.localeCompare(b.label));
      this.loaded = true;
    }, () => {
      setText(this.empty, t('The abbreviation library could not be loaded. You can still type a label.'));
    }).finally(() => { done(); this.sync(); });
  }

  private paint(): void {
    if (!this.loaded) {
      setHidden(this.empty, !this.empty.textContent);
      return;
    }
    const f = this.filter.value.trim().toLowerCase();
    const rows = f ? this.all.filter((a) => a.label.toLowerCase().includes(f) || a.category.toLowerCase().includes(f)) : this.all;
    const chosen = this.name.value.trim();
    const start = Math.max(0, Math.floor((this.list.scrollTop - 4) / ROW_H) - 2);
    const end = Math.min(rows.length, start + ROWS + 5);
    setStyleVar(this.list, 'padding-top', `${4 + start * ROW_H}px`);
    setStyleVar(this.list, 'padding-bottom', `${4 + (rows.length - end) * ROW_H}px`);
    patchList(this.list, rows.slice(start, end), {
      key: (a) => a.label,
      create: (a) => {
        const row = el(`<div class="fc-abbr-row" role="option"><span class="fc-abbr-label" translate="no"></span><span class="fc-abbr-rev" translate="no"></span><span class="fc-abbr-cat"></span></div>`);
        setText(q(row, '.fc-abbr-label'), a.label);
        setText(q(row, '.fc-abbr-rev'), a.reversed !== a.label ? a.reversed : '');
        setText(q(row, '.fc-abbr-cat'), a.category);
        if (a.smiles) row.title = a.smiles;
        setClass(row, 'is-user', a.source === 'user');
        return row;
      },
      update: (row, a) => { setClass(row, 'is-on', a.label === chosen); row.setAttribute('aria-selected', String(a.label === chosen)); },
    });
    setText(this.empty, t('No abbreviation matches. The label you type is used as it is.'));
    setHidden(this.empty, rows.length > 0);
  }

  private sync(): void {
    const v = this.name.value.trim();
    const ok = validAbbreviation(v);
    setDisabled(this.ok, !this.browse && !ok);
    setClass(this.name, 'is-invalid', !!v && !ok);
    setHidden(this.remove, !this.all.some((a) => a.label === v && a.source === 'user'));
    if (this.loaded) this.paint();
    this.schedulePreview();
  }

  private finish(v: string | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: AbbreviationDialog | null = null;

export function askAbbreviation(req: AbbreviationRequest): Promise<string | null> {
  dialog ??= new AbbreviationDialog();
  return dialog.ask(req);
}

const CATEGORIES: readonly [string, string][] = [
  ['user', 'My groups'], ['protecting group', 'Protecting group'], ['alkyl', 'Alkyl'], ['aryl', 'Aryl'], ['functional', 'Functional group'],
  ['silyl', 'Silyl'], ['sulfonyl', 'Sulfonyl'], ['amino acid residue', 'Amino acid residue'], ['nucleobase', 'Nucleobase'], ['ligand', 'Ligand'],
];

export interface DefineSource { body: Record<string, unknown>; count: number }

class DefineDialog extends Dialog {
  private readonly label = el<HTMLInputElement>('<input class="fc-input fc-abbr-name" type="text" spellcheck="false" autocomplete="off" translate="no" maxlength="16">');
  private readonly reversed = el<HTMLInputElement>('<input class="fc-input fc-abbr-name" type="text" spellcheck="false" autocomplete="off" translate="no" maxlength="40">');
  private readonly smiles = el<HTMLInputElement>('<input class="fc-input fc-abbr-name" type="text" spellcheck="false" autocomplete="off" translate="no">');
  private readonly smilesRow: HTMLElement;
  private readonly category = el<HTMLSelectElement>(`<select class="fc-input">${CATEGORIES.map(([v]) => `<option value="${v}"></option>`).join('')}</select>`);
  private readonly prefer = el<HTMLInputElement>('<input type="checkbox">');
  private readonly replace = el<HTMLInputElement>('<input type="checkbox">');
  private readonly note = el('<p class="fc-note"></p>');
  private readonly error = el('<p class="fc-note" role="alert" hidden style="color:var(--danger)"></p>');
  private readonly preview = previewBox();
  private readonly save: HTMLButtonElement;
  private source: DefineSource | null = null;
  private timer = 0;
  private ticket = 0;
  private resolve: ((v: string | null) => void) | null = null;

  constructor() {
    super(t('Define Abbreviation'), 460);
    this.field(t('Label'), this.label);
    this.field(t('Shown on the left as'), this.reversed);
    this.smilesRow = this.field(t('SMILES with * at the attachment'), this.smiles);
    this.field(t('Category'), this.category);
    this.body.appendChild(this.check(this.prefer, t('Prefer the abbreviation when the label is also an element symbol')));
    this.body.appendChild(this.check(this.replace, t('Replace an entry of the same name in my library')));
    this.body.appendChild(this.preview);
    this.body.appendChild(this.note);
    this.body.appendChild(this.error);
    CATEGORIES.forEach(([, text], i) => setText(this.category.options[i], t(text)));
    this.reversed.placeholder = t('same as the label');
    this.smiles.placeholder = '*C(=O)c1ccc(OC)cc1';
    this.label.addEventListener('input', () => this.sync());
    this.smiles.addEventListener('input', () => { this.sync(); this.schedule(); });
    this.body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!this.save.disabled) this.save.click(); } });
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.save = this.button(t('Add to My Library'), 'primary', () => { void this.submit(); });
    this.onClose = () => this.finish(null);
  }

  private check(input: HTMLInputElement, text: string): HTMLElement {
    const row = el('<label class="fc-check"><span></span></label>');
    row.prepend(input);
    setText(q(row, 'span'), text);
    return row;
  }

  ask(source: DefineSource | null): Promise<string | null> {
    this.resolve?.(null);
    this.source = source;
    this.label.value = '';
    this.reversed.value = '';
    this.smiles.value = '';
    this.category.value = 'user';
    this.prefer.checked = false;
    this.replace.checked = false;
    setHidden(this.smilesRow, !!source);
    setHidden(this.preview, !!source);
    setText(this.note, source ? t(`The ${source.count} selected atoms become the group; the bond to the rest of the structure is its attachment point.`) : t('Type the group as SMILES, with * where it bonds to the structure.'));
    setHidden(this.error, true);
    paintPreview(this.preview, null, t('Type SMILES to see the group.'));
    this.sync();
    this.open(this.label);
    return new Promise((r) => { this.resolve = r; });
  }

  private sync(): void {
    const ok = validAbbreviation(this.label.value) && (!!this.source || this.smiles.value.includes('*'));
    setDisabled(this.save, !ok);
    setClass(this.label, 'is-invalid', !!this.label.value.trim() && !validAbbreviation(this.label.value));
  }

  private schedule(): void {
    window.clearTimeout(this.timer);
    const mine = ++this.ticket;
    const s = this.smiles.value.trim();
    this.timer = window.setTimeout(() => {
      void (s ? fetchPreview('', s) : Promise.resolve(null)).then((p) => {
        if (mine === this.ticket) paintPreview(this.preview, p, s ? t('This SMILES does not give a group yet.') : t('Type SMILES to see the group.'));
      });
    }, PREVIEW_MS);
  }

  private async submit(): Promise<void> {
    const label = this.label.value.trim();
    const body: Record<string, unknown> = { ...(this.source?.body ?? { smiles: this.smiles.value.trim() }), label, category: this.category.value };
    if (this.reversed.value.trim()) body.reversed = this.reversed.value.trim();
    if (this.prefer.checked) body.prefer = true;
    if (this.replace.checked) body.replace = true;
    setDisabled(this.save, true);
    try {
      await post(API, body);
      await analysisApi.abbreviations(true);
      dialog?.reload();
      this.finish(label);
    } catch (e) {
      setText(this.error, errText(e));
      setHidden(this.error, false);
      this.sync();
    }
  }

  private finish(v: string | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let defineDialog: DefineDialog | null = null;

export function askDefineAbbreviation(source: DefineSource | null): Promise<string | null> {
  defineDialog ??= new DefineDialog();
  return defineDialog.ask(source);
}

export interface AbbreviationCommandDeps { view: CanvasView; homeOpen(): boolean }

function selectionSource(view: CanvasView): DefineSource | null {
  const c = view.client;
  const by = atomsByFragment(view.selection());
  if (!c || by.size !== 1) return null;
  const [[object, atoms]] = [...by];
  return { body: { doc: c.id, object, atoms }, count: atoms.length };
}

export function registerAbbreviationCommands(d: AbbreviationCommandDeps): () => void {
  const { view } = d;
  const open = (): boolean => !d.homeOpen();
  const defs: CommandDef[] = [
    {
      id: 'define-abbreviation', label: () => t('Define Abbreviation...'), group: 'Structure', icon: 'contractAbbr', mutates: true,
      description: 'Adds the selected group (atoms with one bond to the rest of the structure) to the user abbreviation library under a new label; it can be typed on any atom at once. With nothing selected it asks for SMILES.',
      when: 'Select a group with one bond to the rest of the structure', enabled: open,
      run: async () => {
        const src = selectionSource(view);
        const label = await askDefineAbbreviation(src);
        if (label) toast(t(`Added ${label} to your abbreviation library. Type it on any atom.`));
        view.focus();
      },
    },
    {
      id: 'abbreviation-library', label: () => t('Abbreviation Library...'), group: 'Structure', icon: 'expandAbbr',
      description: 'Browses the abbreviation library (built-in groups, amino acid residues, nucleobases, ligands and your own) with each group drawn out, and removes your own entries.',
      enabled: open,
      run: async () => {
        await askAbbreviation({ title: t('Abbreviation Library'), okLabel: t('Done'), browse: true, hint: t('Type a label to check how it is read: a library entry, a condensed formula such as CH2CH2OH, or plain text.') });
      },
    },
  ];
  return commands.register(...defs);
}

export const abbreviationCommandIds = (): string[] => ['define-abbreviation', 'abbreviation-library'];
