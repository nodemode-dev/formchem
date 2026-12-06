import { commands, type CommandDef } from '../commands/registry';
import type { DocumentClient } from '../engine/client-api';
import { chemContextItems } from '../app/chem-commands';
import { isFragment, type Atom, type Bond, type BondOrder, type BondStereo, type DoublePosition, type FormChemDocument, type Fragment, type Id, type Page, type Point } from '../engine/model';
import { atomPath, bondPath, deleteAtomsOps, objectPath, pagePath, type Op } from '../engine/ops';
import { t } from '../i18n';
import { openAtomProperties } from '../ui/atom-properties';
import { openBondProperties } from '../ui/bond-properties';
import { openContextMenu } from '../ui/context-menu';
import type { MenuItem } from '../ui/menu';
import { atomsByFragment, bondsByFragment, hasHit, isEmpty, selectHit, selectionSize } from './selection';
import type { Hit, Selection } from './types';

export interface CanvasMenuHost {
  readonly doc: FormChemDocument;
  readonly client: DocumentClient | null;
  selection(): Selection;
  setSelection(s: Selection): void;
  selectAll(): void;
  zoomIn(): void;
  zoomOut(): void;
  zoomFit(): void;
  zoom100(): void;
  page(): Page | null;
  style(): { bond_length: number };
  toClient(p: Point): { x: number; y: number };
  focus(): void;
}

export const QUICK_ELEMENTS: readonly string[] = ['C', 'H', 'N', 'O', 'S', 'P', 'F', 'Cl', 'Br', 'I'];

const PREFIX = 'canvas-menu:';
let offTemp: (() => void) | null = null;

function dropTemp(): void {
  const off = offTemp;
  offTemp = null;
  off?.();
}

type Temp = Omit<CommandDef, 'id' | 'group'> & { id: string };

function setOp(path: Op['path'], value?: unknown): Op {
  return value === undefined ? { op: 'set', path } : { op: 'set', path, value };
}

function parents(doc: FormChemDocument): Map<Id, Id> {
  const out = new Map<Id, Id>();
  for (const o of Object.values(doc.objects)) if (o.kind === 'group') for (const c of o.children) out.set(c, o.id);
  return out;
}

export function removeObjectsOps(doc: FormChemDocument, ids: Iterable<Id>): Op[] {
  const parent = parents(doc);
  const gone = new Set<Id>();
  const down = (id: Id): void => {
    if (gone.has(id) || !(id in doc.objects)) return;
    gone.add(id);
    const o = doc.objects[id];
    if (o.kind === 'group') for (const c of o.children) down(c);
  };
  for (const id of ids) down(id);
  let grew = true;
  while (grew) {
    grew = false;
    for (const o of Object.values(doc.objects)) {
      if (o.kind !== 'group' || gone.has(o.id)) continue;
      if (o.children.every((c) => gone.has(c))) { gone.add(o.id); grew = true; }
    }
  }
  const ops: Op[] = [];
  for (const id of gone) {
    const p = parent.get(id);
    if (p !== undefined) {
      if (!gone.has(p)) ops.push({ op: 'del', path: objectPath(p, 'children'), id });
      continue;
    }
    const page = doc.pages.find((pg) => pg.order.includes(id));
    if (page) ops.push({ op: 'del', path: pagePath(page.id, 'order'), id });
  }
  for (const id of gone) ops.push(setOp(objectPath(id)));
  return ops;
}

