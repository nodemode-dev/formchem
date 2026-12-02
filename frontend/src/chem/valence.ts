import type { Atom, DerivedFragment, Fragment, Id, Radical } from '../engine/model';
import { valenceRule } from './elements';
import { edgesOf, graphOf, isAromatic, orderOf, valenceContribution } from './graph';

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

const hasChemistry = (a: Atom): boolean => a.element !== '*' && a.element !== 'R#' && !a.expansion;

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

export const implicitHydrogens = (frag: Fragment, atom: Id): number => valenceState(frag, atom).hydrogens;

export function hydrogenCount(frag: Fragment, atom: Id, derived?: DerivedFragment | null): number {
  const a = frag.atoms[atom];
  if (!a) return 0;
  if (a.hydrogens !== undefined) return a.hydrogens;
  const fromEngine = derived?.implicit_h?.[atom];
  return fromEngine ?? valenceState(frag, atom).hydrogens;
}
