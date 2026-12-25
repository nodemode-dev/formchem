import { bondsOf, isFragment, neighbours, newId, type Atom, type Bond, type DocObject, type Fragment, type Id, type Point, type Style } from '../../engine/model';
import { atomPath, bondPath } from '../../engine/ops';
import { t } from '../../i18n';
import { flashHint } from '../../ui/status';
import { angleFrom, dot, mid, norm, perp, rotateAbout, sub } from '../geom';
import type { Hit, Tool, ToolContext, ToolPointer } from '../types';
import { fuseSide, MERGE_FRACTION, nextDirection } from './build';
import { commitDraft, draftFor, moved, previewDraft } from './common';
import type { AtomRef, Draft } from './draft';
import { hoverKey } from './hotkeys';
import { mergeAtoms } from './select';
import { invertWedges } from './transform';

export interface ArmedTemplate { id: string; name: string; objects: DocObject[]; order: Id[] }

let armed: ArmedTemplate | null = null;
const listeners = new Set<() => void>();

export const armedTemplate = (): ArmedTemplate | null => armed;

export function armTemplate(tpl: ArmedTemplate | null): void {
  armed = tpl;
  for (const fn of [...listeners]) fn();
}

export function onArmedTemplate(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

type Map2 = (p: Point) => Point;

function mainFragment(tpl: ArmedTemplate): Fragment | null {
  let best: Fragment | null = null;
  for (const o of tpl.objects) if (isFragment(o) && (!best || Object.keys(o.atoms).length > Object.keys(best.atoms).length)) best = o;
  return best;
}

const centroidOf = (f: Fragment): Point => {
  const as = Object.values(f.atoms);
  return [as.reduce((s, a) => s + a.x, 0) / as.length, as.reduce((s, a) => s + a.y, 0) / as.length];
};

export function anchorAtom(f: Fragment): Id | null {
  const atoms = Object.values(f.atoms);
  if (!atoms.length) return null;
  const star = atoms.find((a) => a.element === '*' && !a.generic && !a.query);
  if (star) return star.id;
  let best = atoms[0];
  let bestDeg = Infinity;
  for (const a of atoms) {
    const deg = neighbours(f, a.id).length;
    if (deg < bestDeg) { best = a; bestDeg = deg; }
  }
  return best.id;
}

function inRing(f: Fragment, b: Bond): boolean {
  const seen = new Set<Id>([b.a]);
  const stack: Id[] = [b.a];
  while (stack.length) {
    const x = stack.pop()!;
    for (const e of bondsOf(f, x)) {
      if (e.id === b.id) continue;
      const y = e.a === x ? e.b : e.a;
      if (y === b.b) return true;
      if (!seen.has(y)) { seen.add(y); stack.push(y); }
    }
  }
  return false;
}

export function anchorBond(f: Fragment): Bond | null {
  let fallback: Bond | null = null;
  for (const b of Object.values(f.bonds)) {
    if (!inRing(f, b)) continue;
    const ca = f.atoms[b.a]?.element === 'C' && f.atoms[b.b]?.element === 'C';
    if (ca) return b;
    fallback ??= b;
  }
  return fallback ?? Object.values(f.bonds)[0] ?? null;
}

function copyFragment(d: Draft, f: Fragment, map: Map2): { frag: Id; ids: Map<Id, Id> } {
  const fid = d.newFragment();
  const ids = new Map<Id, Id>();
  for (const a of Object.values(f.atoms)) {
    const nid = newId('a');
    ids.set(a.id, nid);
    const [x, y] = map([a.x, a.y]);
    const atom: Atom = { ...structuredClone(a), id: nid, x, y };
    d.push({ op: 'set', path: atomPath(fid, nid), value: atom });
  }
  for (const b of Object.values(f.bonds)) {
    const na = ids.get(b.a);
    const nb = ids.get(b.b);
    if (!na || !nb) continue;
    const nid = newId('b');
    d.push({ op: 'set', path: bondPath(fid, nid), value: { ...structuredClone(b), id: nid, a: na, b: nb } });
  }
  return { frag: fid, ids };
}

function shiftObject(o: DocObject, dx: number, dy: number): DocObject {
  const r = structuredClone(o) as unknown as Record<string, unknown>;
  r.id = newId('o');
  const mv = (k: string, v: number): void => { if (typeof r[k] === 'number') r[k] = (r[k] as number) + v; };
  if (Array.isArray(r.points)) r.points = (r.points as Point[]).map((p) => [p[0] + dx, p[1] + dy]);
  else { mv('x', dx); mv('y', dy); mv('x1', dx); mv('y1', dy); mv('x2', dx); mv('y2', dy); }
  return r as unknown as DocObject;
}

export function placeTemplate(d: Draft, tpl: ArmedTemplate, at: Point): Id[] {
  const pts: Point[] = [];
  for (const o of tpl.objects) if (isFragment(o)) for (const a of Object.values(o.atoms)) pts.push([a.x, a.y]);
  if (!pts.length) return [];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const dx = at[0] - (Math.min(...xs) + Math.max(...xs)) / 2;
  const dy = at[1] - (Math.min(...ys) + Math.max(...ys)) / 2;
  const out: Id[] = [];
  for (const id of tpl.order) {
    const o = tpl.objects.find((x) => x.id === id);
    if (!o) continue;
    if (isFragment(o)) out.push(copyFragment(d, o, ([x, y]) => [x + dx, y + dy]).frag);
    else if (o.kind !== 'group') out.push(d.addObject(shiftObject(o, dx, dy)));
  }
  return out;
}

function mergeNear(d: Draft, fresh: Set<Id>, style: Style): void {
  const reach = style.bond_length * MERGE_FRACTION;
  for (const aid of fresh) {
    const fid = d.fragOfAtom(aid);
    if (!fid) continue;
    const f = d.frag(fid);
    const a = f.atoms[aid];
    let best: Atom | null = null;
    let bd = reach;
    for (const b of Object.values(f.atoms)) {
      if (fresh.has(b.id)) continue;
      const dd = Math.hypot(a.x - b.x, a.y - b.y);
      if (dd < bd) { bd = dd; best = b; }
    }
    if (best) mergeAtoms(d, { frag: fid, atom: aid }, { frag: fid, atom: best.id });
  }
}

export function attachAtAtom(d: Draft, tpl: ArmedTemplate, at: AtomRef, style: Style): boolean {
  const f = mainFragment(tpl);
  const anchor = f ? anchorAtom(f) : null;
  if (!f || !anchor) return false;
  const host = d.pos(at.frag, at.atom);
  const lone = neighbours(d.frag(at.frag), at.atom).length === 0;
  const dir = lone ? 0 : nextDirection(d, at, style);
  const a0 = f.atoms[anchor];
  const own = angleFrom([a0.x, a0.y], centroidOf(f));
  const turn = Object.keys(f.atoms).length > 1 ? dir - own : 0;
  const map: Map2 = ([x, y]) => {
    const r = rotateAbout([x, y], [a0.x, a0.y], turn);
    return [r[0] - a0.x + host[0], r[1] - a0.y + host[1]];
  };
  const made = copyFragment(d, f, map);
  const newAnchor = made.ids.get(anchor)!;
  mergeAtoms(d, { frag: made.frag, atom: newAnchor }, at);
  mergeNear(d, new Set([...made.ids.values()].filter((x) => x !== newAnchor)), style);
  return true;
}

export function fuseOnBond(d: Draft, tpl: ArmedTemplate, fid: Id, bid: Id, style: Style, side?: 1 | -1): boolean {
  const f = mainFragment(tpl);
  const ab = f ? anchorBond(f) : null;
  const host = d.frag(fid).bonds[bid];
  if (!f || !ab || !host) return false;
  const pa = d.pos(fid, host.a);
  const pb = d.pos(fid, host.b);
  const ta = f.atoms[ab.a];
  const tb = f.atoms[ab.b];
  const c = centroidOf(f);
  const want = side ?? fuseSide(d, fid, bid, style);
  const normal = norm(perp(sub(pb, pa)));
  const build = (mirror: boolean): Map2 => {
    const src = (p: Point): Point => (mirror ? [p[0], -p[1]] : p);
    const u = sub(src([tb.x, tb.y]), src([ta.x, ta.y]));
    const v = sub(pb, pa);
    const k = Math.hypot(v[0], v[1]) / (Math.hypot(u[0], u[1]) || 1);
    const rot = Math.atan2(v[1], v[0]) - Math.atan2(u[1], u[0]);
    const cos = Math.cos(rot) * k;
    const sin = Math.sin(rot) * k;
    const o = src([ta.x, ta.y]);
    return (p) => {
      const q = src(p);
      const dx = q[0] - o[0];
      const dy = q[1] - o[1];
      return [pa[0] + dx * cos - dy * sin, pa[1] + dx * sin + dy * cos];
    };
  };
  const mirrored = Math.sign(dot(sub(build(false)(c), mid(pa, pb)), normal)) !== want;
  const made = copyFragment(d, f, build(mirrored));
  if (mirrored) invertWedges(d, made.frag, null);
  const na = made.ids.get(ab.a)!;
  const nb = made.ids.get(ab.b)!;
  mergeAtoms(d, { frag: made.frag, atom: na }, { frag: fid, atom: host.a });
  const f2 = d.fragOfAtom(host.a) ?? fid;
  mergeAtoms(d, { frag: f2, atom: nb }, { frag: f2, atom: host.b });
  mergeNear(d, new Set([...made.ids.values()].filter((x) => x !== na && x !== nb)), style);
  return true;
}

interface Press { at: ToolPointer; dragging: boolean }

export class TemplateTool implements Tool {
  readonly id = 'template';
  readonly cursor = 'crosshair';
  private press: Press | null = null;

  activate(): void {
    if (!armed) flashHint(t('Pick a template in Insert > Template first; then click to place it or click an atom or bond to fuse it.'), 5000);
    else flashHint(t(`Click to place ${armed.name}; click an atom or a bond to fuse it there.`), 5000);
  }

  deactivate(ctx: ToolContext): void {
    if (this.press?.dragging) ctx.client.preview(null);
    this.press = null;
  }

  down(_ctx: ToolContext, p: ToolPointer): void {
    if (p.button === 0) this.press = { at: p, dragging: false };
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const pr = this.press;
    if (!pr) {
      ctx.setHover(p.hit);
      return;
    }
    if (pr.at.hit.kind !== 'bond') return;
    if (!pr.dragging && !moved(pr.at, p)) return;
    pr.dragging = true;
    previewDraft(ctx, this.build(ctx, pr, p));
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const pr = this.press;
    this.press = null;
    if (!pr) return;
    const d = this.build(ctx, pr, p);
    if (d && armed) commitDraft(ctx, `${pr.at.hit.kind === 'none' ? t('Insert Template') : t('Fuse Template')}: ${armed.name}`, d);
    else ctx.client.preview(null);
  }

  key(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean {
    if (this.press && e.key === 'Escape') {
      this.deactivate(ctx);
      return true;
    }
    return this.press ? false : hoverKey(ctx, e, hover);
  }

  private build(ctx: ToolContext, pr: Press, p: ToolPointer): Draft | null {
    const tpl = armed;
    if (!tpl) {
      flashHint(t('Pick a template in Insert > Template first.'));
      return null;
    }
    const L = ctx.style();
    const hit = pr.at.hit;
    if (hit.kind === 'bond') {
      const d = draftFor(ctx, [hit.frag]);
      if (!isFragment(d.doc.objects[hit.frag])) return null;
      let side: 1 | -1 | undefined;
      if (pr.dragging) {
        const b = d.frag(hit.frag).bonds[hit.bond];
        const s = dot(sub(p.doc, d.pos(hit.frag, b.a)), norm(perp(sub(d.pos(hit.frag, b.b), d.pos(hit.frag, b.a)))));
        if (Math.abs(s) > 1e-6) side = s > 0 ? 1 : -1;
      }
      return fuseOnBond(d, tpl, hit.frag, hit.bond, L, side) ? d : null;
    }
    if (hit.kind === 'atom') {
      const d = draftFor(ctx, [hit.frag]);
      if (!isFragment(d.doc.objects[hit.frag])) return null;
      return attachAtAtom(d, tpl, { frag: hit.frag, atom: hit.atom }, L) ? d : null;
    }
    if (hit.kind === 'object') return null;
    const d = draftFor(ctx);
    return placeTemplate(d, tpl, pr.at.doc).length ? d : null;
  }
}
