import type { FormChemDocument, Id, ReactionStep } from '../engine/model';
import type { Op } from '../engine/ops';
import { stepPath } from './stoich-ops';
import { findStep, type StepRef } from './stoich';

export type ReactionRole = 'reactant' | 'product' | 'agent' | 'condition' | 'none';

export const REACTION_ROLES: readonly ReactionRole[] = ['reactant', 'product', 'agent', 'condition', 'none'];

type RoleList = 'reactants' | 'products' | 'agents' | 'conditions';

const LISTS: Readonly<Record<Exclude<ReactionRole, 'none'>, RoleList>> = { reactant: 'reactants', product: 'products', agent: 'agents', condition: 'conditions' };

const ROLE_KINDS = new Set(['fragment', 'text', 'caption', 'group', 'image', 'shape', 'table']);

export function canTakeRole(doc: FormChemDocument, step: ReactionStep, id: Id): boolean {
  const o = doc.objects[id];
  return !!o && id !== step.arrow && ROLE_KINDS.has(o.kind);
}

export function roleOf(step: ReactionStep, id: Id): ReactionRole {
  for (const [role, list] of Object.entries(LISTS) as [Exclude<ReactionRole, 'none'>, RoleList][]) if ((step[list] ?? []).includes(id)) return role;
  return 'none';
}

const same = (a: readonly Id[], b: readonly Id[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export function reactionRoleOps(doc: FormChemDocument, ref: StepRef, changes: ReadonlyMap<Id, ReactionRole>): Op[] {
  const step = findStep(doc, ref);
  if (!step) return [];
  const base = stepPath(ref);
  const ops: Op[] = [];
  const next: Record<RoleList, Id[]> = { reactants: [...step.reactants], products: [...step.products], agents: [...step.agents], conditions: [...(step.conditions ?? [])] };
  let changed = false;
  for (const [id, role] of changes) {
    if (!canTakeRole(doc, step, id) || roleOf(step, id) === role) continue;
    changed = true;
    for (const list of Object.values(LISTS)) next[list] = next[list].filter((x) => x !== id);
    if (role !== 'none') next[LISTS[role]].push(id);
  }
  if (!changed) return [];
  for (const list of Object.values(LISTS)) {
    const was = list === 'conditions' ? step.conditions : step[list];
    if (was === undefined && !next[list].length) continue;
    if (!was || !same(was, next[list])) ops.push({ op: 'set', path: [...base, list], value: next[list] });
  }
  if (!step.explicit) ops.push({ op: 'set', path: [...base, 'explicit'], value: true });
  const stoich = new Set([...next.reactants, ...next.agents, ...next.products]);
  const reactants = new Set(next.reactants);
  for (const id of Object.keys(step.coefficients ?? {})) if (!reactants.has(id) && !next.products.includes(id)) ops.push({ op: 'set', path: [...base, 'coefficients', id] });
  const data = step.stoich;
  if (data) {
    for (const id of Object.keys(data.components ?? {})) if (!stoich.has(id)) ops.push({ op: 'set', path: [...base, 'stoich', 'components', id] });
    if (data.limiting && !reactants.has(data.limiting)) ops.push({ op: 'set', path: [...base, 'stoich', 'limiting'] });
    if (data.product && !next.products.includes(data.product)) ops.push({ op: 'set', path: [...base, 'stoich', 'product'] });
  }
  return ops;
}