export function deleteSelectionOps(doc: FormChemDocument, s: Selection): Op[] {
  const wholeObjects = new Set<Id>([...s.objects].filter((id) => id in doc.objects));
  const ops: Op[] = [];
  const emptied: Id[] = [];
  const atoms = atomsByFragment(s), bonds = bondsByFragment(s);
  for (const fid of new Set([...atoms.keys(), ...bonds.keys()])) {
    if (wholeObjects.has(fid)) continue;
    const frag = doc.objects[fid];
    if (!isFragment(frag)) continue;
    const dropAtoms = (atoms.get(fid) ?? []).filter((a) => a in frag.atoms);
    if (dropAtoms.length === Object.keys(frag.atoms).length) { emptied.push(fid); continue; }
    const dropSet = new Set(dropAtoms);
    for (const bid of bonds.get(fid) ?? []) {
      const b = frag.bonds[bid];
      if (b && !dropSet.has(b.a) && !dropSet.has(b.b)) ops.push(setOp(bondPath(fid, bid)));
    }
    if (dropAtoms.length) ops.push(...deleteAtomsOps(frag, dropAtoms));
  }
  return [...ops, ...removeObjectsOps(doc, [...wholeObjects, ...emptied])];
}

function atomOps(frag: Fragment, a: Atom, change: Partial<Record<keyof Atom, unknown>>): Op[] {
  const ops: Op[] = [];
  for (const [k, v] of Object.entries(change)) {
    if ((a as unknown as Record<string, unknown>)[k] === v) continue;
    ops.push(setOp(atomPath(frag.id, a.id, k), v));
  }
  return ops;
}

function bondOps(frag: Fragment, b: Bond, change: Partial<Record<keyof Bond, unknown>>): Op[] {
  const ops: Op[] = [];
  for (const [k, v] of Object.entries(change)) {
    if ((b as unknown as Record<string, unknown>)[k] === v) continue;
    ops.push(setOp(bondPath(frag.id, b.id, k), v));
  }
  return ops;
}

function commit(host: CanvasMenuHost, label: string, ops: Op[]): void {
  if (!ops.length || !host.client) return;
  host.client.commit(label, ops);
}

function atomItems(host: CanvasMenuHost, fid: Id, aid: Id, temp: Temp[]): MenuItem[] {
  const look = (): { frag: Fragment; atom: Atom } | null => {
    const frag = host.doc.objects[fid];
    const atom = isFragment(frag) ? frag.atoms[aid] : undefined;
    return isFragment(frag) && atom ? { frag, atom } : null;
  };
  const elements: MenuItem[] = QUICK_ELEMENTS.map((sym) => {
    const id = `${PREFIX}element-${sym}`;
    temp.push({
      id,
      label: sym,
      checked: () => { const l = look(); return !!l && !l.atom.label && l.atom.element === sym; },
      run: () => {
        const l = look();
        if (l) commit(host, t('Set element'), atomOps(l.frag, l.atom, { element: sym, label: undefined, hydrogens: undefined, isotope: undefined }));
      },
    });
    return id;
  });
  const charge = (d: number) => (): void => {
    const l = look();
    if (!l) return;
    const next = Math.max(-15, Math.min(15, (l.atom.charge ?? 0) + d));
    commit(host, d > 0 ? t('Increase charge') : t('Decrease charge'), atomOps(l.frag, l.atom, { charge: next === 0 ? undefined : next }));
  };
  temp.push(
    { id: `${PREFIX}charge-plus`, label: () => t('Increase Charge'), run: charge(1) },
    { id: `${PREFIX}charge-minus`, label: () => t('Decrease Charge'), run: charge(-1) },
    {
      id: `${PREFIX}show-carbon`,
      label: () => t('Show Carbon'),
      enabled: () => look()?.atom.element === 'C',
      checked: () => look()?.atom.show_carbon === 'always',
      run: () => {
        const l = look();
        if (l) commit(host, t('Show carbon'), atomOps(l.frag, l.atom, { show_carbon: l.atom.show_carbon === 'always' ? undefined : 'always' }));
      },
    },
    {
      id: `${PREFIX}delete-atom`,
      label: () => t('Delete Atom'),
      run: () => {
        const l = look();
        if (!l) return;
        const ops = Object.keys(l.frag.atoms).length === 1 ? removeObjectsOps(host.doc, [fid]) : deleteAtomsOps(l.frag, [aid]);
        commit(host, t('Delete atom'), ops);
      },
    },
  );
  return [{ label: 'Element', items: elements }, '-', `${PREFIX}charge-plus`, `${PREFIX}charge-minus`, `${PREFIX}show-carbon`, propertiesItem(host, temp, 'atom', fid, aid), '-', `${PREFIX}delete-atom`];
}

