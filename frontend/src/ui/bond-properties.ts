import type { DocumentClient } from '../engine/client-api';
import type { Bond, BondOrder, BondQuery, BondStereo, BondTopology, DoublePosition, Fragment, Id } from '../engine/model';
import { bondPath, sameValue, type Op } from '../engine/ops';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, q, setText } from './dom';

export interface BondTarget { client: DocumentClient; frag: Id; bond: Id }

const ORDERS: readonly [string, BondOrder, string][] = [
  ['1', 1, 'Single'], ['2', 2, 'Double'], ['3', 3, 'Triple'], ['4', 4, 'Quadruple'], ['1.5', 1.5, 'Aromatic (delocalised)'],
  ['dative', 'dative', 'Dative (coordinate, from the first atom)'], ['hydrogen', 'hydrogen', 'Hydrogen bond'], ['ionic', 'ionic', 'Ionic'],
  ['zero', 'zero', 'Zero order (contact or haptic, no valence)'],
];
const STEREO: readonly [BondStereo, string][] = [
  ['none', 'Plain'], ['wedge', 'Solid wedge'], ['hash', 'Hashed wedge'], ['hollow', 'Hollow wedge'], ['wavy', 'Wavy (unknown configuration)'], ['either', 'Crossed double (either E or Z)'],
];
const DOUBLE: readonly [DoublePosition, string][] = [['auto', 'Automatic'], ['left', 'Left'], ['right', 'Right'], ['centre', 'Centred']];
const QUERY: readonly [string, string][] = [['', 'None'], ['any', 'Any bond'], ['single_or_double', 'Single or double'], ['single_or_aromatic', 'Single or aromatic'], ['double_or_aromatic', 'Double or aromatic']];
const TOPOLOGY: readonly [string, string][] = [['', 'Either'], ['ring', 'Ring only'], ['chain', 'Chain only']];

const options = (rows: readonly (readonly [string, ...unknown[]])[]): string => rows.map((r) => `<option value="${r[0]}"></option>`).join('');
const orderKey = (o: BondOrder | undefined): string => String(o ?? 1);

class BondPropertiesDialog extends Dialog {
  private readonly order = el<HTMLSelectElement>(`<select class="fc-input">${options(ORDERS)}</select>`);
  private readonly stereo = el<HTMLSelectElement>(`<select class="fc-input">${options(STEREO)}</select>`);
  private readonly double = el<HTMLSelectElement>(`<select class="fc-input">${options(DOUBLE)}</select>`);
  private readonly query = el<HTMLSelectElement>(`<select class="fc-input">${options(QUERY)}</select>`);
  private readonly topology = el<HTMLSelectElement>(`<select class="fc-input">${options(TOPOLOGY)}</select>`);
  private readonly bold = el<HTMLInputElement>('<input type="checkbox">');
  private readonly dashed = el<HTMLInputElement>('<input type="checkbox">');
  private readonly hashed = el<HTMLInputElement>('<input type="checkbox">');
  private readonly reverse = el<HTMLInputElement>('<input type="checkbox">');
  private readonly note = el('<p class="fc-note"></p>');
  private target: BondTarget | null = null;

  constructor() {
    super(t('Bond Properties'), 440);
    this.field(t('Order'), this.order);
    this.field(t('Stereo display'), this.stereo);
    this.field(t('Double bond position'), this.double);
    this.field(t('Query'), this.query);
    this.field(t('Ring or chain'), this.topology);
    this.body.appendChild(this.check(this.bold, t('Bold')));
    this.body.appendChild(this.check(this.dashed, t('Dashed')));
    this.body.appendChild(this.check(this.hashed, t('Plain hash (no wedge)')));
    this.body.appendChild(this.check(this.reverse, t('Reverse the direction (wedges and dative bonds point the other way)')));
    this.body.appendChild(this.note);
    setText(this.note, t('Order and display are separate: a dashed bond stays single unless you choose another order, such as a hydrogen bond.'));
    ORDERS.forEach(([, , label], i) => setText(this.order.options[i], t(label)));
    STEREO.forEach(([, label], i) => setText(this.stereo.options[i], t(label)));
    DOUBLE.forEach(([, label], i) => setText(this.double.options[i], t(label)));
    QUERY.forEach(([, label], i) => setText(this.query.options[i], t(label)));
    TOPOLOGY.forEach(([, label], i) => setText(this.topology.options[i], t(label)));
    this.order.addEventListener('change', () => {
      if (this.order.value === 'hydrogen' && !this.dashed.checked) this.dashed.checked = true;
    });
    this.body.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.apply(); } });
    this.button(t('Cancel'), 'ghost', () => this.close());
    this.button(t('Apply'), 'primary', () => this.apply());
  }

  private check(input: HTMLInputElement, text: string): HTMLElement {
    const row = el('<label class="fc-check"><span></span></label>');
    row.prepend(input);
    setText(q(row, 'span'), text);
    return row;
  }

  show(target: BondTarget): boolean {
    const f = target.client.doc.objects[target.frag] as Fragment | undefined;
    const b = f?.kind === 'fragment' ? f.bonds[target.bond] : undefined;
    if (!b) return false;
    this.target = target;
    this.order.value = orderKey(b.order);
    this.stereo.value = b.stereo ?? 'none';
    this.double.value = b.double ?? 'auto';
    this.query.value = b.query ?? '';
    this.topology.value = b.topology ?? '';
    this.bold.checked = !!b.bold;
    this.dashed.checked = !!b.dashed;
    this.hashed.checked = !!b.hashed;
    this.reverse.checked = false;
    this.open(this.order);
    return true;
  }

  private apply(): void {
    const tg = this.target;
    const f = tg?.client.doc.objects[tg.frag] as Fragment | undefined;
    const b = tg && f?.kind === 'fragment' ? f.bonds[tg.bond] : undefined;
    this.close();
    if (!tg || !b) return;
    const ops: Op[] = [];
    const set = (key: keyof Bond, after: unknown): void => {
      if (sameValue(b[key], after)) return;
      ops.push(after === undefined ? { op: 'set', path: bondPath(tg.frag, tg.bond, key) } : { op: 'set', path: bondPath(tg.frag, tg.bond, key), value: after });
    };
    const order = ORDERS.find(([k]) => k === this.order.value)?.[1] ?? 1;
    set('order', order === 1 ? undefined : order);
    set('stereo', this.stereo.value === 'none' ? undefined : (this.stereo.value as BondStereo));
    set('double', this.double.value === 'auto' ? undefined : (this.double.value as DoublePosition));
    set('query', (this.query.value || undefined) as BondQuery | undefined);
    set('topology', (this.topology.value || undefined) as BondTopology | undefined);
    set('bold', this.bold.checked || undefined);
    set('dashed', this.dashed.checked || undefined);
    set('hashed', this.hashed.checked || undefined);
    if (this.reverse.checked) {
      ops.push({ op: 'set', path: bondPath(tg.frag, tg.bond, 'a'), value: b.b });
      ops.push({ op: 'set', path: bondPath(tg.frag, tg.bond, 'b'), value: b.a });
    }
    if (ops.length) tg.client.commit(t('Bond Properties'), ops);
  }
}

let bondDialog: BondPropertiesDialog | null = null;

export function openBondProperties(target: BondTarget): boolean {
  bondDialog ??= new BondPropertiesDialog();
  return bondDialog.show(target);
}
