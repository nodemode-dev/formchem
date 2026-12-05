import { commands } from '../../commands/registry';
import { databaseApi, type Field, type FieldValue, type Form, type FormItem, type Info, type Row } from '../../engine/database-api';
import { t } from '../../i18n';
import { el, escapeHtml, q, setAttr, setChecked, setDisabled, setHidden, setStyleVar, setText, setValue } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { builtinLabel, builtinValue, editText, fieldLabel, fieldText, isBuiltin, parseValue } from './columns';
import { errText, type BuiltinPane, type DbInternal } from './internal';
import { menuBelow } from './menu';
import { setThumb, thumbBox, thumbSrc } from './thumbs';

const CANVAS_W = 600;
const MAX_SCALE = 1.6;
const FORM_KEY = 'formchem.db.form';
const STYLES: Array<[Form['style'], string]> = [['single', 'Single Column'], ['double', 'Two Columns'], ['card', 'Card']];

interface Bound { item: FormItem; node: HTMLElement; field: Field | null; control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null; text: HTMLElement | null; thumb: HTMLElement | null }

const formKey = (info: Info): string => `${FORM_KEY}:${info.path || info.db}`;

export class FormView implements BuiltinPane {
  readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly sizer: HTMLElement;
  private readonly canvas: HTMLElement;
  private readonly picker: HTMLSelectElement;
  private readonly pos: HTMLElement;
  private readonly empty: HTMLElement;
  private info: Info | null = null;
  private forms: Form[] = [];
  private form: Form | null = null;
  private formSig = '';
  private bound: Bound[] = [];
  private index = 0;
  private row: Row | null = null;
  private shown = false;
  private scale = 1;
  private height = 400;
  private loadSeq = 0;

