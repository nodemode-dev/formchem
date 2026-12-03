import { isFragment, resolveStyle, type DocObject, type FormChemDocument, type Font, type Id, type Point, type Run, type Style } from '../../engine/model';
import { objectPath } from '../../engine/ops';
import { dist, dot, rectCentre, sub, type Rect } from '../geom';
import { selectionKey, type Selection, type ToolContext } from '../types';
import { atomsOfSelection, commitDraft, draftFor, makeSelection, objectBounds, selectionEmpty, topLevelObjects } from './common';
import type { Draft } from './draft';
import { setBox } from './handles';
import { mapSelection, selectionBounds } from './transform';

export const SCALE_MIN = 0.05;
export const SCALE_MAX = 20;
export const SCALE_STEP = 1.1;
export const SCALE_HANDLE_PAD_PX = 8;
const MIN_EXTENT = 0.5;
const EPS = 0.006;

export type ScaleCorner = 'nw' | 'ne' | 'se' | 'sw';
export interface ScaleHandle { corner: ScaleCorner; fx: 0 | 1; fy: 0 | 1; base: Point; at: Point }
export interface ScaleOpts { labels: boolean }
export interface ScaleResult { k: number; bondLength: number | null }

const CORNERS: [ScaleCorner, 0 | 1, 0 | 1][] = [['nw', 0, 0], ['ne', 1, 0], ['se', 1, 1], ['sw', 0, 1]];

export const SCALE_CURSORS: Record<ScaleCorner, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize' };

type StyleKey = 'bond_length' | 'line_width' | 'bold_width' | 'hash_spacing' | 'margin_width' | 'bond_spacing_abs' | 'label_font' | 'caption_font';

const GEOMETRY: Partial<Record<string, StyleKey[]>> = { fragment: ['bond_length'] };
const LABELS: Partial<Record<string, StyleKey[]>> = {
  fragment: ['line_width', 'bold_width', 'hash_spacing', 'margin_width', 'bond_spacing_abs', 'label_font'],
  text: ['caption_font'],
  caption: ['caption_font'],
  table: ['line_width', 'caption_font'],
  tlc: ['line_width', 'caption_font'],
  bracket: ['bond_length', 'line_width', 'bold_width', 'caption_font'],
  arrow: ['bond_length', 'line_width', 'bold_width'],
  line: ['line_width'],
  shape: ['line_width'],
  plus: ['line_width'],
  orbital: ['line_width'],
};

const round = (v: number): number => Math.round(v * 100) / 100;
export const clampScale = (k: number): number => Math.min(SCALE_MAX, Math.max(SCALE_MIN, k));

function holdsFragment(doc: FormChemDocument, id: Id, depth = 0): boolean {
  const o = doc.objects[id];
  if (!o || depth > 32) return false;
  if (isFragment(o)) return Object.keys(o.atoms).length > 0;
  return o.kind === 'group' && o.children.some((c) => holdsFragment(doc, c, depth + 1));
}

export function hasStructure(doc: FormChemDocument, sel: Selection): boolean {
  return sel.atoms.size > 0 || sel.bonds.size > 0 || [...sel.objects].some((id) => holdsFragment(doc, id));
}

export function fragmentAtoms(doc: FormChemDocument, sel: Selection): Map<Id, Set<Id>> {
  const out = atomsOfSelection(doc, sel);
  const walk = (id: Id, depth: number): void => {
    const o = doc.objects[id];
    if (!o || depth > 32) return;
    if (isFragment(o)) out.set(id, new Set(Object.keys(o.atoms)));
    else if (o.kind === 'group') for (const c of o.children) walk(c, depth + 1);
  };
  for (const id of sel.objects) {
    const o = doc.objects[id];
    if (o?.kind === 'group') walk(id, 0);
  }
  return out;
}

export function selectionBondLength(doc: FormChemDocument, sel: Selection): number | null {
  const lens: number[] = [];
  let fallback: number | null = null;
  for (const [fid, atoms] of fragmentAtoms(doc, sel)) {
    const f = doc.objects[fid];
    if (!isFragment(f)) continue;
    fallback ??= resolveStyle(doc, f).bond_length;
    for (const b of Object.values(f.bonds)) {
      const a = f.atoms[b.a], c = f.atoms[b.b];
      if (a && c && atoms.has(b.a) && atoms.has(b.b)) lens.push(Math.hypot(a.x - c.x, a.y - c.y));
    }
  }
  if (!lens.length) return fallback;
  lens.sort((a, b) => a - b);
  const m = lens.length >> 1;
  return lens.length % 2 ? lens[m] : (lens[m - 1] + lens[m]) / 2;
}

