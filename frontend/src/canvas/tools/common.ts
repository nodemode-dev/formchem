import { isFragment, newId, resolveStyle, type DocObject, type FormChemDocument, type Id, type Point, type TextObject } from '../../engine/model';
import type { Op } from '../../engine/ops';
import { slop } from '../../ui/touch';
import { dist, unionRect, type Rect } from '../geom';
import { selectionKey, type Hit, type Selection, type ToolContext, type ToolPointer } from '../types';
import { currentPage, Draft, type AtomRef } from './draft';

export const CLICK_SLOP_PX = 3;

export const EMPTY_SELECTION: Selection = { atoms: new Set(), bonds: new Set(), objects: new Set() };

export function makeSelection(atoms: Iterable<string> = [], bonds: Iterable<string> = [], objects: Iterable<string> = []): Selection {
  return { atoms: new Set(atoms), bonds: new Set(bonds), objects: new Set(objects) };
}

export const selectionEmpty = (s: Selection): boolean => s.atoms.size === 0 && s.bonds.size === 0 && s.objects.size === 0;

export function splitKey(key: string): { frag: Id; id: Id } {
  const i = key.indexOf('/');
  return { frag: key.slice(0, i), id: key.slice(i + 1) };
}

export function draftFor(ctx: ToolContext, near: Iterable<Id> = []): Draft {
  const doc = ctx.client.doc;
  const shown = ctx.page();
  if (doc.pages.some((p) => p.id === shown)) return new Draft(doc, shown);
  const hint = [...near, ...ctx.selection().objects, ...[...ctx.selection().atoms].map((k) => splitKey(k).frag)];
  return new Draft(doc, currentPage(doc, hint));
}

export function commitDraft(ctx: ToolContext, label: string, d: Draft, opts?: { coalesce?: string }): boolean {
  ctx.client.preview(null);
  if (d.empty) return false;
  return ctx.client.commit(label, d.ops, opts) !== null;
}

export function previewDraft(ctx: ToolContext, d: Draft | null, extra: Op[] = []): void {
  if (!d || (d.empty && !extra.length)) {
    ctx.client.preview(extra.length ? extra : null);
    return;
  }
  ctx.client.preview([...d.ops, ...extra]);
}

export const atomRef = (h: Hit): AtomRef | null => (h.kind === 'atom' ? { frag: h.frag, atom: h.atom } : null);

export const moved = (a: ToolPointer, b: ToolPointer): boolean => dist(a.screen, b.screen) > slop(CLICK_SLOP_PX);

export function ignoreSet(atoms: Iterable<AtomRef>): Set<string> {
  const s = new Set<string>();
  for (const r of atoms) {
    s.add(r.atom);
    s.add(selectionKey(r.frag, r.atom));
  }
  return s;
}

export const PREVIEW_NOTE = 'o_preview_note';

export function noteOps(doc: FormChemDocument, page: Id, at: Point, text: string): Op[] {
  const note: TextObject = { id: PREVIEW_NOTE, kind: 'text', x: at[0], y: at[1], runs: [{ t: text, size: 8 }] };
  const p = doc.pages.find((q) => q.id === page) ?? doc.pages[0];
  return [
    { op: 'set', path: ['objects', PREVIEW_NOTE], value: note },
    { op: 'ins', path: ['pages', { id: p.id }, 'order'], value: PREVIEW_NOTE },
  ];
}

export function textOf(obj: { runs?: { t: string }[] }): string {
  return (obj.runs ?? []).map((r) => r.t).join('');
}

