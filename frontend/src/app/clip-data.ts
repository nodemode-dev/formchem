import { objectBoxById } from '../canvas/render/bounds';
import { pageObjects } from '../canvas/selection';
import { atomsOfSelection } from '../canvas/tools/common';
import { Draft } from '../canvas/tools/draft';
import { translateSelection } from '../canvas/tools/transform';
import { selectionKey, type Selection } from '../canvas/types';
import {
  FORMAT,
  FORMAT_VERSION,
  isFragment,
  newId,
  nowIso,
  resolveStyle,
  validate,
  type Anchor,
  type Atom,
  type Bond,
  type DocObject,
  type Expansion,
  type FormChemDocument,
  type Fragment,
  type Id,
  type Media,
  type Page,
  type Point,
  type Reaction,
  type ReactionStep,
  type Style,
  type StyleOverride,
} from '../engine/model';
import type { Op } from '../engine/ops';

export const CLIP_MIME = 'application/x-formchem+json';
export const CLIP_KIND = 'formchem-clipboard';

export interface ClipMeta { kind: typeof CLIP_KIND; from: Id; page: Id; media?: Record<Id, string> }

export interface Bounds { x: number; y: number; w: number; h: number }

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const clone = <T>(v: T): T => structuredClone(v);

function childrenOf(doc: FormChemDocument, id: Id, out: Set<Id>, depth = 0): void {
  if (out.has(id) || depth > 32) return;
  const o = doc.objects[id];
  if (!o) return;
  out.add(id);
  if (o.kind === 'group') for (const c of o.children) childrenOf(doc, c, out, depth + 1);
}

function expansionsUsed(doc: FormChemDocument, atoms: Iterable<Atom>, out: Record<Id, Expansion>, depth = 0): void {
  if (depth > 16) return;
  for (const a of atoms) {
    const eid = a.expansion;
    const e = eid ? doc.expansions?.[eid] : undefined;
    if (!eid || !e || out[eid]) continue;
    out[eid] = clone(e);
    expansionsUsed(doc, Object.values(e.atoms), out, depth + 1);
  }
}

function partialFragment(f: Fragment, keep: ReadonlySet<Id>): Fragment {
  const atoms: Record<Id, Atom> = {};
  const bonds: Record<Id, Bond> = {};
  for (const id of keep) if (f.atoms[id]) atoms[id] = clone(f.atoms[id]);
  for (const b of Object.values(f.bonds)) if (keep.has(b.a) && keep.has(b.b)) bonds[b.id] = clone(b);
  const out: Fragment = { ...clone(f), atoms, bonds };
  if (f.stereo_groups) {
    const groups = f.stereo_groups.map((g) => ({ ...g, atoms: (g.atoms ?? []).filter((a) => keep.has(a)) })).filter((g) => g.atoms.length);
    if (groups.length) out.stereo_groups = groups;
    else delete out.stereo_groups;
  }
  return out;
}

function stepFor(step: ReactionStep, kept: ReadonlySet<Id>): ReactionStep | null {
  if (!kept.has(step.arrow)) return null;
  const only = (ids: Id[] | undefined): Id[] => (ids ?? []).filter((id) => kept.has(id));
  const out: ReactionStep = { ...clone(step), reactants: only(step.reactants), products: only(step.products), agents: only(step.agents) };
  if (step.conditions) out.conditions = only(step.conditions);
  if (step.coefficients) out.coefficients = Object.fromEntries(Object.entries(step.coefficients).filter(([id]) => kept.has(id)));
  if (step.stoich) {
    const s = clone(step.stoich);
    s.components = Object.fromEntries(Object.entries(s.components ?? {}).filter(([id]) => kept.has(id)));
    if (s.limiting && !kept.has(s.limiting)) delete s.limiting;
    if (s.product && !kept.has(s.product)) delete s.product;
    out.stoich = s;
  }
  return out;
}

