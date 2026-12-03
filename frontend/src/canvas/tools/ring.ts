import { isFragment, type Id } from '../../engine/model';
import { norm, perp, sub, dot } from '../geom';
import { snapRingCentre } from '../grid';
import type { Hit, Tool, ToolContext, ToolPointer } from '../types';
import { fuseRing, ringAt, RING_SPECS, spiroRing, substituentRing, type RingSpec } from './build';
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
    if (d) commitDraft(ctx, pr.at.hit.kind === 'bond' ? 'Fuse ring' : 'Add ring', d);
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
    const style = ctx.style();
    const spec: RingSpec = pr.at.mod && this.spec.fill === 'kekule' ? { ...this.spec, fill: 'aromatic' } : this.spec;
    const hit = pr.at.hit;
    if (hit.kind === 'bond') {
      const d = draftFor(ctx, [hit.frag]);
      const f = d.doc.objects[hit.frag];
      if (!isFragment(f) || !f.bonds[hit.bond]) return null;
      let side: 1 | -1 | undefined;
      if (pr.dragging) side = sideFromPointer(d, hit.frag, hit.bond, p);
      fuseRing(d, hit.frag, hit.bond, spec, style, side);
      return d;
    }
    if (hit.kind === 'atom') {
      const d = draftFor(ctx, [hit.frag]);
      if (!isFragment(d.doc.objects[hit.frag])) return null;
      const at = { frag: hit.frag, atom: hit.atom };
      if (pr.at.alt) substituentRing(d, at, spec, style);
      else spiroRing(d, at, spec, style);
      return d;
    }
    if (hit.kind === 'object') return null;
    const d = draftFor(ctx);
    const snap = snapRingCentre(ctx, pr.at.doc, pr.at.alt);
    if (snap) ringAt(d, snap.centre, spec, style, spec.size === 6 ? snap.turn : 0);
    else ringAt(d, pr.at.doc, spec, style);
    return d;
  }
}

function sideFromPointer(d: Draft, fid: Id, bid: Id, p: ToolPointer): 1 | -1 | undefined {
  const b = d.frag(fid).bonds[bid];
  const pa = d.pos(fid, b.a);
  const pb = d.pos(fid, b.b);
  const s = dot(sub(p.doc, pa), norm(perp(sub(pb, pa))));
  if (Math.abs(s) < 1e-6) return undefined;
  return s > 0 ? 1 : -1;
}