function propertiesItem(host: CanvasMenuHost, temp: Temp[], kind: 'atom' | 'bond', fid: Id, id: Id): string {
  const cid = `${PREFIX}${kind}-properties`;
  temp.push({
    id: cid,
    label: () => (kind === 'atom' ? t('Atom Properties...') : t('Bond Properties...')),
    run: () => {
      if (!host.client) return;
      if (kind === 'atom') openAtomProperties({ client: host.client, frag: fid, atom: id });
      else openBondProperties({ client: host.client, frag: fid, bond: id });
    },
  });
  return cid;
}

const ORDERS: Array<[BondOrder, string]> = [[1, 'Single'], [2, 'Double'], [3, 'Triple']];
const STEREOS: Array<[BondStereo, string]> = [['none', 'Plain'], ['wedge', 'Wedge'], ['hash', 'Hashed Wedge'], ['wavy', 'Wavy'], ['hollow', 'Hollow Wedge']];
const POSITIONS: Array<[DoublePosition, string]> = [['auto', 'Automatic'], ['left', 'Left'], ['centre', 'Centred'], ['right', 'Right']];

function bondItems(host: CanvasMenuHost, fid: Id, bid: Id, temp: Temp[]): MenuItem[] {
  const look = (): { frag: Fragment; bond: Bond } | null => {
    const frag = host.doc.objects[fid];
    const bond = isFragment(frag) ? frag.bonds[bid] : undefined;
    return isFragment(frag) && bond ? { frag, bond } : null;
  };
  const set = (label: string, change: (b: Bond) => Partial<Record<keyof Bond, unknown>>) => (): void => {
    const l = look();
    if (l) commit(host, label, bondOps(l.frag, l.bond, change(l.bond)));
  };
  const orders = ORDERS.map(([order, name]) => {
    const id = `${PREFIX}order-${order}`;
    temp.push({ id, label: () => t(name), checked: () => (look()?.bond.order ?? 1) === order, run: set(t('Set bond order'), () => ({ order: order === 1 ? undefined : order })) });
    return id;
  });
  const stereos = STEREOS.map(([stereo, name]) => {
    const id = `${PREFIX}stereo-${stereo}`;
    temp.push({ id, label: () => t(name), checked: () => (look()?.bond.stereo ?? 'none') === stereo, run: set(t('Set bond stereo'), () => ({ stereo: stereo === 'none' ? undefined : stereo })) });
    return id;
  });
  const positions = POSITIONS.map(([pos, name]) => {
    const id = `${PREFIX}double-${pos}`;
    temp.push({
      id,
      label: () => t(name),
      enabled: () => look()?.bond.order === 2,
      checked: () => look()?.bond.order === 2 && (look()?.bond.double ?? 'auto') === pos,
      run: set(t('Set double bond position'), () => ({ double: pos === 'auto' ? undefined : pos })),
    });
    return id;
  });
  temp.push(
    { id: `${PREFIX}reverse-bond`, label: () => t('Reverse Bond'), run: set(t('Reverse bond'), (b) => ({ a: b.b, b: b.a })) },
    {
      id: `${PREFIX}delete-bond`,
      label: () => t('Delete Bond'),
      run: () => {
        const l = look();
        if (l) commit(host, t('Delete bond'), [setOp(bondPath(fid, bid))]);
      },
    },
  );
  return [
    { label: 'Order', items: orders },
    { label: 'Stereo', items: stereos },
    { label: 'Double Bond Position', items: positions },
    `${PREFIX}reverse-bond`,
    propertiesItem(host, temp, 'bond', fid, bid),
    '-',
    `${PREFIX}delete-bond`,
  ];
}

function cmdOr(id: string, temp: Temp[], fallback: Omit<Temp, 'id'>): string {
  if (commands.has(id)) return id;
  const own = `${PREFIX}${id}`;
  temp.push({ ...fallback, id: own });
  return own;
}

