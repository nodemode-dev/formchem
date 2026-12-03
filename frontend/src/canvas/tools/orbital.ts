import { isFragment, type Id, type OrbitalObject, type Point } from '../../engine/model';
import { angleFrom, snapAngle } from '../geom';
import type { Tool, ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor, moved, previewDraft } from './common';
import type { Draft } from './draft';
import { objectId } from './objects';

export type OrbitalType = OrbitalObject['type'];

export const ORBITAL_SIZE: Record<OrbitalType, number> = { s: 0.6, p: 1, d: 1, dz2: 1, sp: 1, sigma: 1.2, pi: 1.2 };
export const ORBITAL_ROT: Partial<Record<OrbitalType, number>> = { p: 90, pi: 90 };

interface Start { p: ToolPointer; centre: Point; atom?: { object: Id; atom: Id } }

export function orbitalObject(id: Id, type: OrbitalType, centre: Point, bond: number, rot?: number, atom?: { object: Id; atom: Id }): OrbitalObject {
  const o: OrbitalObject = { id, kind: 'orbital', type, x: centre[0], y: centre[1], size: ORBITAL_SIZE[type] * bond };
  const r = rot ?? ORBITAL_ROT[type];
  if (r) o.rot = r;
  if (atom) o.atom = atom;
  return o;
}

export class OrbitalTool implements Tool {
  readonly cursor = 'crosshair';
  private start: Start | null = null;
  private oid: Id = '';

  constructor(readonly id: string, readonly type: OrbitalType) {}

  deactivate(ctx: ToolContext): void {
    if (this.start) ctx.client.preview(null);
    this.start = null;
  }

  down(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    this.oid = objectId();
    const h = p.hit;
    if (h.kind === 'atom') {
      const f = ctx.client.doc.objects[h.frag];
      const a = isFragment(f) ? f.atoms[h.atom] : undefined;
      if (a) {
        this.start = { p, centre: [a.x, a.y], atom: { object: h.frag, atom: a.id } };
        return;
      }
    }
    this.start = { p, centre: p.doc };
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    if (!s) {
      ctx.setHover(p.hit);
      return;
    }
    if (moved(s.p, p)) previewDraft(ctx, this.draft(ctx, s, p, true));
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    this.start = null;
    if (!s) return;
    commitDraft(ctx, 'Add orbital', this.draft(ctx, s, p, moved(s.p, p)));
  }

  key(ctx: ToolContext, e: KeyboardEvent): boolean {
    if (e.key === 'Escape' && this.start) {
      this.deactivate(ctx);
      return true;
    }
    return false;
  }

  private draft(ctx: ToolContext, s: Start, p: ToolPointer, dragged: boolean): Draft {
    let rot: number | undefined;
    if (dragged) {
      const a = angleFrom(s.centre, p.doc);
      rot = p.alt ? Math.round(a * 10) / 10 : snapAngle(a, 15);
    }
    const d = draftFor(ctx, s.atom ? [s.atom.object] : []);
    d.addObject(orbitalObject(this.oid, this.type, s.centre, ctx.style().bond_length, rot, s.atom));
    return d;
  }
}
