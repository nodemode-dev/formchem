import type { Id, RGroupDef } from '../engine/model';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, patchList, q, setChecked, setClass, setDisabled, setHidden, setText } from './dom';

export interface RGroupCandidate { id: Id; label: string; detail?: string }

export interface RGroupRequest {
  n: number;
  def: RGroupDef | null;
  candidates: RGroupCandidate[];
  others: number[];
}

export interface RGroupAnswer { n: number; def: RGroupDef | null }

const OCCURRENCE = /^\s*(?:\d+|[<>]\d+|\d+\s*-\s*\d+)(?:\s*,\s*(?:\d+|[<>]\d+|\d+\s*-\s*\d+))*\s*$/;
const MAX_R = 32;

export const validOccurrence = (s: string): boolean => !s.trim() || OCCURRENCE.test(s);

class RGroupDialog extends Dialog {
  private readonly num: HTMLSelectElement;
  private readonly members: HTMLElement;
  private readonly none: HTMLElement;
  private readonly occ: HTMLInputElement;
  private readonly occNote: HTMLElement;
  private readonly restH: HTMLInputElement;
  private readonly ifThen: HTMLSelectElement;
  private readonly save: HTMLButtonElement;
  private readonly remove: HTMLButtonElement;
  private chosen = new Set<Id>();
  private resolve: ((v: RGroupAnswer | null) => void) | null = null;

  constructor() {
    super(t('R-Group Definition'), 480);
    this.num = el<HTMLSelectElement>('<select class="fc-input"></select>');
    for (let i = 1; i <= MAX_R; i++) this.num.appendChild(el(`<option value="${i}">R${i}</option>`));
    this.field(t('R-group'), this.num);

    const box = el(`<div class="fc-field is-stack is-top"><span></span><div class="fc-rgroup-members" role="group"></div><p class="fc-note fc-rgroup-none"></p></div>`);
    setText(box.firstElementChild, t('Members'));
    this.members = q(box, '.fc-rgroup-members');
    this.none = q(box, '.fc-rgroup-none');
    setText(this.none, t('Draw each member as its own structure with an attachment point (*), then open this dialog again.'));
    this.members.addEventListener('change', (e) => {
      const cb = e.target as HTMLInputElement;
      const id = cb.closest<HTMLElement>('[data-key]')?.dataset.key;
      if (!id) return;
      if (cb.checked) this.chosen.add(id);
      else this.chosen.delete(id);
      this.validate();
    });
    this.body.appendChild(box);

    this.occ = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" placeholder=">0" translate="no">');
    this.field(t('Occurrence'), this.occ);
    this.occNote = el('<p class="fc-note fc-rgroup-occ-note"></p>');
    this.body.appendChild(this.occNote);
    this.occ.addEventListener('input', () => this.validate());

    this.restH = el<HTMLInputElement>('<input type="checkbox">');
    const rest = el(`<label class="fc-check"></label>`);
    rest.appendChild(this.restH);
    rest.appendChild(document.createTextNode(t('Rest H (unsubstituted positions are hydrogen)')));
    this.body.appendChild(rest);

    this.ifThen = el<HTMLSelectElement>('<select class="fc-input"></select>');
    this.field(t('If present, then'), this.ifThen);

    this.remove = this.button(t('Remove Definition'), 'ghost', () => this.finish({ n: Number(this.num.value), def: null }));
    this.remove.classList.add('fc-btn-apart');
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.save = this.button(t('Save'), 'primary', () => this.finish({ n: Number(this.num.value), def: this.value() }));
    this.onClose = () => this.finish(null);
  }

  ask(req: RGroupRequest): Promise<RGroupAnswer | null> {
    this.resolve?.(null);
    this.num.value = String(req.n);
    this.chosen = new Set((req.def?.members ?? []).filter((m) => req.candidates.some((c) => c.id === m)));
    patchList(this.members, req.candidates, {
      key: (c) => c.id,
      create: (c) => {
        const row = el(`<label class="fc-check fc-rgroup-member"><input type="checkbox"><span class="fc-rgroup-member-label" translate="no"></span><span class="fc-rgroup-member-detail"></span></label>`);
        this.paintMember(row, c);
        return row;
      },
      update: (row, c) => this.paintMember(row, c),
    });
    setHidden(this.none, req.candidates.length > 0);
    this.occ.value = req.def?.occurrence ?? '';
    setChecked(this.restH, !!req.def?.rest_h);
    const opts = [`<option value="">${t('No condition')}</option>`, ...req.others.filter((o) => o !== req.n).map((o) => `<option value="${o}">R${o}</option>`)];
    this.ifThen.innerHTML = opts.join('');
    this.ifThen.value = req.def?.if_then ? String(req.def.if_then) : '';
    setHidden(this.remove, !req.def);
    this.validate();
    this.open(req.candidates.length ? this.members.querySelector<HTMLElement>('input') : this.save);
    return new Promise((r) => { this.resolve = r; });
  }

  private paintMember(row: HTMLElement, c: RGroupCandidate): void {
    setChecked(q<HTMLInputElement>(row, 'input'), this.chosen.has(c.id));
    setText(q(row, '.fc-rgroup-member-label'), c.label);
    setText(q(row, '.fc-rgroup-member-detail'), c.detail ?? '');
  }

  private value(): RGroupDef {
    const def: RGroupDef = { members: [...this.chosen] };
    const occ = this.occ.value.trim();
    if (occ && occ !== '>0') def.occurrence = occ;
    if (this.restH.checked) def.rest_h = true;
    if (this.ifThen.value) def.if_then = Number(this.ifThen.value);
    return def;
  }

  private validate(): void {
    const ok = validOccurrence(this.occ.value);
    setText(this.occNote, ok ? t('A count, range or bound: 1, 1-3, >0. Several may be joined with commas.') : t('Use a count, a range such as 1-3, or a bound such as >0.'));
    setClass(this.occNote, 'is-error', !ok);
    setDisabled(this.save, !ok || this.chosen.size === 0);
  }

  private finish(v: RGroupAnswer | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: RGroupDialog | null = null;

export function askRGroup(req: RGroupRequest): Promise<RGroupAnswer | null> {
  dialog ??= new RGroupDialog();
  return dialog.ask(req);
}
