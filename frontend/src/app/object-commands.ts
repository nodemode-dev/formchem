import { makeSelection, splitKey, topLevel } from '../canvas/selection';
import { currentPage, Draft } from '../canvas/tools/draft';
import { selectionKey, type Selection } from '../canvas/types';
import type { DocumentClient } from '../engine/client-api';
import { isFragment, newId, type FormChemDocument, type GroupObject, type Id } from '../engine/model';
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

export function selectObjects(doc: FormChemDocument, ids: Iterable<Id>): Selection {
  const atoms: string[] = [], bonds: string[] = [], objects: Id[] = [];
  for (const id of ids) {
    const o = doc.objects[id];
    if (!o) continue;
    objects.push(id);
    if (isFragment(o)) {
      for (const a of Object.keys(o.atoms)) atoms.push(selectionKey(id, a));
      for (const b of Object.keys(o.bonds)) bonds.push(selectionKey(id, b));
    }
  }
  return makeSelection(atoms, bonds, objects);
}

export function groupDraft(d: Draft, sel: Selection): Id | null {
  const page = d.doc.pages.find((p) => p.id === d.page) ?? d.doc.pages[0];
  const tops = new Set(selectedIds(sel).map((id) => topLevel(d.doc, id)));
  const items = page.order.filter((id) => tops.has(id));
  if (items.length < 2) return null;
  const at = page.order.indexOf(items[items.length - 1]) - (items.length - 1);
  for (const id of items) d.push({ op: 'del', path: pagePath(page.id, 'order'), id });
  const group: GroupObject = { id: newId('o'), kind: 'group', children: items };
  d.push({ op: 'set', path: objectPath(group.id), value: group }, { op: 'ins', path: pagePath(page.id, 'order'), index: at, value: group.id });
  return group.id;
}

export function groupsToUngroup(doc: FormChemDocument, sel: Selection): Id[] {
  const parent = new Map<Id, Id>();
  for (const o of Object.values(doc.objects)) if (o.kind === 'group') for (const c of o.children) parent.set(c, o.id);
  const out = new Set<Id>();
  for (const id of selectedIds(sel)) {
    if (doc.objects[id]?.kind === 'group') out.add(id);
    else if (parent.has(id)) out.add(parent.get(id)!);
  }
  for (const id of [...out]) {
    let up = parent.get(id);
    while (up) {
      if (out.has(up)) { out.delete(id); break; }
      up = parent.get(up);
    }
  }
  return [...out];
}

export function ungroupDraft(d: Draft, sel: Selection): Id[] {
  const freed: Id[] = [];
  for (const gid of groupsToUngroup(d.doc, sel)) {
    const g = d.doc.objects[gid];
    const c = containerOf(d.doc, gid);
    if (!g || g.kind !== 'group' || !c) continue;
    const at = c.list.indexOf(gid);
    const kids = [...g.children];
    d.push({ op: 'del', path: c.path, id: gid });
    kids.forEach((kid, k) => d.push({ op: 'ins', path: c.path, index: at + k, value: kid }));
    d.push({ op: 'set', path: objectPath(gid) });
    freed.push(...kids);
  }
  return freed;
}

const draftOn = (client: DocumentClient, sel: Selection, page?: Id): Draft => {
  const doc = client.doc;
  return new Draft(doc, page && doc.pages.some((p) => p.id === page) ? page : currentPage(doc, selectedIds(sel)));
};

export function groupSelection(client: DocumentClient, sel: Selection, page?: Id): Selection | null {
  const d = draftOn(client, sel, page);
  const gid = groupDraft(d, sel);
  if (!gid || !client.commit(t('Group'), d.ops)) return null;
  return makeSelection([], [], [gid]);
}

export function ungroupSelection(client: DocumentClient, sel: Selection, page?: Id): Selection | null {
  const d = draftOn(client, sel, page);
  const freed = ungroupDraft(d, sel);
  if (!freed.length || !client.commit(t('Ungroup'), d.ops)) return null;
  return selectObjects(client.doc, freed);
}

export const bringToFront =(client: DocumentClient, sel: Selection): boolean => arrange(client, sel, 'front');
export const bringForward = (client: DocumentClient, sel: Selection): boolean => arrange(client, sel, 'forward');
export const sendBackward = (client: DocumentClient, sel: Selection): boolean => arrange(client, sel, 'backward');
export const sendToBack = (client: DocumentClient, sel: Selection): boolean => arrange(client, sel, 'back');
