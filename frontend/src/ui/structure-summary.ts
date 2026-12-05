import { elementName } from '../canvas/a11y/elements';
import type { Description, RingSystem, StructureName } from '../canvas/a11y/describe-api';
import { t } from '../i18n';
import { copyButtonHtml, copyText, Dialog, flashCopied } from './dialogs';
import { el, q, setHidden, setText } from './dom';

const list = (items: string[]): string => items.join(', ');

function ringSentence(s: RingSystem): string {
  const sizes = list(s.sizes.map(String));
  const n = s.sizes[0];
  const named = s.name ? t(`Ring system: ${t(s.name)}.`) + ' ' : '';
  let body: string;
  if (s.kind === 'single') body = s.aromatic ? t(`One aromatic ${n}-membered ring.`) : t(`One ${n}-membered ring.`);
  else if (s.kind === 'fused') body = s.aromatic ? t(`An aromatic fused system of ${s.rings} rings, sizes ${sizes}.`) : t(`A fused system of ${s.rings} rings, sizes ${sizes}.`);
  else if (s.kind === 'spiro') body = t(`A spiro system of ${s.rings} rings, sizes ${sizes}.`);
  else body = t(`A bridged system of ${s.rings} rings, sizes ${sizes}.`);
  const hetero = s.hetero.length ? ' ' + t(`Ring atoms include ${list(s.hetero.map(elementName))}.`) : '';
  return named + body + hetero;
}

function nameMethod(nm: StructureName): string {
  switch (nm.confidence) {
    case 'high': return t(`From the ${nm.engine} name engine ${nm.version}, method ${nm.method}, high confidence.`);
    case 'medium': return t(`From the ${nm.engine} name engine ${nm.version}, method ${nm.method}, medium confidence.`);
    case 'low': return t(`From the ${nm.engine} name engine ${nm.version}, method ${nm.method}, low confidence.`);
    default: return t(`From the ${nm.engine} name engine ${nm.version}, method ${nm.method}, ${nm.confidence} confidence.`);
  }
}

export interface SummaryParts {
  formula: string;
  name: string;
  charge: string;
  rings: string;
  groups: string;
  stereo: string;
  methods: { formula: string; name: string; rings: string; groups: string; stereo: string };
}

export function summaryParts(d: Description): SummaryParts {
  const c = d.charge;
  const charge = c === 0 ? t('Neutral overall.') : c > 0 ? t(`Overall charge plus ${c}.`) : t(`Overall charge minus ${-c}.`);
  const parts = d.components > 1 ? t(`${d.components} separate molecules or ions.`) : '';
  const systems = d.rings.systems;
  const rings = !systems.length ? t('No rings.') : (systems.length > 1 ? t(`${systems.length} ring systems.`) + ' ' : '') + systems.map(ringSentence).join(' ');
  const items = d.groups.items.map((g) => (g.count > 1 ? t(`${t(g.name)} (${g.count})`) : t(g.name)));
  const groups = items.length ? t(`Functional groups: ${list(items)}.`) : t('No functional groups from the FormChem table.');
  const centres = d.stereo.centres.map((s) => (s.label ? t(`${elementName(s.element)} ${s.label}`) : t(`${elementName(s.element)} without a configuration`)));
  const bonds = d.stereo.double_bonds.map((b) => b.label ?? t('undefined'));
  const stereoParts: string[] = [];
  if (!centres.length) stereoParts.push(t('No stereocentres.'));
  else stereoParts.push(centres.length === 1 ? t(`1 stereocentre: ${list(centres)}.`) : t(`${centres.length} stereocentres: ${list(centres)}.`));
  if (bonds.length) stereoParts.push(bonds.length === 1 ? t(`1 stereo double bond: ${list(bonds)}.`) : t(`${bonds.length} stereo double bonds: ${list(bonds)}.`));
  const nm = d.name;
  return {
    formula: t(`Formula ${d.formula.text}.`),
    name: nm ? t(`Name: ${nm.text}.`) : '',
    charge: [charge, parts].filter(Boolean).join(' '),
    rings,
    groups,
    stereo: stereoParts.join(' '),
    methods: {
      formula: `${t(d.formula.method)}, ${d.formula.version}.`,
      name: nm ? nameMethod(nm) : t('No name was found for this structure.'),
      rings: `${t(d.rings.method)}, ${d.rings.version}.`,
      groups: `${t(d.groups.method)}, ${d.groups.version}.`,
      stereo: `${t(d.stereo.method)}, ${d.stereo.version}.`,
    },
  };
}

export function summaryText(d: Description): string {
  const p = summaryParts(d);
  return [p.formula, p.name, p.charge, p.rings, p.groups, p.stereo].filter(Boolean).join(' ');
}

type RowKey = 'formula' | 'name' | 'charge' | 'rings' | 'groups' | 'stereo';

class SummaryDialog extends Dialog {
  private readonly box: HTMLElement;
  private readonly rows = new Map<RowKey, { row: HTMLElement; value: HTMLElement; method: HTMLElement }>();
  private text = '';

  constructor() {
    super(t('Structure Summary'), 520);
    this.box = el(`<div class="fc-a11y-summary" tabindex="0" role="document"></div>`);
    this.box.setAttribute('aria-label', t('Structure summary'));
    const labels: Array<[RowKey, string]> = [
      ['formula', t('Formula')], ['name', t('Name')], ['charge', t('Charge')], ['rings', t('Rings')], ['groups', t('Functional groups')], ['stereo', t('Stereo')],
    ];
    for (const [key, label] of labels) {
      const row = el('<div class="fc-a11y-summary-row"><div class="fc-a11y-summary-k"></div><div class="fc-a11y-summary-v" translate="no"><div class="fc-a11y-summary-text"></div><div class="fc-note fc-a11y-summary-method"></div></div></div>');
      setText(q(row, '.fc-a11y-summary-k'), label);
      this.rows.set(key, { row, value: q(row, '.fc-a11y-summary-text'), method: q(row, '.fc-a11y-summary-method') });
      this.box.appendChild(row);
    }
    this.body.appendChild(this.box);
    const copy = el<HTMLButtonElement>(copyButtonHtml());
    copy.addEventListener('click', () => void copyText(this.text).then((ok) => flashCopied(copy, ok, () => undefined)));
    this.foot.appendChild(copy);
    this.button(t('Close'), 'primary', () => this.close());
  }

  show(d: Description): void {
    const p = summaryParts(d);
    this.text = summaryText(d);
    const set = (key: RowKey, value: string, method: string): void => {
      const r = this.rows.get(key)!;
      setHidden(r.row, !value);
      setText(r.value, value);
      setText(r.method, method);
    };
    set('formula', p.formula, p.methods.formula);
    set('name', p.name || t('No name.'), p.methods.name);
    set('charge', p.charge, '');
    set('rings', p.rings, p.methods.rings);
    set('groups', p.groups, p.methods.groups);
    set('stereo', p.stereo, p.methods.stereo);
    this.open(this.box);
  }
}

let dialog: SummaryDialog | null = null;

export function openStructureSummary(d: Description): void {
  dialog ??= new SummaryDialog();
  dialog.show(d);
}
