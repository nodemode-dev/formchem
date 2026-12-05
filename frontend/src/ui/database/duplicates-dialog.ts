import type { Info, Row } from '../../engine/database-api';
import { t } from '../../i18n';
import { Dialog } from '../dialogs';
import { el, patchList, q, setHidden, setText } from '../dom';
import { setThumb, thumbBox, thumbSrc } from './thumbs';

const SHOWN = 24;

export type DuplicateChoice = 'existing' | 'batch' | 'new';
export interface DuplicateAnswer { choice: DuplicateChoice; uid: string }

class Duplicates extends Dialog {
  private readonly text = el('<p class="fc-note"></p>');
  private readonly list = el('<div class="fc-db-dups" role="listbox"></div>');
  private readonly more = el('<p class="fc-note" hidden></p>');
  private resolve: ((v: DuplicateAnswer | null) => void) | null = null;
  private picked = '';

  constructor() {
    super(t('Already Registered'), 560);
    this.body.append(this.text, this.list, this.more);
    this.list.addEventListener('click', (e) => {
      const n = (e.target as HTMLElement).closest<HTMLElement>('[data-key]');
      if (n) this.pick(n.dataset.key ?? '');
    });
    this.list.addEventListener('dblclick', (e) => {
      const n = (e.target as HTMLElement).closest<HTMLElement>('[data-key]');
      if (n) { this.pick(n.dataset.key ?? ''); this.finish('existing'); }
    });
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.button(t('Add Anyway'), '', () => this.finish('new'));
    this.button(t('Add as New Batch'), '', () => this.finish('batch'));
    this.button(t('Open Existing'), 'primary', () => this.finish('existing'));
    this.onClose = () => this.finish(null);
  }

  ask(info: Info, dups: Row[]): Promise<DuplicateAnswer | null> {
    this.resolve?.(null);
    setText(this.text, dups.length === 1
      ? t(`This structure is already in ${info.title} as record ${dups[0].number}. Open that record, add this as a new batch of it, or register it anyway under a new number.`)
      : t(`This structure matches ${dups.length} records in ${info.title}. Pick one to open or to add a batch to, or register it anyway under a new number.`));
    this.picked = dups[0]?.uid ?? '';
    const fill = (n: HTMLElement, r: Row): void => {
      setThumb(q(n, '.fc-db-thumb'), thumbSrc(info.db, r.uid, 160, r.modified));
      setText(q(n, '.fc-db-dup-num'), r.batch > 1 ? t(`Record ${r.number}, batch ${r.batch}`) : t(`Record ${r.number}`));
      setText(q(n, '.fc-db-dup-meta'), [r.formula, typeof r.mw === 'number' ? `${r.mw.toFixed(2)} g/mol` : ''].filter(Boolean).join('  '));
      n.classList.toggle('is-picked', r.uid === this.picked);
      n.setAttribute('aria-selected', String(r.uid === this.picked));
    };
    setText(this.more, dups.length > SHOWN ? t(`The first ${SHOWN} of ${dups.length} matching records are shown.`) : '');
    setHidden(this.more, dups.length <= SHOWN);
    patchList(this.list, dups.slice(0, SHOWN), {
      key: (r) => r.uid,
      create: (r) => {
        const n = el(`<div class="fc-db-dup" role="option"><span class="fc-db-dup-text"><span class="fc-db-dup-num"></span><span class="fc-db-dup-meta"></span></span></div>`);
        n.prepend(thumbBox('is-dup'));
        fill(n, r);
        return n;
      },
      update: fill,
    });
    this.open(this.foot.querySelector<HTMLElement>('.fc-btn-primary'));
    return new Promise((r) => { this.resolve = r; });
  }

  private pick(uid: string): void {
    this.picked = uid;
    for (const n of Array.from(this.list.children) as HTMLElement[]) {
      n.classList.toggle('is-picked', n.dataset.key === uid);
      n.setAttribute('aria-selected', String(n.dataset.key === uid));
    }
  }

  private finish(choice: DuplicateChoice | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(choice ? { choice, uid: this.picked } : null);
  }
}

let dialog: Duplicates | null = null;

export function askDuplicate(info: Info, dups: Row[]): Promise<DuplicateAnswer | null> {
  dialog ??= new Duplicates();
  return dialog.ask(info, dups);
}
