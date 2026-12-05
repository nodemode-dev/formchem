import { databaseApi, type Field, type FieldType, type Info } from '../../engine/database-api';
import { t } from '../../i18n';
import { confirmAction, Dialog } from '../dialogs';
import { el, escapeHtml, patchList, q, setAttr, setChecked, setClass, setDisabled, setHidden, setText, setValue } from '../dom';
import { icon } from '../icons';
import { errText } from './internal';

const RESERVED = new Set(['number', 'uid', 'structure', 'formula', 'mw', 'exact_mass', 'smiles', 'inchikey', 'created', 'modified', 'batch', 'id', 'score']);

const TYPES: Array<[FieldType, string]> = [
  ['text', 'Text'], ['richtext', 'Rich text'], ['integer', 'Whole number'], ['real', 'Number'], ['datetime', 'Date and time'], ['boolean', 'Yes or no'],
  ['choice', 'Choice'], ['multichoice', 'Several choices'], ['structure', 'Structure'], ['reaction', 'Reaction'], ['image', 'Image'], ['file', 'File'],
  ['link', 'Link to a record'], ['computed', 'Computed from the structure'],
];

const DESCRIPTORS: Array<[string, string]> = [
  ['clogp', 'cLogP (Wildman and Crippen)'], ['tpsa', 'TPSA (Ertl)'], ['hbd', 'H-bond donors (Lipinski)'], ['hba', 'H-bond acceptors (Lipinski)'],
  ['rotatable', 'Rotatable bonds'], ['rings', 'Rings'], ['aromatic_rings', 'Aromatic rings'], ['fsp3', 'Fraction Csp3'], ['mr', 'Molar refractivity (Wildman and Crippen)'], ['charge', 'Formal charge'],
];

const typeLabel = (type: FieldType): string => t(TYPES.find(([v]) => v === type)?.[1] ?? type);

export function keyFor(label: string, taken: ReadonlySet<string>): string {
  let base = label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!/^[a-z]/.test(base)) base = `f_${base}`;
  base = base.slice(0, 60) || 'field';
  let key = base, n = 2;
  while (taken.has(key) || RESERVED.has(key)) key = `${base}_${n++}`;
  return key;
}

type Draft = Omit<Field, 'id' | 'position'> & { id: number | null };

const blank = (): Draft => ({ id: null, name: '', label: '', type: 'text', unit: null, digits: null, choices: null, computed: null, width: null, hidden: false });

class Fields extends Dialog {
  private readonly list = el('<div class="fc-db-fields-list" role="listbox"></div>');
  private readonly editor = el('<div class="fc-db-fields-editor"></div>');
  private readonly label = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" maxlength="120">');
  private readonly key = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" maxlength="64">');
  private readonly type = el<HTMLSelectElement>('<select class="fc-input"></select>');
  private readonly unit = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" maxlength="32">');
  private readonly digits = el<HTMLInputElement>('<input class="fc-input" type="number" min="1" max="15" step="1">');
  private readonly choices = el<HTMLTextAreaElement>('<textarea class="fc-input" rows="4" spellcheck="false"></textarea>');
  private readonly computed = el<HTMLSelectElement>('<select class="fc-input"></select>');
  private readonly hidden = el<HTMLInputElement>('<input type="checkbox">');
  private readonly error = el('<p class="fc-note fc-db-dlg-error" role="alert" hidden></p>');
  private readonly rows: Record<string, HTMLElement> = {};
  private readonly save: HTMLButtonElement;
  private readonly remove: HTMLButtonElement;
  private info: () => Info | null = () => null;
  private refresh: () => Promise<void> = async () => undefined;
  private draft: Draft = blank();
  private keyTouched = false;
  private busy = false;

