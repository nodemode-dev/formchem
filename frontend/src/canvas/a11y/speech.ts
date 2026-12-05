import { graphOf, edgesOf } from '../../chem/graph';
import { ringsOf } from '../../chem/rings';
import { hydrogenCount } from '../../chem/valence';
import type { BondOrder, DerivedFragment, Fragment, Id } from '../../engine/model';
import { t } from '../../i18n';
import { elementName } from './elements';

export interface Position { index: number; total: number }

function bondTo(order: BondOrder, name: string, n: number): string {
  switch (order) {
    case 1: return n === 1 ? t(`Single bond to ${name}.`) : t(`${n} single bonds to ${name}.`);
    case 2: return n === 1 ? t(`Double bond to ${name}.`) : t(`${n} double bonds to ${name}.`);
    case 3: return n === 1 ? t(`Triple bond to ${name}.`) : t(`${n} triple bonds to ${name}.`);
    case 4: return n === 1 ? t(`Quadruple bond to ${name}.`) : t(`${n} quadruple bonds to ${name}.`);
    case 1.5: return n === 1 ? t(`Aromatic bond to ${name}.`) : t(`${n} aromatic bonds to ${name}.`);
    case 'dative': return n === 1 ? t(`Dative bond to ${name}.`) : t(`${n} dative bonds to ${name}.`);
    case 'zero': return n === 1 ? t(`Zero-order bond to ${name}.`) : t(`${n} zero-order bonds to ${name}.`);
    case 'hydrogen': return n === 1 ? t(`Hydrogen bond to ${name}.`) : t(`${n} hydrogen bonds to ${name}.`);
    case 'ionic': return n === 1 ? t(`Ionic bond to ${name}.`) : t(`${n} ionic bonds to ${name}.`);
  }
}

function bondBetween(order: BondOrder, a: string, b: string): string {
  switch (order) {
    case 1: return t(`Single bond between ${a} and ${b}.`);
    case 2: return t(`Double bond between ${a} and ${b}.`);
    case 3: return t(`Triple bond between ${a} and ${b}.`);
    case 4: return t(`Quadruple bond between ${a} and ${b}.`);
    case 1.5: return t(`Aromatic bond between ${a} and ${b}.`);
    case 'dative': return t(`Dative bond between ${a} and ${b}.`);
    case 'zero': return t(`Zero-order bond between ${a} and ${b}.`);
    case 'hydrogen': return t(`Hydrogen bond between ${a} and ${b}.`);
    case 'ionic': return t(`Ionic bond between ${a} and ${b}.`);
  }
}

function stereoText(stereo: string | undefined): string {
  switch (stereo) {
    case 'wedge': return t('Drawn as a wedge, towards the viewer.');
    case 'hash': return t('Drawn as a hashed wedge, away from the viewer.');
    case 'hollow': return t('Drawn as a hollow wedge.');
    case 'wavy': return t('Drawn wavy: stereo unknown.');
    case 'either': return t('Drawn as either geometry.');
    default: return '';
  }
}

function chargeText(c: number): string {
  if (!c) return '';
  const n = Math.abs(c);
  if (c > 0) return n === 1 ? t('Positive charge.') : t(`Positive charge of ${n}.`);
  return n === 1 ? t('Negative charge.') : t(`Negative charge of ${n}.`);
}

function hydrogenText(h: number): string {
  if (h === 0) return t('No hydrogens.');
  return h === 1 ? t('1 hydrogen.') : t(`${h} hydrogens.`);
}

const sameSet = (a: readonly Id[], b: readonly Id[]): boolean => a.length === b.length && a.every((x) => b.includes(x));

function aromaticRing(frag: Fragment, ring: readonly Id[], bonds: readonly Id[], derived?: DerivedFragment | null): boolean {
  if (derived?.aromatic_rings?.some((r) => sameSet(r, ring))) return true;
  return bonds.length > 0 && bonds.every((b) => frag.bonds[b]?.order === 1.5);
}

function ringText(frag: Fragment, idx: readonly number[], derived?: DerivedFragment | null): string {
  if (!idx.length) return t('Not in a ring.');
  const info = ringsOf(frag);
  if (idx.length === 1) {
    const n = info.rings[idx[0]].length;
    return aromaticRing(frag, info.rings[idx[0]], info.ringBonds[idx[0]], derived) ? t(`In an aromatic ${n}-membered ring.`) : t(`In a ${n}-membered ring.`);
  }
  const sizes = idx.map((i) => info.rings[i].length).sort((a, b) => a - b).join(', ');
  return t(`In ${idx.length} rings, of sizes ${sizes}.`);
}

function cipText(label: string | undefined): string {
  return label ? t(`Stereo label ${label}.`) : '';
}

const join = (parts: string[]): string => parts.filter(Boolean).join(' ');

export function describeAtom(frag: Fragment, id: Id, derived?: DerivedFragment | null, pos?: Position): string {
  const a = frag.atoms[id];
  if (!a) return '';
  const name = elementName(a.element);
  const head = a.label && a.label !== a.element ? t(`${name}, labelled ${a.label}.`) : t(`${name}.`);
  const groups = new Map<string, { order: BondOrder; name: string; n: number }>();
  for (const e of edgesOf(graphOf(frag), id)) {
    const other = frag.atoms[e.other];
    if (!other) continue;
    const order = e.bond.order ?? 1;
    const key = `${order}|${other.element}|${other.label ?? ''}`;
    const g = groups.get(key);
    if (g) g.n += 1;
    else groups.set(key, { order, name: other.label && other.label !== other.element ? other.label : elementName(other.element), n: 1 });
  }
  const bonds = groups.size ? [...groups.values()].map((g) => bondTo(g.order, g.name, g.n)) : [t('No bonds.')];
  return join([
    head,
    chargeText(a.charge ?? 0),
    a.isotope ? t(`Isotope of mass ${a.isotope}.`) : '',
    a.expansion ? '' : hydrogenText(hydrogenCount(frag, id, derived)),
    ...bonds,
    ringText(frag, ringsOf(frag).atomRings.get(id) ?? [], derived),
    cipText(derived?.cip?.[id]),
    pos ? t(`Atom ${pos.index} of ${pos.total}.`) : '',
  ]);
}

export function describeBond(frag: Fragment, id: Id, derived?: DerivedFragment | null): string {
  const b = frag.bonds[id];
  const a1 = b && frag.atoms[b.a], a2 = b && frag.atoms[b.b];
  if (!b || !a1 || !a2) return '';
  const nameOf = (x: typeof a1): string => (x.label && x.label !== x.element ? x.label : elementName(x.element));
  return join([
    bondBetween(b.order ?? 1, nameOf(a1), nameOf(a2)),
    stereoText(b.stereo),
    ringText(frag, ringsOf(frag).bondRings.get(id) ?? [], derived),
    cipText(derived?.cip?.[id]),
  ]);
}

export function selectedText(on: boolean): string {
  return on ? t('Selected.') : t('Not selected.');
}
