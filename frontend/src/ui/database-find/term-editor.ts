import type { HitList, Info } from '../../engine/database-api';
import { t } from '../../i18n';
import { segOn, segSet } from '../dialogs';
import { el, q, setAttr, setDisabled, setHidden, setText } from '../dom';
import { icon } from '../icons';
import { drawingStructure, drawnLabel } from './drawing';
import { kindLabel, TERM_KINDS, type TermKind, type TermNode, type TermValues } from './query-model';
import { anyFields, choiceFields, dateFields, errText, fieldOf, fieldOptions, fillSelect, hitlistOptions, numberFields, textFields, type FieldChoice } from './shared';

export interface TermEnv {
  info(): Info | null;
  hitlists(): HitList[];
}

type Opt = { value: string; label: string };

const select = (items: Opt[], value: string, aria: string): HTMLSelectElement => {
  const s = el<HTMLSelectElement>('<select class="fc-input"></select>');
  fillSelect(s, items, false);
  if (items.some((i) => i.value === value)) s.value = value;
  setAttr(s, 'aria-label', aria);
  return s;
};

const input = (value: string, aria: string, type = 'text', placeholder = ''): HTMLInputElement => {
  const i = el<HTMLInputElement>(`<input class="fc-input" type="${type}" spellcheck="false" autocomplete="off">`);
  i.value = value;
  setAttr(i, 'aria-label', aria);
  if (placeholder) setAttr(i, 'placeholder', placeholder);
  return i;
};

const seg = (items: Opt[], value: string, on: (v: string) => void): HTMLElement => {
  const s = el('<div class="fc-seg" role="group"></div>');
  for (const it of items) {
    const b = el<HTMLButtonElement>(`<button type="button" data-v="${it.value}" aria-pressed="false"></button>`);
    b.textContent = it.label;
    s.appendChild(b);
  }
  segSet(s, value);
  segOn(s, on);
  return s;
};

const check = (label: string, on: boolean, change: (v: boolean) => void): HTMLElement => {
  const row = el('<label class="fc-dbf-term-check"><input type="checkbox"><span></span></label>');
  const box = q<HTMLInputElement>(row, 'input');
  box.checked = on;
  setText(q(row, 'span'), label);
  box.addEventListener('change', () => change(box.checked));
  return row;
};

export class TermEditor {
  readonly root: HTMLElement;
  private readonly kindSel: HTMLSelectElement;
  private readonly controls: HTMLElement;
  private readonly error: HTMLElement;
  private fieldSel: HTMLSelectElement | null = null;
  private fieldList: () => FieldChoice[] = () => [];

  constructor(readonly node: TermNode, private readonly env: TermEnv, remove: () => void) {
    this.root = el(`<div class="fc-dbf-term" data-node="${node.id}">
      <div class="fc-dbf-term-head"><select class="fc-input fc-dbf-term-kind"></select><button class="fc-icon-btn" type="button" data-remove>${icon('close', 14)}</button></div>
      <div class="fc-dbf-term-body"></div>
      <div class="fc-dbf-term-error" role="alert"></div>
    </div>`);
    this.kindSel = q<HTMLSelectElement>(this.root, '.fc-dbf-term-kind');
    this.controls = q(this.root, '.fc-dbf-term-body');
    this.error = q(this.root, '.fc-dbf-term-error');
    fillSelect(this.kindSel, TERM_KINDS.map((k) => ({ value: k, label: kindLabel(k) })), false);
    this.kindSel.value = node.kind;
    setAttr(this.kindSel, 'aria-label', t('Kind of term'));
    const rm = q<HTMLButtonElement>(this.root, '[data-remove]');
    setAttr(rm, 'title', t('Remove this term'));
    setAttr(rm, 'aria-label', t('Remove this term'));
    rm.addEventListener('click', remove);
    this.kindSel.addEventListener('change', () => {
      this.node.kind = this.kindSel.value as TermKind;
      this.node.v.field = '';
      this.build();
    });
    this.build();
  }

  setError(text: string | null): void {
    setText(this.error, text ?? '');
    this.root.classList.toggle('has-error', !!text);
  }

  refresh(): void {
    if (this.fieldSel) {
      fillSelect(this.fieldSel, fieldOptions(this.fieldList()));
      this.node.v.field = this.fieldSel.value;
    }
    const hl = this.controls.querySelector<HTMLSelectElement>('select[data-hitlist]');
    if (hl) { fillSelect(hl, hitlistOptions(this.env.hitlists())); this.node.v.hitlist = hl.value; }
  }

