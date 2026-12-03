import type { FormChemDocument, Id, Stoich, StoichComponent } from '../engine/model';
import type { Op, Path } from '../engine/ops';
import { findStep, type StepRef } from './stoich';

export type ComponentField = 'equiv' | 'mass_mg' | 'volume_ml' | 'density_g_ml' | 'conc_m' | 'purity_pct' | 'mw' | 'label';
export type StepField = 'scale_mmol' | 'limiting' | 'product' | 'isolated_mg';

const AMOUNTS: readonly ComponentField[] = ['equiv', 'mass_mg', 'volume_ml'];

export const stepPath = (ref: StepRef): Path => ['pages', { id: ref.page }, 'reactions', { id: ref.reaction }, 'steps', { id: ref.step }];
const stoichPath = (ref: StepRef): Path => [...stepPath(ref), 'stoich'];

const blank = (v: unknown): boolean => v === null || v === undefined || v === '';

function clean(comp: StoichComponent): StoichComponent {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(comp)) if (!blank(v)) out[k] = v;
  return out as StoichComponent;
}

export function componentEdit(doc: FormChemDocument, ref: StepRef, comp: Id, field: ComponentField, value: number | string | null): Op[] {
  const step = findStep(doc, ref);
  if (!step) return [];
  const data: Stoich | undefined = step.stoich;
  const current: StoichComponent = data?.components?.[comp] ?? {};
  if ((current as Record<string, unknown>)[field] === (blank(value) ? undefined : value)) return [];
  const next: Record<string, unknown> = { ...current, [field]: blank(value) ? undefined : value };
  if (!blank(value) && AMOUNTS.includes(field)) for (const other of AMOUNTS) if (other !== field) next[other] = undefined;
  const cleaned = clean(next as StoichComponent);
  const empty = Object.keys(cleaned).length === 0;
  if (!data) return empty ? [] : [{ op: 'set', path: stoichPath(ref), value: { components: { [comp]: cleaned } } }];
  if (!data.components) return empty ? [] : [{ op: 'set', path: [...stoichPath(ref), 'components'], value: { [comp]: cleaned } }];
  const base: Path = [...stoichPath(ref), 'components', comp];
  if (!data.components[comp] || empty) return [empty ? { op: 'set', path: base } : { op: 'set', path: base, value: cleaned }];
  const ops: Op[] = [];
  for (const key of new Set([...Object.keys(current), ...Object.keys(cleaned)])) {
    const before = (current as Record<string, unknown>)[key];
    const after = (cleaned as Record<string, unknown>)[key];
    if (before === after) continue;
    ops.push(after === undefined ? { op: 'set', path: [...base, key] } : { op: 'set', path: [...base, key], value: after });
  }
  return ops;
}

export function stepEdit(doc: FormChemDocument, ref: StepRef, field: StepField, value: number | string | null, opts: { limiting?: Id | null } = {}): Op[] {
  const step = findStep(doc, ref);
  if (!step) return [];
  const data = step.stoich;
  const now = (data as Record<string, unknown> | undefined)?.[field];
  if (now === (blank(value) ? undefined : value)) return [];
  if (!data) return blank(value) ? [] : [{ op: 'set', path: stoichPath(ref), value: { components: {}, [field]: value } }];
  const ops: Op[] = [blank(value) ? { op: 'set', path: [...stoichPath(ref), field] } : { op: 'set', path: [...stoichPath(ref), field], value }];
  const lim = opts.limiting;
  if (field === 'scale_mmol' && !blank(value) && lim && data.components?.[lim]) {
    const comp = data.components[lim];
    for (const key of ['mass_mg', 'volume_ml', 'equiv'] as const) if (comp[key] !== undefined) ops.push({ op: 'set', path: [...stoichPath(ref), 'components', lim, key] });
  }
  return ops;
}
