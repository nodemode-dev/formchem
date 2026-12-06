import { bondBetween, isFragment, type Bond, type BondOrder, type DoublePosition, type Id, type Point } from '../../engine/model';
import { angleFrom, dist, polar, snapBondAngle } from '../geom';
import { mode } from './modes';
import { latticeAngle, settlePoint, snapActive, snapStart } from '../grid';
import type { Hit, Tool, ToolContext, ToolPointer } from '../types';
import {
  BOND_KINDS,
  bondKindPatch,
  bondTo,
  freeBond,
  growBond,
  isCrowded,
  isFull,
  kindOf,
  neighbourAngles,
  nextDirection,
  type BondKindId,
} from './build';
import { atomRef, commitDraft, draftFor, ignoreSet, moved, previewDraft } from './common';
import type { AtomRef, Draft } from './draft';
import { hoverKey } from './hotkeys';
import { t } from '../../i18n';
import { flashHint } from '../../ui/status';

const DOUBLE_CYCLE: DoublePosition[] = ['auto', 'right', 'left', 'centre'];
const ORDER_CYCLE: Record<string, BondOrder> = { '1': 2, '2': 3, '3': 1 };

export function clickBond(d: Draft, frag: Id, bid: Id, kind: BondKindId): string | null {
  const b = d.frag(frag).bonds[bid];
  if (!b) return null;
  const current = kindOf(b);
  if (kind === 'single') {
    const next = current === 'single' || current === 'double' || current === 'triple' ? ORDER_CYCLE[String(b.order ?? 1)] : 1;
    d.setBond(frag, bid, { ...bondKindPatch('single'), order: next });
    return 'Set bond order';
  }
  if (kind === 'double' && current === 'double') {
    const i = DOUBLE_CYCLE.indexOf(b.double ?? 'auto');
    const next = DOUBLE_CYCLE[(i + 1) % DOUBLE_CYCLE.length];
    d.setBond(frag, bid, { double: next === 'auto' ? undefined : next });
    return 'Place double bond';
  }
  if ((kind === 'wedge' || kind === 'hash' || kind === 'hollow') && current === kind) {
    d.reverseBond(frag, bid);
    return 'Reverse wedge';
  }
  if (current === kind) return null;
  d.setBond(frag, bid, bondKindPatch(kind));
  return 'Set bond type';
}

export const DOUBLE_CLICK_MS = 400;
export const MIN_FREE_LENGTH = 2;

export function cycleOrder(o: BondOrder): BondOrder {
  return o === 1 ? 2 : o === 2 ? 3 : 1;
}

export function raiseOrder(d: Draft, frag: Id, b: Bond): void {
  const o = b.order ?? 1;
  const next: BondOrder = o === 1 ? 2 : o === 2 ? 3 : o;
  if (next !== o) d.setBond(frag, b.id, { ...bondKindPatch('single'), order: next });
}

interface Press { at: ToolPointer; from: AtomRef | null; bond: { frag: Id; bond: Id } | null; dragging: boolean }

export class BondTool implements Tool {
  readonly id: string;
  readonly cursor = 'crosshair';
  readonly kind: BondKindId;
  private press: Press | null = null;
  private lastBondClick: { bond: Id; at: number; order: BondOrder; key: string } | null = null;

  constructor(id: string, kind: BondKindId) {
    this.id = id;
    this.kind = kind;
  }

  get props(): Partial<Bond> {
    return { ...BOND_KINDS[this.kind] };
  }

  deactivate(ctx: ToolContext): void {
    this.cancel(ctx);
  }

  down(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    const from = atomRef(p.hit);
    this.press = { at: p, from, bond: p.hit.kind === 'bond' ? { frag: p.hit.frag, bond: p.hit.bond } : null, dragging: false };
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const pr = this.press;
    if (!pr) {
      ctx.setHover(p.hit);
      return;
    }
    if (pr.bond && !pr.from) return;
    if (!pr.dragging && !moved(pr.at, p)) return;
    pr.dragging = true;
    const d = this.dragDraft(ctx, pr, p);
    previewDraft(ctx, d);
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const pr = this.press;
    this.press = null;
    if (!pr) return;
    if (pr.dragging) {
      const d = this.dragDraft(ctx, pr, p);
      commitDraft(ctx, 'Add bond', d);
      return;
    }
    this.click(ctx, pr);
  }