export function clipPage(doc: FormChemDocument): Page | null {
  return doc.pages.find((p) => p.order.length > 0) ?? doc.pages[0] ?? null;
}

export function clipMeta(doc: FormChemDocument): ClipMeta | null {
  const m = doc.meta?.clipboard;
  return isRec(m) && m.kind === CLIP_KIND && typeof m.from === 'string' ? (m as unknown as ClipMeta) : null;
}

export function extractClip(doc: FormChemDocument, page: Page, sel: Selection): FormChemDocument | null {
  const kept = new Set<Id>();
  const partial = new Map<Id, Set<Id>>();
  const empty = !sel.atoms.size && !sel.bonds.size && !sel.objects.size;
  if (empty) {
    for (const id of page.order) childrenOf(doc, id, kept);
  } else {
    for (const [fid, atoms] of atomsOfSelection(doc, sel)) {
      const f = doc.objects[fid];
      if (!isFragment(f)) continue;
      kept.add(fid);
      if (atoms.size < Object.keys(f.atoms).length) partial.set(fid, atoms);
    }
    for (const id of sel.objects) childrenOf(doc, id, kept);
  }
  for (const fid of partial.keys()) if (sel.objects.has(fid)) partial.delete(fid);
  if (!kept.size) return null;

  const objects: Record<Id, DocObject> = {};
  for (const id of kept) {
    const o = doc.objects[id];
    if (!o) continue;
    const part = partial.get(id);
    objects[id] = isFragment(o) && part ? partialFragment(o, part) : clone(o);
  }
  for (const o of Object.values(objects)) {
    if (o.kind === 'group') o.children = o.children.filter((c) => kept.has(c));
    if (isFragment(o) && o.rgroups) {
      for (const [k, def] of Object.entries(o.rgroups)) {
        def.members = def.members.filter((m) => kept.has(m));
        if (def.attach) def.attach = Object.fromEntries(Object.entries(def.attach).filter(([m]) => kept.has(m)));
        if (!def.members.length) delete o.rgroups[k];
      }
      if (!Object.keys(o.rgroups).length) delete o.rgroups;
    }
  }
  for (const [id, o] of Object.entries(objects)) if (o.kind === 'group' && !o.children.length) delete objects[id];

  const order: Id[] = [];
  const walk = (ids: readonly Id[], parentKept: boolean, depth: number): void => {
    for (const id of ids) {
      const o = doc.objects[id];
      if (!o || depth > 32) continue;
      const here = id in objects;
      if (here && !parentKept) order.push(id);
      if (o.kind === 'group') walk(o.children, parentKept || here, depth + 1);
    }
  };
  walk(page.order, false, 0);
  if (!order.length) return null;

  const expansions: Record<Id, Expansion> = {};
  for (const o of Object.values(objects)) if (isFragment(o)) expansionsUsed(doc, Object.values(o.atoms), expansions);
  const media: Record<Id, Media> = {};
  for (const o of Object.values(objects)) {
    const ids = o.kind === 'image' ? [o.media]
      : o.kind === 'model3d' ? [o.snapshot, 'media' in o.source ? o.source.media : undefined]
      : o.kind === 'spectrum' && 'media' in o.source ? [o.source.media]
      : [];
    for (const m of ids) if (m && doc.media?.[m]) media[m] = clone(doc.media[m]);
  }
  const reactions: Reaction[] = [];
  const objectIds = new Set(Object.keys(objects));
  for (const r of page.reactions ?? []) {
    const steps = r.steps.map((s) => stepFor(s, objectIds)).filter((s): s is ReactionStep => !!s);
    if (steps.length) reactions.push({ id: r.id, steps });
  }

  const at = nowIso();
  const style = resolveStyle(doc);
  const out: FormChemDocument = {
    format: FORMAT,
    format_version: FORMAT_VERSION,
    id: newId('d'),
    title: doc.title,
    created: at,
    modified: at,
    style: clone(style),
    pages: [{ id: page.id, size: clone(page.size), order, ...(reactions.length ? { reactions } : {}) }],
    objects,
    meta: { app: 'FormChem', clipboard: { kind: CLIP_KIND, from: doc.id, page: page.id } satisfies ClipMeta },
  };
  if (Object.keys(expansions).length) out.expansions = expansions;
  if (Object.keys(media).length) out.media = media;
  return out;
}