export function scaleHandles(doc: FormChemDocument, sel: Selection, zoom: number): ScaleHandle[] {
  if (!hasStructure(doc, sel)) return [];
  const r = selectionBounds(doc, sel);
  if (!r || Math.max(r.w, r.h) < MIN_EXTENT) return [];
  const pad = SCALE_HANDLE_PAD_PX / Math.max(zoom, 1e-6);
  return CORNERS.map(([corner, fx, fy]) => {
    const base: Point = [r.x + r.w * fx, r.y + r.h * fy];
    return { corner, fx, fy, base, at: [base[0] + (fx ? pad : -pad), base[1] + (fy ? pad : -pad)] };
  });
}

export function scaleHandleAt(doc: FormChemDocument, sel: Selection, p: Point, zoom: number, slopPx: number): ScaleHandle | null {
  let best: ScaleHandle | null = null;
  let bestD = slopPx / Math.max(zoom, 1e-6);
  for (const h of scaleHandles(doc, sel, zoom)) {
    const d = dist(h.at, p);
    if (d <= bestD) { bestD = d; best = h; }
  }
  return best;
}

export function scaleFromDrag(h: ScaleHandle, r: Rect, p: Point, aboutCentre: boolean, coarse: boolean): { k: number; centre: Point } {
  const centre: Point = aboutCentre ? rectCentre(r) : [r.x + r.w * (1 - h.fx), r.y + r.h * (1 - h.fy)];
  const v = sub(h.base, centre);
  const vv = dot(v, v);
  if (vv < 1e-9) return { k: 1, centre };
  const q = sub(sub(p, sub(h.at, h.base)), centre);
  const raw = dot(q, v) / vv;
  const k = coarse ? Math.round(raw * 10) / 10 : Math.round(raw * 100) / 100;
  return { k: clampScale(k), centre };
}

function restyle(d: Draft, base: FormChemDocument, obj: DocObject, k: number, labels: boolean): void {
  const keys = [...(GEOMETRY[obj.kind] ?? []), ...(labels ? LABELS[obj.kind] ?? [] : [])];
  if (!keys.length) return;
  const own = resolveStyle(base, obj);
  const plain = resolveStyle(base);
  const next: Record<string, unknown> = { ...(obj.style ?? {}) };
  for (const key of keys) {
    if (key === 'label_font' || key === 'caption_font') {
      const f: Font = own[key];
      const size = round(f.size * k);
      const ref = plain[key];
      if (Math.abs(size - ref.size) < EPS && f.family === ref.family && !!f.bold === !!ref.bold && !!f.italic === !!ref.italic) delete next[key];
      else next[key] = { ...f, size };
      continue;
    }
    const cur = own[key as keyof Style] as number | undefined;
    if (cur === undefined) continue;
    const v = round(cur * k);
    const ref = plain[key as keyof Style] as number | undefined;
    if (ref !== undefined && Math.abs(v - ref) < EPS) delete next[key];
    else next[key] = v;
  }
  const path = objectPath(obj.id, 'style');
  if (Object.keys(next).length) d.push({ op: 'set', path, value: next });
  else if (obj.style) d.push({ op: 'set', path });
}

function scaledRuns(runs: Run[] | undefined, k: number): Run[] | null {
  if (!runs?.some((r) => r.size)) return null;
  return runs.map((r) => (r.size ? { ...r, size: round(r.size * k) } : r));
}

