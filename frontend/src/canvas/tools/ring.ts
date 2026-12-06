import { bondsOf, isFragment, type Id } from '../../engine/model';
import { objectPath } from '../../engine/ops';
import { angleFrom, norm, perp, snapAngle, sub, dot } from '../geom';
import { snapRingCentre } from '../grid';
import type { Hit, Tool, ToolContext, ToolPointer } from '../types';
import { fuseRing, ringAt, RING_SPECS, ringThrough, shapeAt, shapeOnAtom, shapeOnBond, spiroRing, substituentRing, toggleKekule, type RingSpec } from './build';
import { commitDraft, draftFor, moved, previewDraft } from './common';
import type { Draft } from './draft';
import { hoverKey } from './hotkeys';

interface Press { at: ToolPointer; dragging: boolean }

export class RingTool implements Tool {
  readonly id: string;
  readonly cursor = 'crosshair';
  readonly spec: RingSpec;
  private press: Press | null = null;

  constructor(id: string) {
    this.id = id;
    this.spec = RING_SPECS[id];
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
    if (pr.at.hit.kind !== 'bond' && pr.at.hit.kind !== 'atom') return;
    if (!pr.dragging && !moved(pr.at, p)) return;
    pr.dragging = true;
    previewDraft(ctx, this.build(ctx, pr, p));
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const pr = this.press;
    this.press = null;
    if (!pr) return;
    if (!pr.dragging && pr.at.shift && this.spec.fill === 'kekule' && !this.spec.shape) {
      ctx.client.preview(null);
      const k = this.kekule(ctx, pr.at.hit);
      if (k) commitDraft(ctx, 'Toggle Kekule form', k);
      return;
    }
    const d = this.build(ctx, pr, p);
    if (d) commitDraft(ctx, pr.at.hit.kind === 'bond' ? 'Fuse ring' : 'Add ring', d);
    else ctx.client.preview(null);
  }

  private kekule(ctx: ToolContext, hit: Hit): Draft | null {
    if (hit.kind !== 'bond' && hit.kind !== 'atom') return null;
    const d = draftFor(ctx, [hit.frag]);
    const f = d.doc.objects[hit.frag];
    if (!isFragment(f)) return null;
    const bonds = hit.kind === 'bond' ? [hit.bond] : bondsOf(f, hit.atom).map((b) => b.id);
    for (const bid of bonds) {
      const ring = ringThrough(d, hit.frag, bid, this.spec.size);
      if (ring && ring.length === this.spec.size && toggleKekule(d, hit.frag, ring)) return d;
    }
    return null;
  }

  key(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean {
    if (this.press && e.key === 'Escape') {
      this.deactivate(ctx);
      return true;
    }
    return this.press ? false : hoverKey(ctx, e, hover);
  }

  private build(ctx: ToolContext, pr: Press, p: ToolPointer): Draft | null {
    const d = this.place(ctx, pr, p);
    if (!d) return null;
    if (d.made && pr.at.mod && this.spec.fill === 'kekule' && this.spec.size === 6) circleRing(d.draft, d.made.frag);
    return d.draft;
  }

  private place(ctx: ToolContext, pr: Press, p: ToolPointer): { draft: Draft; made: { frag: Id } | null } | null {
    const style = ctx.style();
    const spec: RingSpec = pr.at.mod && this.spec.fill === 'kekule' && this.spec.size === 6 ? { ...this.spec, fill: 'aromatic' } : this.spec;
    const hit = pr.at.hit;
    if (hit.kind === 'bond') {
      const d = draftFor(ctx, [hit.frag]);
      const f = d.doc.objects[hit.frag];
      if (!isFragment(f) || !f.bonds[hit.bond]) return null;
      let side: 1 | -1 | undefined;
      if (pr.dragging) side = sideFromPointer(d, hit.frag, hit.bond, p);
      const made = spec.shape ? shapeOnBond(d, hit.frag, hit.bond, spec, style, side) : fuseRing(d, hit.frag, hit.bond, spec, style, side);
      return { draft: d, made };
    }
    if (hit.kind === 'atom') {
      const d = draftFor(ctx, [hit.frag]);
      if (!isFragment(d.doc.objects[hit.frag])) return null;
      const at = { frag: hit.frag, atom: hit.atom };
      if (spec.shape) return { draft: d, made: shapeOnAtom(d, at, spec, style) };
      let toward: number | undefined;
      if (pr.dragging) {
        const raw = angleFrom(d.pos(at.frag, at.atom), p.doc);
        toward = p.alt ? raw : snapAngle(raw, RING_DRAG_STEP);
      }
      const made = pr.at.alt ? substituentRing(d, at, spec, style, toward) : spiroRing(d, at, spec, style, toward);
      return { draft: d, made };
    }
    if (hit.kind === 'object') return null;
    const d = draftFor(ctx);
    if (spec.shape) return { draft: d, made: shapeAt(d, pr.at.doc, spec, style) };
    const snap = snapRingCentre(ctx, pr.at.doc, pr.at.alt);
    const made = snap ? ringAt(d, snap.centre, spec, style, spec.size === 6 ? snap.turn : 0) : ringAt(d, pr.at.doc, spec, style);
    return { draft: d, made };
  }
}

export const RING_DRAG_STEP = 15;

export function circleRing(d: Draft, fid: Id): void {
  const f = d.frag(fid);
  if (f.style?.aromatic_circle) return;
  d.push({ op: 'set', path: objectPath(fid, 'style'), value: { ...(f.style ?? {}), aromatic_circle: true } });
}

function sideFromPointer(d: Draft, fid: Id, bid: Id, p: ToolPointer): 1 | -1 | undefined {
  const b = d.frag(fid).bonds[bid];
  const pa = d.pos(fid, b.a);
  const pb = d.pos(fid, b.b);
  const s = dot(sub(p.doc, pa), norm(perp(sub(pb, pa))));
  if (Math.abs(s) < 1e-6) return undefined;
  return s > 0 ? 1 : -1;
}