  private set<K extends keyof TermValues>(k: K, v: TermValues[K]): void {
    this.node.v[k] = v;
    this.setError(null);
  }

  private field(list: () => FieldChoice[], after?: () => void): HTMLSelectElement {
    this.fieldList = list;
    const s = select(fieldOptions(list()), this.node.v.field, t('Field'));
    this.node.v.field = s.value;
    s.addEventListener('change', () => { this.set('field', s.value); after?.(); });
    this.fieldSel = s;
    return s;
  }

  private build(): void {
    const v = this.node.v;
    this.fieldSel = null;
    this.setError(null);
    const parts: HTMLElement[] = [];
    const k = this.node.kind;
    if (k === 'exact' || k === 'substructure' || k === 'similarity') parts.push(...this.structureControls());
    if (k === 'exact') {
      const opt = (label: string, key: 'stereo' | 'salts' | 'charges' | 'tautomers', a: Opt, b: Opt): HTMLElement => {
        const row = el('<div class="fc-dbf-term-opt"><span></span></div>');
        setText(q(row, 'span'), label);
        row.appendChild(seg([a, b], v[key], (x) => this.set(key, x as never)));
        return row;
      };
      parts.push(
        opt(t('Stereo'), 'stereo', { value: 'match', label: t('Match') }, { value: 'ignore', label: t('Ignore') }),
        opt(t('Salts'), 'salts', { value: 'strip', label: t('Strip') }, { value: 'keep', label: t('Keep') }),
        opt(t('Charges'), 'charges', { value: 'match', label: t('Match') }, { value: 'ignore', label: t('Ignore') }),
        opt(t('Tautomers'), 'tautomers', { value: 'match', label: t('Match') }, { value: 'ignore', label: t('Ignore') }),
      );
    }
    if (k === 'substructure') parts.push(check(t('Match chirality'), v.chirality, (x) => this.set('chirality', x)));
    if (k === 'similarity') {
      const row = el('<label class="fc-dbf-term-slider"><span></span><input type="range" min="0" max="1" step="0.01"><output></output></label>');
      const r = q<HTMLInputElement>(row, 'input'), out = q(row, 'output');
      setText(q(row, 'span'), t('Threshold'));
      r.value = String(v.threshold);
      setText(out, v.threshold.toFixed(2));
      r.addEventListener('input', () => { this.set('threshold', Math.round(Number(r.value) * 100) / 100); setText(out, this.node.v.threshold.toFixed(2)); });
      parts.push(row);
    }
    if (k === 'formula') {
      const f = input(v.formula, t('Formula'), 'text', 'C6-8H*N1O0-2');
      f.addEventListener('input', () => this.set('formula', f.value));
      parts.push(f, seg([{ value: 'contains', label: t('Contains') }, { value: 'exact', label: t('Exactly') }], v.formulaMode, (x) => this.set('formulaMode', x as TermValues['formulaMode'])));
    }
    if (k === 'mass') {
      const fs = select([{ value: 'mw', label: t('Molecular weight') }, { value: 'exact_mass', label: t('Exact mass') }], v.field || 'mw', t('Mass'));
      this.node.v.field = fs.value;
      fs.addEventListener('change', () => this.set('field', fs.value));
      const lo = input(v.min, t('Lowest'), 'number', t('from'));
      const hi = input(v.max, t('Highest'), 'number', t('to'));
      lo.addEventListener('input', () => this.set('min', lo.value));
      hi.addEventListener('input', () => this.set('max', hi.value));
      parts.push(fs, this.pair(lo, hi));
    }
    if (k === 'text') {
      const f = this.field(() => textFields(this.env.info()));
      const m = select([
        { value: 'contains', label: t('contains') }, { value: 'starts', label: t('starts with') }, { value: 'word', label: t('has the whole word') },
        { value: 'equals', label: t('equals') }, { value: 'regex', label: t('matches the regular expression') },
      ], v.match, t('How to match'));
      m.addEventListener('change', () => this.set('match', m.value as TermValues['match']));
      const val = input(v.value, t('Text'));
      val.addEventListener('input', () => this.set('value', val.value));
      parts.push(f, m, val, check(t('Match case'), v.caseSensitive, (x) => this.set('caseSensitive', x)));
    }
    if (k === 'number') {
      const f = this.field(() => numberFields(this.env.info()));
      const c = select(['<', '<=', '=', '>=', '>'].map((x) => ({ value: x, label: x })).concat([{ value: 'between', label: t('between') }]), v.cmp, t('Comparison'));
      const a = input(v.value, t('Value'), 'number');
      const b = input(v.value2, t('Second value'), 'number');
      const sync = (): void => setDisabled(b, c.value !== 'between');
      c.addEventListener('change', () => { this.set('cmp', c.value as TermValues['cmp']); sync(); });
      a.addEventListener('input', () => this.set('value', a.value));
      b.addEventListener('input', () => this.set('value2', b.value));
      sync();
      parts.push(f, c, this.pair(a, b));
    }
    if (k === 'date') {
      const f = this.field(() => dateFields(this.env.info()));
      const a = input(v.from, t('First date'), 'date');
      const b = input(v.to, t('Last date'), 'date');
      a.addEventListener('input', () => this.set('from', a.value));
      b.addEventListener('input', () => this.set('to', b.value));
      parts.push(f, this.pair(a, b));
    }
    if (k === 'choice') {
      const box = el('<div class="fc-dbf-term-choices"></div>');
      const fill = (): void => {
        const fld = fieldOf(this.env.info(), this.node.v.field);
        const choices = fld?.choices ?? [];
        this.node.v.any = this.node.v.any.filter((x) => choices.includes(x));
        box.replaceChildren(...choices.map((c) => check(c, this.node.v.any.includes(c), (on) => {
          this.set('any', on ? [...this.node.v.any, c] : this.node.v.any.filter((x) => x !== c));
        })));
        if (!choices.length) box.appendChild(el(`<span class="fc-note">${t('This field has no choices.')}</span>`));
      };
      const f = this.field(() => choiceFields(this.env.info()), fill);
      fill();
      parts.push(f, box);
    }
    if (k === 'empty') {
      const f = this.field(() => anyFields(this.env.info()));
      parts.push(f, seg([{ value: 'yes', label: t('is empty') }, { value: 'no', label: t('has a value') }], v.empty ? 'yes' : 'no', (x) => this.set('empty', x === 'yes')));
    }
    if (k === 'hitlist') {
      const s = select(hitlistOptions(this.env.hitlists()), v.hitlist, t('Hit list'));
      s.dataset.hitlist = '1';
      this.node.v.hitlist = s.value;
      s.addEventListener('change', () => this.set('hitlist', s.value));
      parts.push(s);
    }
    this.controls.replaceChildren(...parts);
  }