  constructor(host: HTMLElement, private readonly ctx: DbInternal) {
    const x = (s: string): string => escapeHtml(t(s));
    this.root = el(`<div class="fc-db-form" tabindex="0" aria-label="${x('Record form')}">
<div class="fc-db-form-bar">
<select class="fc-input fc-db-form-pick" aria-label="${x('Form')}"></select>
<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-a="generate">${icon('layout', 14)}<span>${x('Generate Form')}</span>${icon('chevronDown', 12)}</button>
<div class="fc-db-form-nav">
<button class="fc-icon-btn" type="button" data-a="prev" title="${x('Previous record')}" aria-label="${x('Previous record')}">${icon('chevronLeft', 16)}</button>
<span class="fc-db-form-pos" aria-live="polite"></span>
<button class="fc-icon-btn" type="button" data-a="next" title="${x('Next record')}" aria-label="${x('Next record')}">${icon('chevronRight', 16)}</button>
</div>
</div>
<div class="fc-db-form-stage"><div class="fc-db-form-sizer"><div class="fc-db-form-canvas"></div></div>
<div class="fc-db-form-empty" hidden><p>${x('This database has no form yet. Generate one from its fields.')}</p><div class="fc-db-form-empty-actions">${STYLES.map(([s, l]) => `<button class="fc-btn fc-btn-sm" type="button" data-style="${s}">${x(l)}</button>`).join('')}</div></div>
</div>
</div>`);
    host.appendChild(this.root);
    this.stage = q(this.root, '.fc-db-form-stage');
    this.sizer = q(this.root, '.fc-db-form-sizer');
    this.canvas = q(this.root, '.fc-db-form-canvas');
    this.picker = q<HTMLSelectElement>(this.root, '.fc-db-form-pick');
    this.pos = q(this.root, '.fc-db-form-pos');
    this.empty = q(this.root, '.fc-db-form-empty');
    new ResizeObserver(() => this.fit()).observe(this.stage);
    ctx.source.onChange(() => this.follow());
    ctx.sel.onChange(() => this.followSelection());
    this.picker.addEventListener('change', () => this.choose(Number(this.picker.value)));
    this.root.addEventListener('click', (e) => this.click(e));
    this.canvas.addEventListener('change', (e) => this.commit(e.target as HTMLElement));
    this.canvas.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement;
      if (e.key === 'Enter' && !e.isComposing && target instanceof HTMLInputElement) { e.preventDefault(); target.blur(); }
      if (e.key === 'Escape' && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        e.stopPropagation();
        const b = this.bound.find((x) => x.control === target);
        if (b) this.patchOne(b, true);
        this.root.focus({ preventScroll: true });
      }
    });
  }

  show(): void {
    this.shown = true;
    this.followSelection();
    this.fit();
    this.follow();
  }

  hide(): void { this.shown = false; }

  setDb(info: Info | null): void {
    const switched = info?.db !== this.info?.db;
    this.info = info;
    if (switched) { this.index = 0; this.row = null; }
    const sig = info ? JSON.stringify(info.forms ?? []) : '';
    if (switched || sig !== this.formSig) {
      this.formSig = sig;
      void this.loadForms();
    } else {
      this.patchValues();
    }
  }

  setHitlist(): void { this.index = 0; this.row = null; this.follow(); }

  private async loadForms(): Promise<void> {
    const info = this.info;
    if (!info) { this.forms = []; this.build(null); return; }
    const n = ++this.loadSeq;
    let forms = info.forms ?? [];
    try { forms = await databaseApi.forms(info.db); } catch { forms = info.forms ?? []; }
    if (n !== this.loadSeq) return;
    this.forms = forms;
    let saved = NaN;
    try { saved = Number(localStorage.getItem(formKey(info))); } catch { saved = NaN; }
    const pick = forms.find((f) => f.id === saved) ?? forms.find((f) => f.is_default) ?? forms[0] ?? null;
    this.picker.replaceChildren(...forms.map((f) => new Option(f.name, String(f.id))));
    setHidden(this.picker, forms.length < 2);
    this.build(pick);
  }

  private choose(id: number): void {
    const f = this.forms.find((x) => x.id === id);
    if (!f || !this.info) return;
    try { localStorage.setItem(formKey(this.info), String(id)); } catch { void 0; }
    this.build(f);
  }

  private async generate(style: Form['style']): Promise<void> {
    const info = this.info;
    if (!info) return;
    if (info.readonly) { toast(t('This database is open read-only.'), 'error'); return; }
    try {
      const f = await databaseApi.generateForm(info.db, style);
      try { localStorage.setItem(formKey(info), String(f.id)); } catch { void 0; }
      this.forms = [...this.forms.filter((x) => x.id !== f.id), f];
      this.picker.replaceChildren(...this.forms.map((x) => new Option(x.name, String(x.id))));
      setHidden(this.picker, this.forms.length < 2);
      this.build(f);
      void this.ctx.refreshInfo();
    } catch (e) {
      toast(t(`The form was not generated: ${errText(e)}`), 'error');
    }
  }

  private build(form: Form | null): void {
    this.form = form;
    setHidden(this.empty, !!form || !this.info);
    setHidden(this.sizer, !form);
    if (form) setValue(this.picker, String(form.id));
    const fields = new Map((this.info?.fields ?? []).map((f) => [f.name, f]));
    this.bound = (form?.items ?? []).map((item) => this.make(item, item.field ? fields.get(item.field) ?? null : null));
    this.canvas.replaceChildren(...this.bound.map((b) => b.node));
    this.height = Math.max(200, ...(form?.items ?? []).map((i) => i.y + i.h)) + 24;
    this.fit();
    this.row = null;
    this.follow();
  }

  private make(item: FormItem, field: Field | null): Bound {
    const node = el(`<div class="fc-db-fi" data-kind="${item.kind}"></div>`);
    node.style.left = `${item.x}px`;
    node.style.top = `${item.y}px`;
    node.style.width = `${item.w}px`;
    node.style.height = `${item.h}px`;
    const b: Bound = { item, node, field, control: null, text: null, thumb: null };
    const label = item.label ?? (field ? fieldLabel(field) : item.field && isBuiltin(item.field) ? builtinLabel(item.field) : item.field ?? '');
    switch (item.kind) {
      case 'structure':
      case 'picture':
        b.thumb = thumbBox('is-form');
        node.appendChild(b.thumb);
        break;
      case 'label':
        node.textContent = label;
        break;
      case 'frame':
        node.appendChild(el(`<span class="fc-db-fi-legend">${escapeHtml(label)}</span>`));
        break;
      case 'button': {
        const btn = el<HTMLButtonElement>(`<button class="fc-btn fc-btn-sm" type="button">${escapeHtml(label)}</button>`);
        btn.dataset.action = item.action ?? '';
        node.appendChild(btn);
        break;
      }
      default: {
        const inline = item.h < 40;
        node.classList.toggle('is-inline', inline);
        node.appendChild(el(`<span class="fc-db-fi-label">${escapeHtml(label)}</span>`));
        const editable = !!field && field.type !== 'computed' && !['structure', 'reaction', 'image', 'file'].includes(field.type);
        if (item.kind === 'check' || field?.type === 'boolean') {
          const c = el<HTMLInputElement>('<input type="checkbox" class="fc-db-fi-check">');
          b.control = c;
          node.appendChild(c);
        } else if (editable && field.type === 'choice') {
          const s = document.createElement('select');
          s.className = 'fc-input fc-db-fi-control';
          s.appendChild(new Option('', ''));
          for (const c of field.choices ?? []) s.appendChild(new Option(c, c));
          b.control = s;
          node.appendChild(s);
        } else if (editable && field.type === 'richtext' && !inline) {
          const ta = el<HTMLTextAreaElement>('<textarea class="fc-input fc-db-fi-control" spellcheck="true"></textarea>');
          b.control = ta;
          node.appendChild(ta);
        } else if (editable && field) {
          const inp = el<HTMLInputElement>('<input class="fc-input fc-db-fi-control" spellcheck="false">');
          inp.type = field.type === 'datetime' ? 'datetime-local' : 'text';
          b.control = inp;
          node.appendChild(inp);
        } else {
          b.text = el('<span class="fc-db-fi-value" translate="no"></span>');
          node.appendChild(b.text);
        }
        if (b.control && field) setAttr(b.control, 'aria-label', fieldLabel(field));
      }
    }
    return b;
  }

  private fit(): void {
    const w = this.stage.clientWidth;
    if (!w) return;
    const k = Math.max(0.4, Math.min(MAX_SCALE, (w - 48) / CANVAS_W));
    this.scale = Math.round(k * 1000) / 1000;
    setStyleVar(this.canvas, '--k', String(this.scale));
    setStyleVar(this.sizer, 'width', `${Math.round(CANVAS_W * this.scale)}px`);
    setStyleVar(this.sizer, 'height', `${Math.round(this.height * this.scale)}px`);
    setStyleVar(this.canvas, 'height', `${this.height}px`);
  }

  private followSelection(): void {
    const focus = this.ctx.sel.focus;
    if (!focus || focus === this.row?.uid) return;
    const i = this.ctx.source.indexOf(focus);
    if (i >= 0 && i !== this.index) { this.index = i; this.follow(); }
  }

  private follow(): void {
    if (!this.shown || !this.info) return;
    const src = this.ctx.source;
    const total = src.ready ? src.total : 0;
    if (src.ready && this.index >= total) this.index = Math.max(0, total - 1);
    src.ensure(Math.max(0, this.index - 2), this.index + 3);
    const row = src.rowAt(this.index) ?? null;
    setText(this.pos, total ? t(`Record ${(this.index + 1).toLocaleString()} of ${total.toLocaleString()}`) : t('No records'));
    setDisabled(q<HTMLButtonElement>(this.root, '[data-a="prev"]'), this.index <= 0);
    setDisabled(q<HTMLButtonElement>(this.root, '[data-a="next"]'), this.index >= total - 1);
    setDisabled(q<HTMLButtonElement>(this.root, '[data-a="generate"]'), !!this.info.readonly);
    if (row === this.row) return;
    this.row = row;
    this.patchValues();
  }

  private patchValues(): void {
    for (const b of this.bound) this.patchOne(b, false);
  }

  private patchOne(b: Bound, force: boolean): void {
    const row = this.row;
    const db = this.info?.db;
    if (b.thumb && b.item.kind === 'picture' && b.field?.type === 'image') {
      const id = row?.values?.[b.field.name];
      setThumb(b.thumb, db && typeof id === 'number' ? databaseApi.attachmentUrl(db, id) : null);
      return;
    }
    if (b.thumb) {
      const size = Math.max(64, Math.min(512, Math.round(Math.max(b.item.w, b.item.h) * this.scale * (window.devicePixelRatio || 1))));
      setThumb(b.thumb, row && db ? thumbSrc(db, row.uid, size, row.modified) : null);
      return;
    }
    const key = b.item.field ?? '';
    const ro = !!this.info?.readonly || !row;
    if (b.text) {
      setText(b.text, !row ? '' : b.field ? fieldText(b.field, row.values?.[b.field.name]) : isBuiltin(key) ? builtinValue(row, key) : '');
      return;
    }
    const c = b.control;
    if (!c || !b.field) return;
    const v = row?.values?.[b.field.name];
    if (c instanceof HTMLInputElement && c.type === 'checkbox') setChecked(c, v === true || v === 1);
    else if (force) c.value = editText(b.field, v);
    else if (c instanceof HTMLTextAreaElement) { if (document.activeElement !== c && c.value !== editText(b.field, v)) c.value = editText(b.field, v); }
    else setValue(c, editText(b.field, v));
    setDisabled(c as HTMLInputElement, ro);
  }

  private commit(target: HTMLElement): void {
    const b = this.bound.find((x) => x.control === target);
    const row = this.row;
    if (!b?.field || !b.control || !row) return;
    const c = b.control;
    let value: FieldValue;
    if (c instanceof HTMLInputElement && c.type === 'checkbox') value = c.checked;
    else {
      const parsed = parseValue(b.field, c.value);
      if (!parsed.ok) { toast(parsed.reason, 'error'); this.patchOne(b, true); return; }
      value = parsed.value;
    }
    void this.ctx.editValue(row.uid, b.field.name, value).then((ok) => { if (!ok) this.patchOne(b, true); });
  }

  private step(d: number): void {
    const total = this.ctx.source.ready ? this.ctx.source.total : 0;
    const next = Math.max(0, Math.min(total - 1, this.index + d));
    if (next === this.index) return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    this.index = next;
    this.follow();
    const uid = this.ctx.source.uidAt(next);
    if (uid) this.ctx.sel.only(uid);
    this.root.focus({ preventScroll: true });
  }

  key(e: KeyboardEvent): boolean {
    if (e.altKey || e.metaKey || e.ctrlKey) return false;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { this.step(1); return true; }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { this.step(-1); return true; }
    if (e.key === 'Home') { this.step(-this.index); return true; }
    if (e.key === 'End') { this.step(this.ctx.source.total); return true; }
    return false;
  }

  private click(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const a = target.closest<HTMLButtonElement>('[data-a]');
    if (a && !a.disabled) {
      if (a.dataset.a === 'prev') this.step(-1);
      else if (a.dataset.a === 'next') this.step(1);
      else if (a.dataset.a === 'generate') {
        menuBelow(a, STYLES.map(([s, l]) => ({ label: t(l), icon: 'layout', run: () => void this.generate(s) })));
      }
      return;
    }
    const style = target.closest<HTMLElement>('[data-style]')?.dataset.style as Form['style'] | undefined;
    if (style) { void this.generate(style); return; }
    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action) {
      if (commands.has(action)) commands.run(action);
      else toast(t(`The button runs ${action}, which this window does not have.`), 'error');
    }
  }
}
