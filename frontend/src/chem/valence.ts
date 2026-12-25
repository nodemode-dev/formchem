import type { Atom, DerivedFragment, Fragment, Id, Radical, TerminalCarbon } from '../engine/model';
import { valenceRule } from './elements';
import { angleBetween, edgesOf, graphOf, isAromatic, orderOf, typicalBondLength, valenceContribution } from './graph';
import { formatLabel, isTextLabel, labelText,reverseLabel, splitLabel, tokenize, type LabelRun } from './label-text';

export interface ValenceState {
  explicit: number;
  degree: number;
  radical: number;
  allowed: readonly number[] | null;
  implicit: number;
  hydrogens: number;
  error: boolean;
  hypervalent: boolean;
}

export function radicalElectrons(r: Radical | undefined): number {
  if (r === 'doublet') return 1;
  if (r === 'singlet' || r === 'triplet') return 2;
  return 0;
}

const hasChemistry = (a: Atom): boolean => a.element !== '*' && a.element !== 'R#' && !a.expansion && !isTextLabel(a);

export function explicitValence(frag: Fragment, atom: Id): number {
  const g = graphOf(frag);
  let sum = 0;
  let aromatic = 0;
  let multiple = false;
  for (const e of edgesOf(g, atom)) {
    if (isAromatic(e.bond)) { aromatic++; continue; }
    const v = valenceContribution(orderOf(e.bond));
    if (v >= 2) multiple = true;
    sum += v;
  }
  if (aromatic === 0) return sum;
  return sum + aromatic + (multiple ? 0 : 1);
}

export function valenceState(frag: Fragment, atom: Id): ValenceState {
  const a = frag.atoms[atom];
  const degree = edgesOf(graphOf(frag), atom).length;
  const radical = radicalElectrons(a?.radical);
  const explicit = a ? explicitValence(frag, atom) : 0;
  const none: ValenceState = { explicit, degree, radical, allowed: null, implicit: 0, hydrogens: a?.hydrogens ?? 0, error: false, hypervalent: false };
  if (!a || !hasChemistry(a)) return none;
  const rule = valenceRule(a.element, a.charge ?? 0);
  if (!rule.allowed) return none;
  const used = explicit + radical;
  const max = Math.max(...rule.allowed);
  if (a.hydrogens !== undefined) {
    const total = used + a.hydrogens;
    const hyper = total > max && rule.hypervalent.includes(total);
    return { ...none, allowed: rule.allowed, hydrogens: a.hydrogens, error: total > max && !hyper, hypervalent: hyper };
  }
  const target = rule.allowed.find((v) => v >= used);
  if (target !== undefined) {
    const implicit = target - used;
    return { ...none, allowed: rule.allowed, implicit, hydrogens: implicit };
  }
  const hyper = rule.hypervalent.includes(used);
  return { ...none, allowed: rule.allowed, hypervalent: hyper, error: !hyper };
}

export type ResolvedSide = 'left' | 'right' | 'centre' | 'above' | 'below';

export interface LabelOptions {
  showHeteroH?: boolean;
  terminalCarbon?: TerminalCarbon;
  chargedCarbon?: boolean;
  bondLength?: number;
  derived?: DerivedFragment | null;
}

export interface AtomLabel {
  show: boolean;
  text: string;
  runs: LabelRun[];
  side: ResolvedSide;
  anchor: number;
  anchorLength: number;
  element: string;
  hydrogens: number;
  isotope: string;
  charge: string;
}

const LINEAR_TOLERANCE = 10;
export const HYDRIDE_FIRST: ReadonlySet<string> = new Set(['O', 'S', 'Se', 'Te', 'F', 'Cl', 'Br', 'I']);

export function chargeText(charge: number | undefined): string {
  if (!charge) return '';
  const sign = charge > 0 ? '+' : '-';
  const n = Math.abs(charge);
  return n === 1 ? sign : `${n}${sign}`;
}

function isLinear(frag: Fragment, atom: Id): boolean {
  const edges = edgesOf(graphOf(frag), atom);
  if (edges.length !== 2) return false;
  const c = frag.atoms[atom];
  const p = frag.atoms[edges[0].other];
  const q = frag.atoms[edges[1].other];
  if (!c || !p || !q) return false;
  return angleBetween([p.x - c.x, p.y - c.y], [q.x - c.x, q.y - c.y]) >= 180 - LINEAR_TOLERANCE;
}

function isTerminalMethyl(frag: Fragment, atom: Id, hydrogens: number): boolean {
  const a = frag.atoms[atom];
  return !!a && a.element === 'C' && !a.charge && !a.isotope && (a.radical ?? 'none') === 'none' && hydrogens === 3
    && edgesOf(graphOf(frag), atom).length === 1;
}