function selectionItems(host: CanvasMenuHost, temp: Temp[]): MenuItem[] {
  const del = cmdOr('delete', temp, {
    label: () => t('Delete'),
    enabled: () => !isEmpty(host.selection()),
    run: () => commit(host, t('Delete'), deleteSelectionOps(host.doc, host.selection())),
  });
  return ['cut', 'copy', 'duplicate', del, '-', 'flip-horizontal', 'flip-vertical', 'rotate-90', 'scale-selection', '-', 'clean-structure'];
}

function backgroundItems(host: CanvasMenuHost, temp: Temp[]): MenuItem[] {
  const all = cmdOr('select-all', temp, { label: () => t('Select All'), run: () => host.selectAll() });
  const zin = cmdOr('zoom-in', temp, { label: () => t('Zoom In'), run: () => host.zoomIn() });
  const zout = cmdOr('zoom-out', temp, { label: () => t('Zoom Out'), run: () => host.zoomOut() });
  const fit = cmdOr('zoom-fit', temp, { label: () => t('Fit to Window'), run: () => host.zoomFit() });
  const actual = cmdOr('zoom-100', temp, { label: () => t('Actual Size'), run: () => host.zoom100() });
  return ['paste', all, '-', zin, zout, fit, actual, '-', 'show-grid', 'snap-to-grid', 'grid-settings', 'dark-page'];
}

export function canvasMenuItems(host: CanvasMenuHost, hit: Hit): { items: MenuItem[]; temp: Temp[] } {
  const temp: Temp[] = [];
  const sel = host.selection();
  let items: MenuItem[];
  const chem = (): MenuItem[] => {
    const more = chemContextItems(host, hit, temp);
    return more.length ? ['-', ...more] : [];
  };
  if (hit.kind !== 'none' && hasHit(sel, hit) && selectionSize(sel) > 1) items = [...selectionItems(host, temp), ...chem(), ...(sel.atoms.size > 1 ? ['contract-abbreviation'] : [])];
  else if (hit.kind === 'atom') items = [...atomItems(host, hit.frag, hit.atom, temp), ...chem()];
  else if (hit.kind === 'bond') items = [...bondItems(host, hit.frag, hit.bond, temp), ...chem()];
  else if (hit.kind === 'object') {
    if (!hasHit(sel, hit)) host.setSelection(selectHit(hit));
    const o = host.doc.objects[hit.object];
    const spectrum: MenuItem[] = o?.kind === 'spectrum'
      ? ['edit-spectrum', 'pick-peaks', o.technique === 'nmr' ? 'integrate' : 'spectrum-y-mode', ...('predicted' in o.source ? ['nmr-refresh'] : []), 'export-spectrum', '-']
      : o?.kind === 'table' ? ['edit-table-cell', 'table-add-row', 'table-add-column', 'table-auto-grow', '-']
      : o?.kind === 'tlc' ? ['tlc-add-lane', 'tlc-duplicate-lane', 'tlc-delete-lane', 'tlc-lane-label', 'tlc-show-rf', '-']
      : o?.kind === 'shape' || o?.kind === 'line' || o?.kind === 'orbital' ? ['object-style', '-']
      : [];
    items = [...spectrum, ...selectionItems(host, temp)];
  } else items = backgroundItems(host, temp);
  return { items, temp };
}

export function openCanvasMenu(host: CanvasMenuHost, x: number, y: number, hit: Hit, opts: { keyboard?: boolean } = {}): boolean {
  dropTemp();
  const { items, temp } = canvasMenuItems(host, hit);
  if (temp.length) offTemp = commands.register(...temp.map((c) => ({ ...c, group: 'Canvas' })));
  const done = offTemp;
  const opened = openContextMenu(x, y, items, {
    keyboard: opts.keyboard,
    onClose: () => window.setTimeout(() => { if (offTemp === done) dropTemp(); }, 0),
  });
  if (!opened && offTemp === done) dropTemp();
  return opened;
}
