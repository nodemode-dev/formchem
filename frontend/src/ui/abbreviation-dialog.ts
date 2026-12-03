import { analysisApi, type Abbreviation } from '../engine/analysis-api';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, patchList, pendingClass, q, setClass, setDisabled, setHidden, setText } from './dom';
import { icon } from './icons';

export interface AbbreviationRequest {
  title: string;
  okLabel: string;
  initial?: string;
  hint?: string;
}

const LABEL = /^[A-Za-z][A-Za-z0-9()+-]{0,15}$/;
const ROWS = 9;

export const validAbbreviation = (s: string): boolean => LABEL.test(s.trim());

class AbbreviationDialog extends Dialog {
  private readonly name: HTMLInputElement;
  private readonly hint: HTMLElement;
  private readonly filter: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private all: Abbreviation[] = [];
  private loaded = false;
  private resolve: ((v: string | null) => void) | null = null;

  constructor() {
    super(t('Abbreviation'), 460);
    this.name = el<HTMLInputElement>('<input class="fc-input fc-abbr-name" type="text" spellcheck="false" autocomplete="off" translate="no">');
    this.field(t('Label'), this.name);
    this.hint = el('<p class="fc-note fc-abbr-hint"></p>');
    this.body.appendChild(this.hint);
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
    this.filter.addEventListener('input', () => this.paint());
    this.name.addEventListener('input', () => this.sync());
    this.name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!this.ok.disabled) this.ok.click(); } });
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('OK'), 'primary', () => this.finish(this.name.value.trim()));
    this.onClose = () => this.finish(null);
  }

  ask(req: AbbreviationRequest): Promise<string | null> {
    this.resolve?.(null);
    this.setTitle(req.title);
    setText(this.ok, req.okLabel);
    setText(this.hint, req.hint ?? '');
    setHidden(this.hint, !req.hint);
    this.name.value = req.initial ?? '';
    this.filter.value = '';
    this.sync();
    this.load();
    this.open(this.name);
    this.name.select();
    return new Promise((r) => { this.resolve = r; });
  }

  private load(): void {
    if (this.loaded) { this.paint(); return; }
    const done = pendingClass(this.list, 200, 250);
    analysisApi.abbreviations().then((list) => {
      this.all = [...list].sort((a, b) => a.label.localeCompare(b.label));
      this.loaded = true;
    }, () => {
      setText(this.empty, t('The abbreviation library could not be loaded. You can still type a label.'));
    }).finally(() => { done(); this.paint(); });
  }

  private paint(): void {
    if (!this.loaded) {
      setHidden(this.empty, !this.empty.textContent);
      return;
    }
    const f = this.filter.value.trim().toLowerCase();
    const rows = f ? this.all.filter((a) => a.label.toLowerCase().includes(f) || a.category.toLowerCase().includes(f)) : this.all;
    const chosen = this.name.value.trim();
    patchList(this.list, rows, {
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
    setDisabled(this.ok, !ok);
    setClass(this.name, 'is-invalid', !!v && !ok);
    if (this.loaded) this.paint();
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