export function clipBounds(doc: FormChemDocument, page: Page): Bounds | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of page.order) {
    const b = objectBoxById(doc, id);
    if (!b) continue;
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function clipFragments(doc: FormChemDocument): Fragment[] {
  const page = clipPage(doc);
  if (!page) return [];
  const out: Fragment[] = [];
  for (const id of pageObjects(doc, page)) {
    const o = doc.objects[id];
    if (isFragment(o) && Object.keys(o.atoms).length) out.push(o);
  }
  return out;
}

export function readClip(text: string): FormChemDocument | null {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!isRec(raw)) return null;
  if (raw.format !== FORMAT && isRec(raw.document)) raw = raw.document;
  if (!isRec(raw) || raw.format !== FORMAT) return null;
  const doc = raw as unknown as FormChemDocument;
  if (!isRec(doc.meta)) (doc as { meta: Rec }).meta = {};
  if (!isRec(doc.style)) (doc as { style: Rec }).style = {};
  return validate(doc).length ? null : doc;
}

function styleDiff(src: Style, dst: Style): StyleOverride {
  const out: Rec = {};
  const a = src as unknown as Rec, b = dst as unknown as Rec;
  for (const k of Object.keys(a)) {
    if (k === 'preset' || a[k] === undefined) continue;
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = clone(a[k]);
  }
  return out as StyleOverride;
}

export interface MediaMap { [oldId: Id]: { id: Id; media: Media | null } }

export interface PastePlan { ops: Op[]; top: Id[]; atoms: string[]; bonds: string[]; objects: Id[]; fragments: Id[] }

