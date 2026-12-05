import { t } from '../../i18n';
import { el, patchList, q, qa, setClass, setHidden, setText } from '../dom';
import type { StoichRow, Stoichiometry } from './notebook-api';

type Col = 'label' | 'formula' | 'role' | 'mw' | 'equiv' | 'mmol' | 'mass_mg' | 'volume_ml' | 'yield_pct';
const COLS: Col[] = ['label', 'formula', 'role', 'mw', 'equiv', 'mmol', 'mass_mg', 'volume_ml', 'yield_pct'];

function headText(c: Col): string {
  switch (c) {
    case 'label': return t('Compound');
    case 'formula': return t('Formula');
    case 'role': return t('Role');
    case 'mw': return t('MW (g/mol)');
    case 'equiv': return t('Equiv');
    case 'mmol': return t('Amount (mmol)');
    case 'mass_mg': return t('Mass (mg)');
    case 'volume_ml': return t('Volume (mL)');
    default: return t('Yield (%)');
  }
}

function roleText(r: StoichRow): string {
  if (r.role === 'product') return r.limiting ? t('Product, limiting') : t('Product');
  if (r.role === 'agent') return r.limiting ? t('Reagent, limiting') : t('Reagent');
  return r.limiting ? t('Reactant, limiting') : t('Reactant');
}

const num = (v: number | null | undefined, digits = 4): string => (v === null || v === undefined ? '' : String(Number(v.toPrecision(digits))));

function cell(r: StoichRow, c: Col): string {
  switch (c) {
    case 'label': return r.label ?? '';
    case 'formula': return r.formula ?? '';
    case 'role': return roleText(r);
    case 'mw': return num(r.mw, 6);
    default: return num(r[c] as number | null);
  }
}

export class StoichTable {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly note: HTMLElement;
  private readonly empty: HTMLElement;

  constructor() {
    this.root = el(`<div class="fc-nb-stoich">
<div class="fc-nb-table-wrap"><table class="fc-nb-table is-readonly"><thead><tr>${COLS.map((c) => `<th class="fc-nb-c-${c}"></th>`).join('')}</tr></thead><tbody></tbody></table></div>
<p class="fc-nb-muted fc-nb-stoich-empty"></p>
<p class="fc-nb-method"></p>
</div>`);
    this.body = q(this.root, 'tbody');
    this.note = q(this.root, '.fc-nb-method');
    this.empty = q(this.root, '.fc-nb-stoich-empty');
    qa(this.root, 'thead th').forEach((th, i) => setText(th, headText(COLS[i])));
    setText(this.empty, t('The stoichiometry appears here once the scheme has a reaction arrow with structures on both sides.'));
  }

  set(st: Stoichiometry | null): void {
    const rows = (st?.steps ?? []).flatMap((s, si) => s.rows.map((r) => ({ key: `${si}:${r.id}`, r })));
    setHidden(this.empty, rows.length > 0);
    setHidden(q(this.root, '.fc-nb-table-wrap'), rows.length === 0);
    patchList(this.body, rows, {
      key: (x) => x.key,
      create: (x) => { const tr = el<HTMLElement>(`<table><tbody><tr>${COLS.map((c) => `<td class="fc-nb-c-${c}"></td>`).join('')}</tr></tbody></table>`).querySelector('tr') as HTMLElement; this.fill(tr, x.r); return tr; },
      update: (node, x) => this.fill(node, x.r),
    });
    const warnings = (st?.steps ?? []).flatMap((s) => s.warnings.map((w) => t(w.text)));
    const method = st?.method ? t(`Computed by ${st.method}.`) : '';
    setText(this.note, [method, ...warnings].filter(Boolean).join(' '));
    setHidden(this.note, !method && !warnings.length);
  }

  private fill(tr: HTMLElement, r: StoichRow): void {
    qa(tr, 'td').forEach((td, i) => setText(td, cell(r, COLS[i])));
    setClass(tr, 'is-product', r.role === 'product');
    setClass(tr, 'is-limiting', r.limiting);
  }
}