export function showCarbonLabel(frag: Fragment, atom: Id, opts: LabelOptions = {}): boolean {
  const a = frag.atoms[atom];
  if (!a || a.element !== 'C') return false;
  if (a.show_carbon === 'always' || a.label || a.query) return true;
  if (a.isotope || (a.radical ?? 'none') !== 'none') return true;
  if (a.charge && opts.chargedCarbon !== false) return true;
  const degree = edgesOf(graphOf(frag), atom).length;
  if (degree === 0) return true;
  if (isLinear(frag, atom)) return true;
  if ((opts.terminalCarbon ?? 'line') !== 'line') return isTerminalMethyl(frag, atom, hydrogenCount(frag, atom, opts.derived));
  return false;
}

export function labelSide(frag: Fragment, atom: Id, bondLength?: number): ResolvedSide {
  const a = frag.atoms[atom];
  if (!a) return 'right';
  if (a.label_side && a.label_side !== 'auto') return a.label_side;
  const edges = edgesOf(graphOf(frag), atom);
  if (!edges.length) return HYDRIDE_FIRST.has(a.element) && !a.label ? 'left' : 'right';
  const min = 0.1 * (bondLength ?? typicalBondLength(frag));
  for (const e of edges) {
    const n = frag.atoms[e.other];
    if (!n || n.x - a.x <= min) return 'right';
  }
  return 'left';
}

function specialText(a: Atom): string {
  if (a.element === 'R#') return `R${a.rgroup ?? ''}`;
  return a.generic ?? '*';
}

export function atomLabel(frag: Fragment, atom: Id, opts: LabelOptions = {}): AtomLabel {
  const a = frag.atoms[atom];
  const blank: AtomLabel = { show: false, text: '', runs: [], side: 'right', anchor: 0, anchorLength: 0, element: a?.element ?? '', hydrogens: 0, isotope: '', charge: '' };
  if (!a) return blank;
  const side = labelSide(frag, atom, opts.bondLength);
  const charge = chargeText(a.charge);
  const isotope = a.isotope ? String(a.isotope) : '';
  const carbon = a.element === 'C';
  if (carbon && !showCarbonLabel(frag, atom, opts)) return { ...blank, side, charge, isotope };
  const h = hydrogenCount(frag, atom, opts.derived);

  if (a.label || a.element === '*' || a.element === 'R#') {
    const raw = a.label ?? specialText(a);
    const typed = splitLabel(raw);
    const text = (side === 'left' ? reverseLabel(raw) : raw) + (typed.charge ? '' : charge);
    const runs = formatLabel(text);
    const tokens = tokenize(splitLabel(text).body);
    const isoLen = typed.isotope.length;
    const anchorLength = tokens.length ? tokens[side === 'left' ? tokens.length - 1 : 0].replace(/\d+$/, '').length : 1;
    const anchor = side === 'left' && tokens.length > 1 && !isoLen ? tokens.slice(0, -1).join('').length : isoLen;
    return { show: true, text: labelText(runs), runs, side, anchor, anchorLength, element: a.element, hydrogens: a.hydrogens ?? 0, isotope, charge: typed.charge || charge };
  }

  if (carbon && (opts.terminalCarbon ?? 'line') === 'me' && isTerminalMethyl(frag, atom, h)) {
    const runs: LabelRun[] = [{ t: 'Me' }];
    return { show: true, text: 'Me', runs, side: a.label_side && a.label_side !== 'auto' ? a.label_side : 'right', anchor: 0, anchorLength: 2, element: 'C', hydrogens: 3, isotope, charge };
  }

  const shownH = a.element === 'H' ? 0 : carbon || opts.showHeteroH !== false || a.hydrogens !== undefined ? h : 0;
  const hRuns: LabelRun[] = shownH ? (shownH > 1 ? [{ t: 'H' }, { t: String(shownH), sub: true }] : [{ t: 'H' }]) : [];
  const elRuns: LabelRun[] = isotope ? [{ t: isotope, sup: true }, { t: a.element }] : [{ t: a.element }];
  const runs: LabelRun[] = side === 'left' ? [...hRuns, ...elRuns] : [...elRuns, ...hRuns];
  if (charge) runs.push({ t: charge, sup: true });
  const before = side === 'left' ? labelText(hRuns).length : 0;
  return { show: true, text: labelText(runs), runs, side, anchor: before + isotope.length, anchorLength: a.element.length, element: a.element, hydrogens: shownH, isotope, charge };
}

export const implicitHydrogens =(frag: Fragment, atom: Id): number => valenceState(frag, atom).hydrogens;

export function hydrogenCount(frag: Fragment, atom: Id, derived?: DerivedFragment | null): number {
  const a = frag.atoms[atom];
  if (!a) return 0;
  if (a.hydrogens !== undefined) return a.hydrogens;
  const fromEngine = derived?.implicit_h?.[atom];
  return fromEngine ?? valenceState(frag, atom).hydrogens;
}