  private pair(a: HTMLElement, b: HTMLElement): HTMLElement {
    const row = el('<div class="fc-dbf-term-pair"><span class="fc-dbf-term-dash"></span></div>');
    setText(q(row, 'span'), t('to'));
    row.prepend(a);
    row.appendChild(b);
    return row;
  }

  private structureControls(): HTMLElement[] {
    const v = this.node.v;
    const items: Opt[] = [{ value: 'drawing', label: t('Drawing') }, { value: 'smiles', label: t('SMILES') }];
    if (this.node.kind === 'substructure') items.push({ value: 'smarts', label: t('SMARTS') });
    if (v.src === 'smarts' && this.node.kind !== 'substructure') v.src = 'smiles';
    const text = input(v.text, t('Structure'), 'text', v.src === 'smarts' ? '[#6]1:[#6]:[#6]:[#6]:[#6]:[#6]:1' : 'c1ccccc1');
    const take = el<HTMLButtonElement>(`<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button">${icon('molecule', 14)}<span></span></button>`);
    setText(q(take, 'span:not(.icon)'), t('Take from Drawing'));
    const label = el('<span class="fc-dbf-term-drawn"></span>');
    const drawnRow = el('<div class="fc-dbf-term-drawrow"></div>');
    drawnRow.append(take, label);
    const sync = (): void => {
      setHidden(text, v.src === 'drawing');
      setHidden(drawnRow, v.src !== 'drawing');
      setText(label, v.molfile ? v.drawnLabel : t('Nothing taken yet'));
      setAttr(text, 'placeholder', v.src === 'smarts' ? '[#6]1:[#6]:[#6]:[#6]:[#6]:[#6]:1' : 'c1ccccc1');
    };
    const src = seg(items, v.src, (x) => { this.set('src', x as TermValues['src']); sync(); });
    text.addEventListener('input', () => this.set('text', text.value));
    take.addEventListener('click', () => {
      setText(label, t('Reading the drawing...'));
      void drawingStructure().then((d) => {
        if (!d) { setText(label, t('Draw a structure first, or select one in the drawing.')); return; }
        this.set('molfile', typeof (d.structure as { molfile?: string }).molfile === 'string' ? (d.structure as { molfile: string }).molfile : null);
        this.set('drawnLabel', drawnLabel(d));
        sync();
      }, (e: unknown) => setText(label, errText(e)));
    });
    sync();
    return [src, text, drawnRow];
  }
}
