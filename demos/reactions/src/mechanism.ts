import { anchorPoint, CURVED_BEND, curvedArrow, defaultSide, type ArrowEnd } from '../../../frontend/src/canvas/tools/curved';
import { isFragment, newId, resolveStyle, type Anchor, type FormChemDocument, type Fragment, type Id } from '../../../frontend/src/engine/model';
import { applyOps, objectPath, pagePath, type Op } from '../../../frontend/src/engine/ops';

const SHORT_BEND = 220;

function inSteps(doc: FormChemDocument): Set<Id> {
  const out = new Set<Id>();
  for (const page of doc.pages) {
    for (const r of page.reactions ?? []) {
      for (const s of r.steps) for (const id of [...s.reactants, ...s.products, ...s.agents]) out.add(id);
    }
  }
  return out;
}

function loose(doc: FormChemDocument, name: string): Fragment | null {
  const used = inSteps(doc);
  for (const o of Object.values(doc.objects)) if (isFragment(o) && o.name === name && !used.has(o.id)) return o;
  return null;
}

const atomAt = (frag: Fragment, index: number): Id | null => Object.keys(frag.atoms)[index] ?? null;

function bondBetween(frag: Fragment, a: Id, b: Id): Id | null {
  for (const bond of Object.values(frag.bonds)) if ((bond.a === a && bond.b === b) || (bond.a === b && bond.b === a)) return bond.id;
  return null;
}

function end(doc: FormChemDocument, anchor: Anchor): ArrowEnd | null {
  const at = anchorPoint(doc, anchor);
  return at ? { at, anchor } : null;
}

export function withMechanism(doc: FormChemDocument): FormChemDocument {
  const phenol = loose(doc, 'Salicylic acid');
  const anhydride = loose(doc, 'Acetic anhydride');
  const page = doc.pages[0];
  if (!phenol || !anhydride || !page) return doc;
  const oxygen = atomAt(phenol, 0);
  const carbon = atomAt(anhydride, 4);
  const carbonyl = atomAt(anhydride, 6);
  const pi = carbon && carbonyl ? bondBetween(anhydride, carbon, carbonyl) : null;
  if (!oxygen || !carbon || !carbonyl || !pi) return doc;
  const bond = resolveStyle(doc).bond_length;
  const lonePair = (phenol.atoms[oxygen].lone_pairs ?? 0) > 0;
  const attack = [
    end(doc, lonePair ? { object: phenol.id, atom: oxygen, lone_pair: 0 } : { object: phenol.id, atom: oxygen }),
    end(doc, { object: anhydride.id, atom: carbon }),
  ];
  const push = [end(doc, { object: anhydride.id, bond: pi }), end(doc, { object: anhydride.id, atom: carbonyl })];
  const ops: Op[] = [];
  for (const [[tail, head], bend] of [[attack, CURVED_BEND], [push, SHORT_BEND]] as const) {
    if (!tail || !head) continue;
    const arrow = curvedArrow(newId('o'), 'full', tail, head, bend * defaultSide(doc, tail, head, bond), bond);
    ops.push({ op: 'set', path: objectPath(arrow.id), value: arrow }, { op: 'ins', path: pagePath(page.id, 'order'), value: arrow.id });
  }
  return ops.length ? applyOps(doc, ops).doc : doc;
}
