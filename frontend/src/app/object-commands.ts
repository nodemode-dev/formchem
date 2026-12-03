import { splitKey } from '../canvas/selection';
import type { Selection } from '../canvas/types';
import type { DocumentClient } from '../engine/client-api';
import type { FormChemDocument, Id } from '../engine/model';
import { objectPath, pagePath, type Op, type Path } from '../engine/ops';
import { t } from '../i18n';

export type ZOrder = 'front' | 'forward' | 'backward' | 'back';

interface Container { path: Path; list: Id[] }

export function selectedIds(sel: Selection): Id[] {
  const out = new Set<Id>(sel.objects);
  for (const k of sel.atoms) out.add(splitKey(k)[0]);
  for (const k of sel.bonds) out.add(splitKey(k)[0]);
  return [...out];
}

export function containerOf(doc: FormChemDocument, id: Id): Container | null {
  for (const p of doc.pages) if (p.order.includes(id)) return { path: pagePath(p.id, 'order'), list: p.order };
  for (const o of Object.values(doc.objects)) if (o.kind === 'group' && o.children.includes(id)) return { path: objectPath(o.id, 'children'), list: o.children };
  return null;
}

export function reorder(list: readonly Id[], chosen: ReadonlySet<Id>, how: ZOrder): Id[] {
  const out = [...list];
  if (how === 'front') return [...out.filter((id) => !chosen.has(id)), ...out.filter((id) => chosen.has(id))];
  if (how === 'back') return [...out.filter((id) => chosen.has(id)), ...out.filter((id) => !chosen.has(id))];
  if (how === 'forward') {
    for (let i = out.length - 2; i >= 0; i--) {
      if (chosen.has(out[i]) && !chosen.has(out[i + 1])) [out[i], out[i + 1]] = [out[i + 1], out[i]];
    }
    return out;
  }
  for (let i = 1; i < out.length; i++) {
    if (chosen.has(out[i]) && !chosen.has(out[i - 1])) [out[i], out[i - 1]] = [out[i - 1], out[i]];
  }
  return out;
}

export function moveOps(path: Path, from: readonly Id[], to: readonly Id[]): Op[] {
  const cur = [...from];
  const ops: Op[] = [];
  to.forEach((id, k) => {
    const j = cur.indexOf(id);
    if (j < 0 || j === k) return;
    cur.splice(j, 1);
    cur.splice(k, 0, id);
    ops.push({ op: 'move', path, from: j, to: k });
  });
  return ops;
}

export function zOrderOps(doc: FormChemDocument, sel: Selection, how: ZOrder): Op[] {
  const groups = new Map<string, { c: Container; chosen: Set<Id> }>();
  for (const id of selectedIds(sel)) {
    const c = containerOf(doc, id);
    if (!c) continue;
    const key = JSON.stringify(c.path);
    const g = groups.get(key) ?? { c, chosen: new Set<Id>() };
    g.chosen.add(id);
    groups.set(key, g);
  }
  const ops: Op[] = [];
  for (const { c, chosen } of groups.values()) ops.push(...moveOps(c.path, c.list, reorder(c.list, chosen, how)));
  return ops;
}

const Z_LABELS: Record<ZOrder, string> = { front: 'Bring to Front', forward: 'Bring Forward', backward: 'Send Backward', back: 'Send to Back' };

export function arrange(client: DocumentClient, sel: Selection, how: ZOrder): boolean {
  const ops = zOrderOps(client.doc, sel, how);
  return ops.length > 0 && client.commit(t(Z_LABELS[how]), ops) !== null;
}

export const bringToFront = (client: DocumentClient, sel: Selection): boolean => arrange(client, sel, 'front');
export const bringForward = (client: DocumentClient, sel: Selection): boolean => arrange(client, sel, 'forward');
export const sendBackward = (client: DocumentClient, sel: Selection): boolean => arrange(client, sel, 'backward');
export const sendToBack = (client: DocumentClient, sel: Selection): boolean => arrange(client, sel, 'back');