function resizeObject(d: Draft, base: FormChemDocument, id: Id, k: number, labels: boolean, depth = 0): void {
  const was = base.objects[id];
  const cur = d.doc.objects[id];
  if (!was || !cur || depth > 32 || isFragment(was)) return;
  const set = (key: string, value: unknown): void => d.push({ op: 'set', path: objectPath(id, key), value });
  switch (cur.kind) {
    case 'group':
      for (const c of cur.children) resizeObject(d, base, c, k, labels, depth + 1);
      return;
    case 'shape':
    case 'image':
    case 'bracket':
    case 'tlc':
    case 'spectrum':
    case 'model3d':
    case 'table': {
      const r = objectBounds(d.doc, cur);
      if (!r) break;
      const [cx, cy] = rectCentre(r);
      const w = r.w * k, h = r.h * k;
      setBox(d, cur, r, { x: cx - w / 2, y: cy - h / 2, w, h });
      if (cur.kind === 'shape' && cur.radius) set('radius', cur.radius * k);
      if (labels && cur.kind === 'shape' && cur.stroke?.width) set('stroke', { ...cur.stroke, width: round(cur.stroke.width * k) });
      if (labels && cur.kind === 'table') {
        if (cur.padding) set('padding', round(cur.padding * k));
        const now = d.doc.objects[id];
        if (now?.kind === 'table' && now.rows.some((row) => row.cells.some((c) => c.runs?.some((r) => r.size)))) {
          set('rows', now.rows.map((row) => ({ ...row, cells: row.cells.map((c) => (c.runs ? { ...c, runs: scaledRuns(c.runs, k) ?? c.runs } : c)) })));
        }
      }
      break;
    }
    case 'text':
    case 'caption': {
      if (!labels) break;
      const r = objectBounds(d.doc, cur);
      if (!r) break;
      const anchored = cur.kind === 'caption' && !!cur.target && !!cur.offset;
      const runs = scaledRuns(cur.runs, k);
      if (runs) set('runs', runs);
      if (cur.w !== undefined) set('w', cur.w * k);
      set('x', r.x + r.w / 2 - (r.w * k) / 2);
      set('y', anchored ? r.y : r.y + r.h / 2 - (r.h * k) / 2);
      break;
    }
    case 'plus':
      set('size', round((cur.size ?? 0.6 * resolveStyle(base, was).bond_length) * k));
      break;
    case 'orbital':
      set('size', round(cur.size * k));
      break;
    case 'arrow':
      if (cur.shorter) set('shorter', cur.shorter * k);
      if (labels) {
        if (cur.head_length) set('head_length', round(cur.head_length * k));
        if (cur.head_width) set('head_width', round(cur.head_width * k));
        if (cur.line_width) set('line_width', round(cur.line_width * k));
      }
      break;
    case 'line':
      if (labels && cur.stroke?.width) set('stroke', { ...cur.stroke, width: round(cur.stroke.width * k) });
      break;
    default:
      break;
  }
  restyle(d, base, was, k, labels);
}

export function scaleSelection(d: Draft, sel: Selection, k: number, centre: Point | undefined, opts: ScaleOpts): void {
  const r = selectionBounds(d.doc, sel);
  if (!r || !(k > 0) || Math.abs(k - 1) < 1e-9) return;
  const c = centre ?? rectCentre(r);
  const base = d.doc;
  mapSelection(d, sel, (p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]);
  for (const [fid, atoms] of fragmentAtoms(base, sel)) {
    const f = base.objects[fid];
    if (isFragment(f) && atoms.size === Object.keys(f.atoms).length) restyle(d, base, f, k, opts.labels);
  }
  for (const id of sel.objects) resizeObject(d, base, id, k, opts.labels);
}

export function scaleTargets(doc: FormChemDocument, sel: Selection, page: Id): Selection[] {
  if (!selectionEmpty(sel)) return [sel];
  const out: Selection[] = [];
  for (const id of topLevelObjects(doc, page)) {
    const o = doc.objects[id];
    if (!o || o.locked || o.hidden || !holdsFragment(doc, id)) continue;
    if (isFragment(o)) out.push(makeSelection(Object.keys(o.atoms).map((a) => selectionKey(id, a)), Object.keys(o.bonds).map((b) => selectionKey(id, b))));
    else out.push(makeSelection([], [], [id]));
  }
  return out;
}

export function targetsBondLength(doc: FormChemDocument, targets: Selection[]): number | null {
  if (!targets.length) return null;
  const all = makeSelection(targets.flatMap((s) => [...s.atoms]), targets.flatMap((s) => [...s.bonds]), targets.flatMap((s) => [...s.objects]));
  return selectionBondLength(doc, all);
}

export function scaleBy(ctx: ToolContext, how: { k?: number; bondLength?: number }, opts: ScaleOpts, label = 'Scale'): ScaleResult | null {
  const doc = ctx.client.doc;
  const targets = scaleTargets(doc, ctx.selection(), ctx.page());
  if (!targets.length) return null;
  const was = targetsBondLength(doc, targets);
  let k = how.k ?? (how.bondLength && was ? how.bondLength / was : 1);
  if (!Number.isFinite(k) || k <= 0) return null;
  k = clampScale(k);
  const d = draftFor(ctx);
  for (const s of targets) {
    const r = selectionBounds(d.doc, s);
    if (r) scaleSelection(d, s, k, rectCentre(r), opts);
  }
  if (!commitDraft(ctx, label, d)) return null;
  return { k, bondLength: was === null ? null : was * k };
}
