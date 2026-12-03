import { t } from '../i18n';
import { Dialog, segOn, segSet } from './dialogs';
import { el, patchList, q, setClass, setDisabled, setHidden, setText } from './dom';
import { icon } from './icons';
import { createPeriodicGrid, type PeriodicGrid } from './periodic-grid';

export interface AtomListValue { list: string[]; not: boolean }

class AtomListDialog extends Dialog {
  private readonly grid: PeriodicGrid;
  private readonly seg: HTMLElement;
  private readonly chips: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly preview: HTMLElement;
  private readonly apply: HTMLButtonElement;
  private list: string[] = [];
  private not = false;
  private resolve: ((v: AtomListValue | null) => void) | null = null;

  constructor() {
    super(t('Atom List'), 640);
    this.frame.classList.add('fc-atomlist');
    const head = el(`<div class="fc-atomlist-head">
<div class="fc-seg" role="group" aria-label="${t('Match')}"><button type="button" data-v="in">${t('Any of these')}</button><button type="button" data-v="not">${t('None of these')}</button></div>
<code class="fc-atomlist-preview" translate="no"></code>
</div>`);
    this.seg = q(head, '.fc-seg');
    this.preview = q(head, '.fc-atomlist-preview');
    segOn(this.seg, (v) => { this.not = v === 'not'; this.sync(); });
    this.body.appendChild(head);
    this.grid = createPeriodicGrid((s) => this.toggle(s));
    this.body.appendChild(this.grid.root);
    const row = el(`<div class="fc-atomlist-chips-row"><span class="fc-dlg-section-title">${t('Chosen')}</span><div class="fc-atomlist-chips" role="list"></div><span class="fc-note fc-atomlist-empty"></span></div>`);
    this.chips = q(row, '.fc-atomlist-chips');
    this.empty = q(row, '.fc-atomlist-empty');
    setText(this.empty, t('Click elements in the table to add them.'));
    this.chips.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-el]');
      if (b?.dataset.el) this.toggle(b.dataset.el);
    });
    this.body.appendChild(row);
    this.button(t('Clear Query'), 'ghost', () => this.finish({ list: [], not: false })).classList.add('fc-btn-apart');
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.apply = this.button(t('Apply'), 'primary', () => this.finish({ list: [...this.list], not: this.not }));
    this.onClose = () => this.finish(null);
  }

  ask(initial: AtomListValue): Promise<AtomListValue | null> {
    this.resolve?.(null);
    this.list = [...initial.list];
    this.not = initial.not;
    this.sync();
    this.open(this.apply);
    if (this.list[0]) this.grid.focusSymbol(this.list[0]);
    return new Promise((r) => { this.resolve = r; });
  }

  private toggle(symbol: string): void {
    const at = this.list.indexOf(symbol);
    if (at >= 0) this.list.splice(at, 1);
    else this.list.push(symbol);
    this.sync();
  }

  private sync(): void {
    segSet(this.seg, this.not ? 'not' : 'in');
    this.grid.set(this.list);
    patchList(this.chips, this.list, {
      key: (s) => s,
      create: (s) => {
        const b = el<HTMLButtonElement>(`<button class="fc-chip" type="button" role="listitem" data-el="${s}" translate="no"><span></span>${icon('close', 12)}</button>`);
        setText(b.firstElementChild, s);
        b.title = t('Remove');
        return b;
      },
      update: () => undefined,
    });
    setHidden(this.empty, this.list.length > 0);
    const text = this.list.length ? `${this.not ? 'not ' : ''}[${this.list.join(',')}]` : '';
    setText(this.preview, text || t('No query'));
    setClass(this.preview, 'is-empty', !text);
    setDisabled(this.apply, this.list.length === 0);
  }

  private finish(v: AtomListValue | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: AtomListDialog | null = null;

export function askAtomList(initial: AtomListValue = { list: [], not: false }): Promise<AtomListValue | null> {
  dialog ??= new AtomListDialog();
  return dialog.ask(initial);
}