export function objectBounds(doc: FormChemDocument, obj: DocObject, depth = 0): Rect | null {
  switch (obj.kind) {
    case 'fragment': {
      const atoms = Object.values(obj.atoms);
      if (!atoms.length) return null;
      return unionRect(atoms.map((a) => ({ x: a.x, y: a.y, w: 0, h: 0 })));
    }
    case 'text':
    case 'caption': {
      const size = resolveStyle(doc, obj).caption_font.size;
      const lines = textOf(obj).split('\n');
      const longest = Math.max(1, ...lines.map((l) => l.length));
      return { x: obj.x, y: obj.y, w: obj.w ?? longest * size * 0.6, h: lines.length * size * 1.2 };
    }
    case 'arrow': {
      const pts: Rect[] = [{ x: obj.x1, y: obj.y1, w: 0, h: 0 }, { x: obj.x2, y: obj.y2, w: 0, h: 0 }];
      const c = Math.hypot(obj.x2 - obj.x1, obj.y2 - obj.y1);
      if (obj.bend && c > 0) {
        const lx = (obj.y2 - obj.y1) / c;
        const ly = -(obj.x2 - obj.x1) / c;
        const s = (c / 2) * Math.tan((obj.bend * Math.PI) / 720);
        const mx = (obj.x1 + obj.x2) / 2 + lx * s;
        const my = (obj.y1 + obj.y2) / 2 + ly * s;
        pts.push({ x: mx, y: my, w: 0, h: 0 });
        if (Math.abs(obj.bend) > 180) {
          const r = c / (2 * Math.sin((Math.abs(obj.bend) * Math.PI) / 360));
          const ox = mx - lx * Math.sign(s) * r;
          const oy = my - ly * Math.sign(s) * r;
          pts.push({ x: ox - r, y: oy - r, w: 2 * r, h: 2 * r });
        }
      }
      return unionRect(pts);
    }
    case 'plus': {
      const s = obj.size ?? resolveStyle(doc, obj).bond_length * 0.6;
      return { x: obj.x - s / 2, y: obj.y - s / 2, w: s, h: s };
    }
    case 'orbital':
      return { x: obj.x - obj.size / 2, y: obj.y - obj.size / 2, w: obj.size, h: obj.size };
    case 'line':
      return unionRect(obj.points.map((p) => ({ x: p[0], y: p[1], w: 0, h: 0 })));
    case 'table':
      return { x: obj.x, y: obj.y, w: obj.cols.reduce((s, c) => s + c, 0), h: obj.rows.reduce((s, r) => s + r.h, 0) };
    case 'group': {
      if (depth > 32) return null;
      const rs: Rect[] = [];
      for (const c of obj.children) {
        const o = doc.objects[c];
        const r = o ? objectBounds(doc, o, depth + 1) : null;
        if (r) rs.push(r);
      }
      return unionRect(rs);
    }
    case 'shape':
    case 'image':
    case 'bracket':
    case 'tlc':
    case 'spectrum':
    case 'model3d':
      return { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
    default:
      return null;
  }
}

export function topLevelObjects(doc: FormChemDocument, page: Id): Id[] {
  return (doc.pages.find((p) => p.id === page) ?? doc.pages[0]).order.filter((id) => id !== PREVIEW_NOTE);
}

export function atomsOfSelection(doc: FormChemDocument, sel: Selection, withObjects = true): Map<Id, Set<Id>> {
  const out = new Map<Id, Set<Id>>();
  const put = (f: Id, a: Id): void => {
    let s = out.get(f);
    if (!s) out.set(f, (s = new Set()));
    s.add(a);
  };
  for (const k of sel.atoms) {
    const { frag, id } = splitKey(k);
    const f = doc.objects[frag];
    if (isFragment(f) && f.atoms[id]) put(frag, id);
  }
  for (const k of sel.bonds) {
    const { frag, id } = splitKey(k);
    const f = doc.objects[frag];
    const b = isFragment(f) ? f.bonds[id] : undefined;
    if (b) {
      put(frag, b.a);
      put(frag, b.b);
    }
  }
  if (withObjects) {
    for (const oid of sel.objects) {
      const f = doc.objects[oid];
      if (isFragment(f)) for (const a of Object.keys(f.atoms)) put(oid, a);
    }
  }
  return out;
}

export function selectFragment(doc: FormChemDocument, fid: Id): Selection {
  const f = doc.objects[fid];
  if (!isFragment(f)) return EMPTY_SELECTION;
  return makeSelection(
    Object.keys(f.atoms).map((a) => selectionKey(fid, a)),
    Object.keys(f.bonds).map((b) => selectionKey(fid, b)),
  );
}

export const freshTextId = (): Id => newId('o');
