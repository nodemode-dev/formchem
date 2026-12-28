import type { Bond, Derived, Expansion, FormChemDocument, Fragment, Id } from '../engine/model';
import { isFragment } from '../engine/model';
import { edgesOf, graphOf, orderOf } from './graph';
import { isTextLabel, type LabelRun } from './label-text';
import { chargeText, hydrogenCount, valenceState } from './valence';

export interface FormulaCounts { counts: Record<string, number>; charge: number }

const add = (counts: Record<string, number>, el: string, n: number): void => {
  if (n > 0) counts[el] = (counts[el] ?? 0) + n;
};

function expansionCounts(exp: Expansion, outside: Bond[], into: FormulaCounts): void {
  const atoms = { ...exp.atoms };
  const bonds = { ...exp.bonds };
  outside.forEach((b, i) => {
    const target = exp.attach[Math.min(i, exp.attach.length - 1)];
    if (!target || !atoms[target]) return;
    const dummy = `_x${i}`;
    atoms[dummy] = { id: dummy, element: '*', x: 0, y: 0 };
    bonds[dummy] = { id: dummy, a: target, b: dummy, order: orderOf(b) };
  });
  const frag: Fragment = { id: exp.id, kind: 'fragment', atoms, bonds };
  for (const a of Object.values(exp.atoms)) {
    if (a.element === '*' || a.element === 'R#') continue;
    add(into.counts, a.element, 1);
    add(into.counts, 'H', valenceState(frag, a.id).hydrogens);
    into.charge += a.charge ?? 0;
  }
}

export function fragmentCounts(
  frag: Fragment,
  opts: { expansions?: Record<Id, Expansion>; derived?: Derived | null; into?: FormulaCounts } = {},
): FormulaCounts {
  const out = opts.into ?? { counts: {}, charge: 0 };
  const g = graphOf(frag);
  const derived = opts.derived?.fragments[frag.id] ?? null;
  for (const a of Object.values(frag.atoms)) {
    const exp = a.expansion ? opts.expansions?.[a.expansion] : undefined;
    if (exp) {
      expansionCounts(exp, edgesOf(g, a.id).map((e) => e.bond), out);
      continue;
    }
    if (a.element === '*' || a.element === 'R#' || isTextLabel(a)) continue;
    add(out.counts, a.element, 1);
    add(out.counts, 'H', hydrogenCount(frag, a.id, derived));
    out.charge += a.charge ?? 0;
  }
  return out;
}

export function documentCounts(doc: FormChemDocument, ids?: Id[], derived?: Derived | null): FormulaCounts {
  const out: FormulaCounts = { counts: {}, charge: 0 };
  const list = ids ?? Object.keys(doc.objects);
  for (const id of list) {
    const o = doc.objects[id];
    if (isFragment(o)) fragmentCounts(o, { expansions: doc.expansions, derived, into: out });
  }
  return out;
}

export function hillOrder(counts: Record<string, number>): string[] {
  const els = Object.keys(counts).filter((k) => counts[k] > 0);
  if (!els.includes('C')) return els.sort();
  const rest = els.filter((e) => e !== 'C' && e !== 'H').sort();
  return ['C', ...(els.includes('H') ? ['H'] : []), ...rest];
}

export function hillRuns(fc: FormulaCounts): LabelRun[] {
  const runs: LabelRun[] = [];
  for (const el of hillOrder(fc.counts)) {
    runs.push({ t: el });
    if (fc.counts[el] > 1) runs.push({ t: String(fc.counts[el]), sub: true });
  }
  const charge = chargeText(fc.charge);
  if (charge && runs.length) runs.push({ t: charge, sup: true });
  return runs;
}

export const hillFormula = (fc: FormulaCounts): string => hillRuns(fc).map((r) => r.t).join('');

export const quickFormula = (frag: Fragment, expansions?: Record<Id, Expansion>, derived?: Derived | null): string =>
  hillFormula(fragmentCounts(frag, { expansions, derived }));