export interface PasteOptions { at: Point | null; keepStyle?: boolean; media?: MediaMap; offset?: Point }

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function pastePlan(target: FormChemDocument, pageId: Id, clip: FormChemDocument, opts: PasteOptions): PastePlan | null {
  const page = clipPage(clip);
  const dest = target.pages.find((p) => p.id === pageId);
  if (!page || !dest || !page.order.length) return null;

  let source = clip;
  const box = clipBounds(clip, page);
  let dx = 0, dy = 0;
  if (opts.at && box) {
    dx = opts.at[0] - (box.x + box.w / 2);
    dy = opts.at[1] - (box.y + box.h / 2);
  } else if (opts.offset) {
    [dx, dy] = opts.offset;
  }
  if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) {
    const d = new Draft(clip, page.id);
    const atoms: string[] = [];
    for (const id of page.order) {
      const o = clip.objects[id];
      if (isFragment(o)) for (const a of Object.keys(o.atoms)) atoms.push(selectionKey(id, a));
    }
    translateSelection(d, { atoms: new Set(atoms), bonds: new Set(), objects: new Set(page.order) }, dx, dy);
    source = d.doc;
  }

  const ids = new Map<Id, Id>();
  const fresh = (old: Id, prefix: string): Id => {
    let id = ids.get(old);
    if (!id) ids.set(old, (id = newId(prefix)));
    return id;
  };
  const all = pageObjects(source, page);
  for (const id of all) fresh(id, isFragment(source.objects[id]) ? 'f' : 'o');
  for (const id of all) {
    const o = source.objects[id];
    if (!isFragment(o)) continue;
    for (const a of Object.keys(o.atoms)) fresh(a, 'a');
    for (const b of Object.keys(o.bonds)) fresh(b, 'b');
  }
  const map = (id: Id): Id => ids.get(id) ?? id;
  const has = (id: Id | undefined): id is Id => !!id && ids.has(id);

  const ops: Op[] = [];
  const expMap = new Map<Id, Id>();
  const srcExp = source.expansions ?? {};
  const haveExp = { ...(target.expansions ?? {}) };
  const expOps: Op[] = [];
  for (const [eid, e] of Object.entries(srcExp)) {
    const there = haveExp[eid];
    if (there && sameJson(there, e)) { expMap.set(eid, eid); continue; }
    const nid = there ? newId('e') : eid;
    expMap.set(eid, nid);
    haveExp[nid] = e;
  }
  for (const [eid, e] of Object.entries(srcExp)) {
    const nid = expMap.get(eid)!;
    if (target.expansions?.[nid]) continue;
    const atoms: Record<Id, Atom> = {};
    for (const [aid, a] of Object.entries(e.atoms)) atoms[aid] = a.expansion && expMap.has(a.expansion) ? { ...a, expansion: expMap.get(a.expansion) } : a;
    expOps.push({ op: 'set', path: ['expansions', nid], value: { ...clone(e), id: nid, atoms: clone(atoms) } });
  }
  if (expOps.length) {
    if (!target.expansions) ops.push({ op: 'set', path: ['expansions'], value: {} });
    ops.push(...expOps);
  }

  const media = opts.media ?? {};
  const mediaOps: Op[] = [];
  for (const m of Object.values(media)) {
    if (m.media && !target.media?.[m.id]) mediaOps.push({ op: 'set', path: ['media', m.id], value: m.media });
  }
  if (mediaOps.length) {
    if (!target.media) ops.push({ op: 'set', path: ['media'], value: {} });
    ops.push(...mediaOps);
  }

  const carry = opts.keepStyle === false ? {} : styleDiff(resolveStyle(clip), resolveStyle(target));
  const carried = Object.keys(carry).length > 0;
  const anchor = (a: Anchor | undefined): Anchor | undefined => {
    if (!a || !has(a.object)) return undefined;
    if ('atom' in a) return { ...a, object: map(a.object), atom: map(a.atom) };
    if ('bond' in a) return { ...a, object: map(a.object), bond: map(a.bond) };
    return { ...a, object: map(a.object), between: [map(a.between[0]), map(a.between[1])] };
  };

  const out: PastePlan = { ops, top: [], atoms: [], bonds: [], objects: [], fragments: [] };
  const skipped = new Set<Id>();
  for (const id of all) {
    const src = source.objects[id];
    const o = clone(src) as DocObject;
    const nid = map(id);
    (o as { id: Id }).id = nid;
    if (carried) o.style = { ...carry, ...(o.style ?? {}) };
    switch (o.kind) {
      case 'fragment': {
        const atoms: Record<Id, Atom> = {};
        for (const a of Object.values(o.atoms)) {
          const na: Atom = { ...a, id: map(a.id) };
          if (a.expansion) {
            if (expMap.has(a.expansion)) na.expansion = expMap.get(a.expansion);
            else if (!target.expansions?.[a.expansion]) delete na.expansion;
          }
          atoms[na.id] = na;
          out.atoms.push(selectionKey(nid, na.id));
        }
        const bonds: Record<Id, Bond> = {};
        for (const b of Object.values(o.bonds)) {
          const nb: Bond = { ...b, id: map(b.id), a: map(b.a), b: map(b.b) };
          bonds[nb.id] = nb;
          out.bonds.push(selectionKey(nid, nb.id));
        }
        o.atoms = atoms;
        o.bonds = bonds;
        if (o.conformers) {
          const keys = <T>(rec: Record<Id, T>): Record<Id, T> => Object.fromEntries(Object.entries(rec).map(([a, v]) => [map(a), v]));
          const named = (ref: string): string => { const at = ref.indexOf(':'); return at < 0 ? map(ref) : `${map(ref.slice(0, at))}${ref.slice(at)}`; };
          o.conformers = o.conformers.map((c) => ({
            ...c, coords: keys(c.coords), ...(c.h ? { h: keys(c.h) } : {}), ...(c.expanded ? { expanded: keys(c.expanded) } : {}),
            ...(c.scan ? { scan: { ...c.scan, atoms: c.scan.atoms.map(named) } } : {}),
          }));
        }
        if (o.stereo_groups) o.stereo_groups = o.stereo_groups.map((g) => ({ ...g, atoms: (g.atoms ?? []).map(map) }));
        if (o.rgroups) {
          for (const def of Object.values(o.rgroups)) {
            def.members = def.members.filter((m) => has(m)).map(map);
            if (def.attach) def.attach = Object.fromEntries(Object.entries(def.attach).filter(([m]) => has(m)).map(([m, list]) => [map(m), list.map(map)]));
          }
        }
        out.fragments.push(nid);
        break;
      }
      case 'caption':
        if (o.target) { if (has(o.target)) o.target = map(o.target); else delete o.target; }
        break;
      case 'arrow':
        if (o.anchors) {
          const tail = anchor(o.anchors.tail), head = anchor(o.anchors.head);
          if (tail || head) o.anchors = { ...(tail ? { tail } : {}), ...(head ? { head } : {}) };
          else delete o.anchors;
        }
        break;
      case 'bracket':
        if (o.fragment) {
          if (has(o.fragment)) { o.fragment = map(o.fragment); if (o.atoms) o.atoms = o.atoms.filter((a) => has(a)).map(map); }
          else { delete o.fragment; delete o.atoms; }
        }
        break;
      case 'orbital':
        if (o.atom) { if (has(o.atom.object)) o.atom = { object: map(o.atom.object), atom: map(o.atom.atom) }; else delete o.atom; }
        break;
      case 'table':
        for (const r of o.rows) for (const c of r.cells) if (c.object) { if (has(c.object)) c.object = map(c.object); else delete c.object; }
        break;
      case 'group':
        o.children = o.children.filter((c) => has(c)).map(map);
        break;
      case 'image': {
        const m = media[o.media];
        if (m) o.media = m.id;
        else if (!target.media?.[o.media]) { skipped.add(id); continue; }
        break;
      }
      case 'spectrum': {
        if ('media' in o.source) {
          const m = media[o.source.media];
          if (m) o.source = { ...o.source, media: m.id };
          else if (!target.media?.[o.source.media]) { skipped.add(id); continue; }
        } else if (has(o.source.predicted.fragment)) o.source = { predicted: { ...o.source.predicted, fragment: map(o.source.predicted.fragment) } };
        const refs = <T extends { id: Id; atoms?: { object: Id; atoms: Id[] } }>(list: T[] | undefined): T[] | undefined => list?.map((k) => {
          const next = { ...k, id: newId('k') };
          if (k.atoms) { if (has(k.atoms.object)) next.atoms = { object: map(k.atoms.object), atoms: k.atoms.atoms.map(map) }; else delete next.atoms; }
          return next;
        });
        if (o.peaks) o.peaks = refs(o.peaks);
        if (o.integrals) o.integrals = refs(o.integrals);
        if (o.multiplets) o.multiplets = refs(o.multiplets);
        if (o.overlays) o.overlays = o.overlays.filter((v) => has(v)).map(map);
        break;
      }
      case 'model3d': {
        if ('fragment' in o.source) {
          const f = o.source.fragment;
          if (has(f)) {
            o.source = { fragment: map(f) };
            if (o.labels) o.labels = o.labels.map((l) => ({ ...l, atoms: l.atoms.map((a) => { const [atom, h] = a.split(':'); return h ? `${map(atom)}:${h}` : map(atom); }) }));
          } else if (target.objects[f]?.kind !== 'fragment') { skipped.add(id); continue; }
        } else {
          const m = media[o.source.media];
          if (m) o.source = { ...o.source, media: m.id };
          else if (!target.media?.[o.source.media]) { skipped.add(id); continue; }
        }
        if (o.snapshot) {
          const s = media[o.snapshot];
          if (s) o.snapshot = s.id;
          else if (!target.media?.[o.snapshot]) delete o.snapshot;
        }
        break;
      }
      default:
        break;
    }
    ops.push({ op: 'set', path: ['objects', nid], value: o });
    out.objects.push(nid);
  }

  const reactionIds = new Map<Id, Id>();
  const stepIds = new Map<Id, Id>();
  const reactions: Reaction[] = [];
  for (const r of page.reactions ?? []) {
    const steps: ReactionStep[] = [];
    for (const s of r.steps) {
      if (!has(s.arrow) || skipped.has(s.arrow)) continue;
      const sid = newId('s');
      stepIds.set(s.id, sid);
      const list = (v: Id[] | undefined): Id[] => (v ?? []).filter((id) => has(id) && !skipped.has(id)).map(map);
      const ns: ReactionStep = { ...clone(s), id: sid, arrow: map(s.arrow), reactants: list(s.reactants), products: list(s.products), agents: list(s.agents) };
      if (s.conditions) ns.conditions = list(s.conditions);
      if (s.coefficients) ns.coefficients = Object.fromEntries(Object.entries(s.coefficients).filter(([id]) => has(id)).map(([id, v]) => [map(id), v]));
      if (s.stoich) {
        const st = clone(s.stoich);
        st.components = Object.fromEntries(Object.entries(st.components ?? {}).filter(([id]) => has(id)).map(([id, v]) => [map(id), v]));
        if (st.limiting) { if (has(st.limiting)) st.limiting = map(st.limiting); else delete st.limiting; }
        if (st.product) { if (has(st.product)) st.product = map(st.product); else delete st.product; }
        ns.stoich = st;
      }
      steps.push(ns);
    }
    if (!steps.length) continue;
    const rid = newId('r');
    reactionIds.set(r.id, rid);
    reactions.push({ id: rid, steps });
  }
  for (const op of ops) {
    const v = op.op === 'set' && isRec(op.value) ? (op.value as unknown as DocObject) : null;
    if (v?.kind !== 'table' || !v.stoich) continue;
    const rid = reactionIds.get(v.stoich.reaction), sid = stepIds.get(v.stoich.step);
    if (rid && sid) v.stoich = { reaction: rid, step: sid };
    else delete v.stoich;
  }

  for (const id of page.order) {
    if (!has(id) || skipped.has(id)) continue;
    const nid = map(id);
    ops.push({ op: 'ins', path: ['pages', { id: dest.id }, 'order'], value: nid });
    out.top.push(nid);
  }
  if (!out.top.length) return null;
  if (reactions.length) {
    if (dest.reactions) for (const r of reactions) ops.push({ op: 'ins', path: ['pages', { id: dest.id }, 'reactions'], value: r });
    else ops.push({ op: 'set', path: ['pages', { id: dest.id }, 'reactions'], value: reactions });
  }
  out.objects = out.objects.filter((id) => !skipped.has(id));
  return out;
}

export function fragmentsDoc(frags: Fragment[], title = 'Clipboard', extra: { objects?: DocObject[]; reactions?: Reaction[] } = {}): FormChemDocument {
  const at = nowIso();
  const objects: Record<Id, DocObject> = {};
  const order: Id[] = [];
  for (const o of [...frags, ...(extra.objects ?? [])]) {
    objects[o.id] = o;
    order.push(o.id);
  }
  const page: Page = { id: newId('p'), size: 'auto', order };
  if (extra.reactions?.length) page.reactions = extra.reactions;
  return { format: FORMAT, format_version: FORMAT_VERSION, id: newId('d'), title, created: at, modified: at, style: {}, pages: [page], objects, meta: {} };
}