  key(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean {
    if (this.press && e.key === 'Escape') {
      this.cancel(ctx);
      return true;
    }
    if (this.press) return false;
    return hoverKey(ctx, e, hover);
  }

  private cancel(ctx: ToolContext): void {
    if (this.press?.dragging) ctx.client.preview(null);
    this.press = null;
  }

  private click(ctx: ToolContext, pr: Press): void {
    const style = ctx.style();
    const hit = pr.at.hit;
    if (hit.kind === 'bond') {
      const d = draftFor(ctx, [hit.frag]);
      const b = d.frag(hit.frag).bonds[hit.bond];
      if (!b) return;
      const now = Date.now();
      const last = this.lastBondClick;
      if (last && last.bond === hit.bond && now - last.at <= DOUBLE_CLICK_MS) {
        this.lastBondClick = null;
        d.setBond(hit.frag, hit.bond, { ...bondKindPatch('single'), order: cycleOrder(last.order) });
        commitDraft(ctx, 'Set bond order', d, { coalesce: last.key });
        return;
      }
      const key = `bond-click:${hit.bond}:${now}`;
      this.lastBondClick = { bond: hit.bond, at: now, order: b.order ?? 1, key };
      const label = clickBond(d, hit.frag, hit.bond, this.kind);
      if (label) commitDraft(ctx, label, d, { coalesce: key });
      return;
    }
    this.lastBondClick = null;
    if (pr.from) {
      const d = draftFor(ctx, [pr.from.frag]);
      if (!isFragment(d.doc.objects[pr.from.frag])) return;
      if (isFull(d, pr.from, this.props.order)) {
        flashHint(t('That atom has no room for another bond.'));
        return;
      }
      const crowded = isCrowded(d, pr.from);
      growBond(d, pr.from, style, this.props);
      if (commitDraft(ctx, 'Add bond', d) && crowded) flashHint(t('Crowded atom: the new bond went into a gap under 60 degrees.'));
      return;
    }
    if (hit.kind === 'object') return;
    const d = draftFor(ctx);
    freeBond(d, snapStart(ctx, pr.at.doc, 30, pr.at.alt), 30, style, this.props);
    commitDraft(ctx, 'Add bond', d);
  }

  private dragDraft(ctx: ToolContext, pr: Press, p: ToolPointer): Draft {
    const style = ctx.style();
    const d = draftFor(ctx, pr.from ? [pr.from.frag] : []);
    let from = pr.from;
    let start: Point = pr.at.doc;
    let refs: number[] = [];
    let ideal: number | null = null;
    if (from) {
      start = d.pos(from.frag, from.atom);
      refs = neighbourAngles(d, from);
      if (refs.length) ideal = nextDirection(d, from, style, this.props.order);
    } else if (snapActive(ctx, p.alt)) {
      const raw = angleFrom(start, p.doc);
      start = snapStart(ctx, start, latticeAngle(ctx, start, raw, p.alt) ?? snapBondAngle(raw), p.alt);
    }
    const raw = angleFrom(start, p.doc);
    const angle = latticeAngle(ctx, start, raw, p.alt) ?? snapBondAngle(raw, { free: p.alt, refs, ideal });
    const length = mode('fixedLength') ? style.bond_length : Math.max(MIN_FREE_LENGTH, dist(start, p.doc));
    const end = settlePoint(ctx, polar(start, angle, length), p.alt);
    const skip = from ? [from] : [];
    const over = ctx.hitTest(p.doc, { ignoreAtoms: ignoreSet(skip) });
    let target: AtomRef | null = over.kind === 'atom' && (!from || over.atom !== from.atom) ? { frag: over.frag, atom: over.atom } : null;
    if (target && !isFragment(d.doc.objects[target.frag])) target = null;
    if (!from) {
      const fid = target ? target.frag : d.newFragment();
      from = { frag: fid, atom: d.addAtom(fid, start) };
    }
    if (target) {
      const existing = from.frag === target.frag ? bondBetween(d.frag(from.frag), from.atom, target.atom) : undefined;
      if (existing) {
        raiseOrder(d, from.frag, existing);
        return d;
      }
    }
    bondTo(d, from, end, style, this.props, { target });
    return d;
  }
}