  constructor() {
    super(t('Fields'), 760);
    this.frame.classList.add('fc-db-fields-dlg');
    const left = el(`<div class="fc-db-fields-left"></div>`);
    const add = el<HTMLButtonElement>(`<button class="fc-btn fc-btn-sm" type="button">${icon('plus', 14)}<span>${escapeHtml(t('Add Field'))}</span></button>`);
    add.addEventListener('click', () => this.select(null));
    left.append(this.list, add);
    for (const [v, l] of TYPES) this.type.appendChild(new Option(t(l), v));
    this.computed.appendChild(new Option(t('Choose a property'), ''));
    for (const [v, l] of DESCRIPTORS) this.computed.appendChild(new Option(t(l), v));
    const hide = el(`<label class="fc-db-check"></label>`);
    hide.append(this.hidden, el(`<span>${escapeHtml(t('Hidden in the table and gallery'))}</span>`));
    const rows: Array<[string, string, HTMLElement]> = [
      ['label', t('Label'), this.label], ['key', t('Key'), this.key], ['type', t('Type'), this.type], ['computed', t('Property'), this.computed],
      ['unit', t('Unit'), this.unit], ['digits', t('Significant figures'), this.digits], ['choices', t('Choices, one per line'), this.choices], ['hidden', '', hide],
    ];
    for (const [k, l, c] of rows) {
      const row = el(`<label class="fc-field${k === 'choices' ? ' is-top' : ''}"><span></span></label>`);
      setText(q(row, 'span'), l);
      row.appendChild(c);
      this.rows[k] = row;
      this.editor.appendChild(row);
    }
    this.editor.appendChild(this.error);
    const split = el('<div class="fc-db-fields-split"></div>');
    split.append(left, this.editor);
    this.body.appendChild(split);
    this.remove = this.button(t('Delete Field'), 'danger', () => void this.del());
    this.remove.classList.add('fc-btn-apart');
    this.button(t('Close'), 'ghost', () => this.close());
    this.save = this.button(t('Save Field'), 'primary', () => void this.commit());
    this.label.addEventListener('input', () => {
      if (this.draft.id === null && !this.keyTouched) this.key.value = keyFor(this.label.value, this.names());
      this.patchEditor();
    });
    this.key.addEventListener('input', () => { this.keyTouched = true; this.patchEditor(); });
    this.type.addEventListener('change', () => { this.draft.type = this.type.value as FieldType; this.patchEditor(); });
    this.computed.addEventListener('change', () => this.patchEditor());
    for (const n of [this.label, this.key, this.unit, this.digits]) n.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.save.click(); } });
    this.list.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const row = target.closest<HTMLElement>('[data-name]');
      if (!row) return;
      const name = row.dataset.name ?? '';
      const move = target.closest<HTMLElement>('[data-move]')?.dataset.move;
      if (move) { void this.move(name, Number(move)); return; }
      if (target.closest('[data-eye]')) { void this.toggleHidden(name); return; }
      this.select(name);
    });
  }

  ask(info: () => Info | null, refresh: () => Promise<void>): void {
    this.info = info;
    this.refresh = refresh;
    const first = [...(info()?.fields ?? [])].sort((a, b) => a.position - b.position)[0];
    this.select(first?.name ?? null);
    this.open(this.label);
  }

  private fields(): Field[] { return [...(this.info()?.fields ?? [])].sort((a, b) => a.position - b.position); }
  private names(): Set<string> { return new Set(this.fields().map((f) => f.name)); }
  private readonly_(): boolean { return !!this.info()?.readonly; }

  private select(name: string | null): void {
    const f = name ? this.fields().find((x) => x.name === name) : undefined;
    this.draft = f ? { ...f, choices: f.choices ? [...f.choices] : null } : blank();
    this.keyTouched = false;
    this.label.value = this.draft.label;
    this.key.value = this.draft.name;
    setValue(this.type, this.draft.type);
    this.unit.value = this.draft.unit ?? '';
    this.digits.value = this.draft.digits ? String(this.draft.digits) : '';
    this.choices.value = (this.draft.choices ?? []).join('\n');
    setValue(this.computed, this.draft.computed ?? '');
    setChecked(this.hidden, this.draft.hidden);
    setHidden(this.error, true);
    this.patchList();
    this.patchEditor();
    if (!f) this.label.focus({ preventScroll: true });
  }

  private patchList(): void {
    const fields = this.fields();
    const fill = (n: HTMLElement, f: Field): void => {
      const i = fields.indexOf(f);
      setText(q(n, '.fc-db-fields-name'), f.label);
      setText(q(n, '.fc-db-fields-type'), f.type === 'computed' && f.computed ? t(`Computed: ${f.computed}`) : typeLabel(f.type));
      setClass(n, 'is-picked', f.name === this.draft.name && this.draft.id !== null);
      setClass(n, 'is-hidden', f.hidden);
      setAttr(n, 'aria-selected', String(f.name === this.draft.name));
      const eye = q(n, '[data-eye]');
      eye.innerHTML = icon(f.hidden ? 'eyeOff' : 'eye', 14);
      setAttr(eye, 'title', f.hidden ? t('Show in the table') : t('Hide in the table'));
      setDisabled(q<HTMLButtonElement>(n, '[data-move="-1"]'), i <= 0 || this.readonly_());
      setDisabled(q<HTMLButtonElement>(n, '[data-move="1"]'), i >= fields.length - 1 || this.readonly_());
      setDisabled(eye as HTMLButtonElement, this.readonly_());
    };
    patchList(this.list, fields, {
      key: (f) => f.name,
      create: (f) => {
        const n = el(`<div class="fc-db-fields-row" role="option"><span class="fc-db-fields-text"><span class="fc-db-fields-name"></span><span class="fc-db-fields-type"></span></span><button class="fc-icon-btn" type="button" data-eye></button><button class="fc-icon-btn" type="button" data-move="-1" title="${escapeHtml(t('Move up'))}" aria-label="${escapeHtml(t('Move up'))}">${icon('chevronUp', 14)}</button><button class="fc-icon-btn" type="button" data-move="1" title="${escapeHtml(t('Move down'))}" aria-label="${escapeHtml(t('Move down'))}">${icon('chevronDown', 14)}</button></div>`);
        n.dataset.name = f.name;
        fill(n, f);
        return n;
      },
      update: fill,
    });
    if (!fields.length && !this.list.firstElementChild) this.list.appendChild(el(`<p class="fc-note fc-db-fields-empty">${escapeHtml(t('No fields yet.'))}</p>`));
    else if (fields.length) this.list.querySelector('.fc-db-fields-empty')?.remove();
  }

  private patchEditor(): void {
    const isNew = this.draft.id === null;
    const type = isNew ? (this.type.value as FieldType) : this.draft.type;
    const numeric = type === 'integer' || type === 'real' || type === 'computed';
    setText(this.titleText(), isNew ? t('New field') : t(`Field ${this.draft.label}`));
    setDisabled(this.type, !isNew || this.readonly_());
    setDisabled(this.key, !isNew || this.readonly_());
    setHidden(this.rows.unit, !numeric);
    setHidden(this.rows.digits, !(type === 'real' || type === 'computed'));
    setHidden(this.rows.choices, !(type === 'choice' || type === 'multichoice'));
    setHidden(this.rows.computed, type !== 'computed');
    setHidden(this.remove, isNew);
    setDisabled(this.remove, this.readonly_() || this.busy);
    for (const n of [this.label, this.unit, this.digits, this.choices, this.hidden]) n.disabled = this.readonly_();
    setDisabled(this.computed, !isNew || this.readonly_());
    const keyOk = /^[a-z][a-z0-9_]{0,63}$/.test(this.key.value) && !RESERVED.has(this.key.value) && (!isNew || !this.names().has(this.key.value));
    setDisabled(this.save, this.busy || this.readonly_() || !this.label.value.trim() || !keyOk || (type === 'computed' && !this.computed.value));
    setText(this.save, isNew ? t('Add Field') : t('Save Field'));
  }

  private titleText(): HTMLElement {
    let n = this.editor.querySelector<HTMLElement>('.fc-db-fields-head');
    if (!n) { n = el('<div class="fc-dlg-section-title fc-db-fields-head"></div>'); this.editor.prepend(n); }
    return n;
  }

  private body_(): Partial<Field> {
    const digits = parseInt(this.digits.value, 10);
    const choices = this.choices.value.split('\n').map((s) => s.trim()).filter(Boolean);
    return {
      label: this.label.value.trim(),
      unit: this.unit.value.trim() || null,
      digits: Number.isFinite(digits) ? digits : null,
      choices: choices.length ? [...new Set(choices)] : null,
      hidden: this.hidden.checked,
    };
  }

  private async run(what: () => Promise<void>, fail: (e: unknown) => string): Promise<void> {
    this.busy = true;
    this.patchEditor();
    setHidden(this.error, true);
    try {
      await what();
      await this.refresh();
    } catch (e) {
      setText(this.error, fail(e));
      setHidden(this.error, false);
    } finally {
      this.busy = false;
      this.patchList();
      this.patchEditor();
      if (this.isOpen && !this.frame.contains(document.activeElement)) this.frame.focus({ preventScroll: true });
    }
  }

  private async commit(): Promise<void> {
    const info = this.info();
    if (!info) return;
    const body = this.body_();
    if (this.draft.id === null) {
      const type = this.type.value as FieldType;
      const name = this.key.value;
      await this.run(async () => {
        await databaseApi.addField(info.db, {
          name, type, label: body.label ?? name, unit: body.unit ?? null, digits: body.digits ?? null, choices: body.choices ?? null,
          computed: type === 'computed' ? this.computed.value : null, width: null, hidden: body.hidden ?? false,
        });
        this.draft = { ...blank(), name, id: -1 };
      }, (e) => t(`The field was not added: ${errText(e)}`));
      if (this.draft.id === -1) this.select(name);
      return;
    }
    const name = this.draft.name;
    await this.run(async () => { await databaseApi.updateField(info.db, name, body); }, (e) => t(`The field was not saved: ${errText(e)}`));
    this.select(name);
  }

  private async del(): Promise<void> {
    const info = this.info();
    const name = this.draft.name, label = this.draft.label;
    if (!info || this.draft.id === null) return;
    const ok = await confirmAction(t('Delete Field'), t(`Delete the field ${label} and its value in every record of ${info.title}? This cannot be undone.`), t('Delete'), true);
    if (!this.isOpen) this.open();
    if (!ok) return;
    await this.run(async () => { await databaseApi.deleteField(info.db, name); }, (e) => t(`The field was not deleted: ${errText(e)}`));
    this.select(this.fields()[0]?.name ?? null);
  }

  private async move(name: string, step: number): Promise<void> {
    const info = this.info();
    const fields = this.fields();
    const i = fields.findIndex((f) => f.name === name);
    const to = i + step;
    if (!info || i < 0 || to < 0 || to >= fields.length) return;
    await this.run(async () => { await databaseApi.updateField(info.db, name, { position: fields[to].position }); }, (e) => t(`The field was not moved: ${errText(e)}`));
  }

  private async toggleHidden(name: string): Promise<void> {
    const info = this.info();
    const f = this.fields().find((x) => x.name === name);
    if (!info || !f) return;
    await this.run(async () => { await databaseApi.updateField(info.db, name, { hidden: !f.hidden }); }, (e) => t(`The field was not changed: ${errText(e)}`));
    if (this.draft.name === name) setChecked(this.hidden, !f.hidden);
  }
}

let dialog: Fields | null = null;

export function fieldsDialog(info: () => Info | null, refresh: () => Promise<void>): void {
  dialog ??= new Fields();
  dialog.ask(info, refresh);
}
