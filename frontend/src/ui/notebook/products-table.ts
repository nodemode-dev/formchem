import type { Product } from '../../engine/database-api';
import { t } from '../../i18n';
import { el, patchList, q, qa, setAttr, setDisabled, setHidden, setText, setValue } from '../dom';
import { icon } from '../icons';

export interface ProductsHost {
  save(products: Product[]): void;
  openRecord(uid: string): void;
}

type Col = 'compound' | 'name' | 'sample' | 'mass_g' | 'yield_pct' | 'purity_pct' | 'notes';
const NUMBER: ReadonlySet<Col> = new Set<Col>(['mass_g', 'yield_pct', 'purity_pct']);
const COLS: Col[] = ['name', 'compound', 'sample', 'mass_g', 'yield_pct', 'purity_pct', 'notes'];

const blank = (): Product => ({ compound: null, name: '', sample: '', mass_g: null, yield_pct: null, purity_pct: null, notes: '' });

function headText(c: Col): string {
  switch (c) {
    case 'name': return t('Product');
    case 'compound': return t('Record');
    case 'sample': return t('Sample');
    case 'mass_g': return t('Mass (g)');
    case 'yield_pct': return t('Yield (%)');
    case 'purity_pct': return t('Purity (%)');
    default: return t('Notes');
  }
}

export class ProductsTable {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly addBtn: HTMLButtonElement;
  private readonly empty: HTMLElement;
  private items: Product[] = [];
  private locked = false;

  constructor(private readonly host: ProductsHost) {
    this.root = el(`<div class="fc-nb-products">
<div class="fc-nb-table-wrap"><table class="fc-nb-table"><thead><tr>${COLS.map((c) => `<th class="fc-nb-c-${c}"></th>`).join('')}<th class="fc-nb-c-x"></th></tr></thead><tbody></tbody></table></div>
<p class="fc-nb-muted fc-nb-products-empty"></p>
<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="add">${icon('plus', 14)}<span></span></button>
</div>`);
    this.body = q(this.root, 'tbody');
    this.empty = q(this.root, '.fc-nb-products-empty');
    this.addBtn = q<HTMLButtonElement>(this.root, '[data-act="add"]');
    qa(this.root, 'thead th').forEach((th, i) => { if (COLS[i]) setText(th, headText(COLS[i])); });
    setText(q(this.addBtn, 'span:not(.icon)'), t('Add Product'));
    setText(this.empty, t('No products recorded.'));
    this.addBtn.addEventListener('click', () => {
      this.items = [...this.items, blank()];
      this.paint();
      qa<HTMLInputElement>(this.body, 'tr:last-child input')[0]?.focus();
    });
    this.body.addEventListener('change', (e) => this.edited(e.target as HTMLElement));
    this.body.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
      const row = b?.closest<HTMLElement>('tr');
      if (!b || !row) return;
      const i = Number(row.dataset.key);
      if (b.dataset.act === 'remove') {
        this.items = this.items.filter((_, k) => k !== i);
        this.paint();
        this.host.save(this.items);
      } else if (b.dataset.act === 'open' && this.items[i]?.compound) this.host.openRecord(this.items[i].compound!);
    });
  }

  set(items: Product[], locked: boolean): void {
    this.items = items.map((p) => ({ ...blank(), ...p }));
    this.locked = locked;
    this.paint();
  }

  private paint(): void {
    setHidden(this.empty, this.items.length > 0);
    setDisabled(this.addBtn, this.locked);
    patchList(this.body, this.items.map((p, i) => ({ p, i })), {
      key: (x) => String(x.i),
      create: (x) => { const row = this.makeRow(); this.fill(row, x.p); return row; },
      update: (node, x) => this.fill(node, x.p),
    });
  }

  private makeRow(): HTMLElement {
    const cells = COLS.map((c) => {
      const kind = NUMBER.has(c) ? 'type="number" inputmode="decimal" min="0" step="any"' : 'type="text" spellcheck="false"';
      const open = c === 'compound' ? `<button class="fc-icon-btn fc-nb-open" type="button" data-act="open">${icon('link', 14)}</button>` : '';
      return `<td class="fc-nb-c-${c}"><input class="fc-nb-in" ${kind} data-col="${c}">${open}</td>`;
    }).join('');
    const row = el<HTMLElement>(`<table><tbody><tr>${cells}<td class="fc-nb-c-x"><button class="fc-icon-btn" type="button" data-act="remove">${icon('close', 14)}</button></td></tr></tbody></table>`).querySelector('tr') as HTMLElement;
    for (const input of qa<HTMLInputElement>(row, 'input')) setAttr(input, 'aria-label', headText(input.dataset.col as Col));
    setAttr(q(row, '[data-act="remove"]'), 'aria-label', t('Remove product'));
    setAttr(q(row, '[data-act="remove"]'), 'title', t('Remove product'));
    setAttr(q(row, '[data-act="open"]'), 'title', t('Open the record'));
    setAttr(q(row, '[data-act="open"]'), 'aria-label', t('Open the record'));
    q<HTMLInputElement>(row, '[data-col="compound"]').placeholder = t('uid');
    return row;
  }

  private fill(row: HTMLElement, p: Product | undefined): void {
    if (!p) return;
    for (const input of qa<HTMLInputElement>(row, 'input')) {
      const v = p[input.dataset.col as Col];
      setValue(input, v === null || v === undefined ? '' : String(v));
      setDisabled(input, this.locked);
    }
    setDisabled(q<HTMLButtonElement>(row, '[data-act="remove"]'), this.locked);
    setDisabled(q<HTMLButtonElement>(row, '[data-act="open"]'), !p.compound);
  }

  private edited(target: HTMLElement): void {
    const input = target.closest<HTMLInputElement>('input[data-col]');
    const row = input?.closest<HTMLElement>('tr');
    if (!input || !row) return;
    const i = Number(row.dataset.key);
    const col = input.dataset.col as Col;
    const cur = this.items[i];
    if (!cur) return;
    const raw = input.value.trim();
    const next: Product = { ...cur };
    if (NUMBER.has(col)) {
      const n = raw === '' ? null : Number(raw);
      (next as unknown as Record<string, number | null>)[col] = n !== null && Number.isFinite(n) && n >= 0 ? n : null;
    } else if (col === 'compound') next.compound = raw || null;
    else (next as unknown as Record<string, string>)[col] = input.value;
    this.items = this.items.map((p, k) => (k === i ? next : p));
    setDisabled(q<HTMLButtonElement>(row, '[data-act="open"]'), !next.compound);
    this.host.save(this.items);
  }
}
