import { isFragment, type Point } from '../../engine/model';
import { angleFrom, DEG, dist, flipAbout, normAngle, rotateAbout, snapAngle, snapBondAngle, zigzag } from '../geom';
import { latticeGrid, onGrid, settlePoint, snapActive, snapStart } from '../grid';
import type { Hit, Tool, ToolContext, ToolPointer } from '../types';
import { chainAlong, freeBond, growBond, isCrowded, isFull } from './build';
import { t } from '../../i18n';
import { flashHint } from '../../ui/status';
import { atomRef, commitDraft, draftFor, moved, noteOps, previewDraft } from './common';
import type { AtomRef, Draft } from './draft';
import { hoverKey } from './hotkeys';

export const MAX_CHAIN = 99;
const LATTICE_AXIS = 60;

interface Press { at: ToolPointer; from: AtomRef | null; dragging: boolean; typed: string }

export function chainPoints(start: Point, pointer: Point, chainAngle: number, edge: number, opts: { free?: boolean; count?: number; axisStep?: number } = {}): { points: Point[]; count: number } {
  const raw = angleFrom(start, pointer);
  const axis = opts.axisStep ? snapAngle(raw, opts.axisStep) : snapBondAngle(raw, { free: opts.free });
  const half = (180 - chainAngle) / 2;
  const step = edge * Math.cos(half * DEG);
  const along = dist(start, pointer) * Math.cos((raw - axis) * DEG);
  const count = Math.max(1, Math.min(MAX_CHAIN, opts.count ?? Math.round(along / step)));
  let signed = normAngle(raw - axis);
  if (signed > 180) signed -= 360;
  const phase: 1 | -1 = signed < 0 ? -1 : 1;
  return { points: zigzag(start, axis, count, edge, phase, half), count };
}

export class ChainTool implements Tool {
  readonly id = 'chain';
  readonly cursor = 'crosshair';
  private press: Press | null = null;

  deactivate(ctx: ToolContext): void {
    this.cancel(ctx);
  }

  down(_ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    this.press = { at: p, from: atomRef(p.hit), dragging: false, typed: '' };
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const pr = this.press;
    if (!pr) {
      ctx.setHover(p.hit);
      return;
    }
    if (!pr.dragging && !moved(pr.at, p)) return;
    pr.dragging = true;
    const { d, count, end } = this.build(ctx, pr, p);
    previewDraft(ctx, d, noteOps(d.doc, d.page, [end[0] + 6, end[1] - 14], String(count)));
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const pr = this.press;
    this.press = null;
    if (!pr) return;
    const style = ctx.style();
    if (pr.dragging) {
      const { d, count } = this.build(ctx, pr, p);
      commitDraft(ctx, count === 1 ? 'Add bond' : 'Add chain', d);
      return;
    }
    if (pr.from) {
      const d = draftFor(ctx, [pr.from.frag]);
      if (!isFragment(d.doc.objects[pr.from.frag])) return;
      if (isFull(d, pr.from)) {
        flashHint(t('That atom has no room for another bond.'));
        return;
      }
      const crowded = isCrowded(d, pr.from);
      growBond(d, pr.from, style, { order: 1 });
      if (commitDraft(ctx, 'Add bond', d) && crowded) flashHint(t('Crowded atom: the new bond went into a gap under 60 degrees.'));
      return;
    }
    if (pr.at.hit.kind !== 'none') return;
    const d = draftFor(ctx);
    freeBond(d, snapStart(ctx, pr.at.doc, 30, pr.at.alt), 30, style, { order: 1 });
    commitDraft(ctx, 'Add bond', d);
  }

  key(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean {
    const pr = this.press;
    if (pr && e.key === 'Escape') {
      this.cancel(ctx);
      return true;
    }
    if (pr && /^\d$/.test(e.key)) {
      pr.typed = (pr.typed + e.key).slice(-2);
      e.preventDefault?.();
      return true;
    }
    if (pr) return false;
    return hoverKey(ctx, e, hover);
  }

  private cancel(ctx: ToolContext): void {
    if (this.press?.dragging) ctx.client.preview(null);
    this.press = null;
  }

  private build(ctx: ToolContext, pr: Press, p: ToolPointer): { d: Draft; count: number; end: Point } {
    const style = ctx.style();
    const d = draftFor(ctx, pr.from ? [pr.from.frag] : []);
    let from = pr.from && isFragment(d.doc.objects[pr.from.frag]) ? pr.from : null;
    let start: Point = from ? d.pos(from.frag, from.atom) : pr.at.doc;
    const typed = pr.typed ? parseInt(pr.typed, 10) : 0;
    const lattice = latticeGrid(ctx, p.alt);
    const opts = { free: p.alt, count: typed > 0 ? typed : undefined, axisStep: lattice ? LATTICE_AXIS : undefined };
    let pointer = p.doc;
    let { points, count } = chainPoints(start, pointer, style.chain_angle, style.bond_length, opts);
    if (!from && points.length && snapActive(ctx, p.alt)) {
      start = snapStart(ctx, start, angleFrom(start, points[0]), p.alt);
      ({ points, count } = chainPoints(start, pointer, style.chain_angle, style.bond_length, opts));
    }
    if (lattice && points.length && !onGrid(lattice, points[0])) {
      const axis = snapAngle(angleFrom(start, pointer), LATTICE_AXIS);
      pointer = rotateAbout(flipAbout(rotateAbout(pointer, start, -axis), start, 'v'), start, axis);
      ({ points, count } = chainPoints(start, pointer, style.chain_angle, style.bond_length, opts));
    }
    points = points.map((q) => settlePoint(ctx, q, p.alt));
    if (!from) {
      const fid = d.newFragment();
      from = { frag: fid, atom: d.addAtom(fid, start) };
    }
    chainAlong(d, from, points, style);
    return { d, count, end: points[points.length - 1] ?? start };
  }
}
