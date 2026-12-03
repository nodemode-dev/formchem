import type { CaptionObject, FormChemDocument, Fragment, Id, Point } from '../../engine/model';
import type { Tool, ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor } from './common';
import { editTextObject } from './label';
import { fragmentAt, fragmentBox, fragmentOfHit, objectId } from './objects';

export const CAPTION_GAP = 0.5;
const CHAR_EM = 0.55;

export function nextCompoundNumber(doc: FormChemDocument): string {
  let n = 0;
  for (const o of Object.values(doc.objects)) {
    if (o.kind !== 'caption' || !o.number) continue;
    const v = parseInt(o.number.value, 10);
    if (Number.isFinite(v)) n = Math.max(n, v);
  }
  return String(n + 1);
}

export function captionFor(id: Id, frag: Fragment | null, at: Point, text: string, size: number, bond: number, numbered = false): CaptionObject {
  const w = Math.max(size * 0.6, text.length * size * CHAR_EM);
  const box = frag ? fragmentBox(frag) : null;
  const o: CaptionObject = { id, kind: 'caption', x: at[0], y: at[1], align: 'c', runs: [numbered ? { t: text, b: true } : { t: text }] };
  if (frag && box) {
    const gap = CAPTION_GAP * bond;
    const cx = box.x + box.w / 2;
    o.x = cx - w / 2;
    o.y = box.y + box.h + gap;
    o.target = frag.id;
    o.offset = [0, gap];
  }
  if (numbered) o.number = { auto: true, value: text };
  return o;
}

export class CaptionTool implements Tool {
  readonly cursor = 'text';

  constructor(readonly id: string) {}

  move(ctx: ToolContext, p: ToolPointer): void {
    ctx.setHover(p.hit);
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    const doc = ctx.client.doc;
    const h = p.hit;
    if (h.kind === 'object' && (doc.objects[h.object]?.kind === 'caption' || doc.objects[h.object]?.kind === 'text')) {
      editTextObject(ctx, h.object);
      return;
    }
    const style = ctx.style();
    const frag = fragmentOfHit(doc, h) ?? fragmentAt(doc, ctx.page(), p.doc, style.bond_length * CAPTION_GAP);
    const size = style.caption_font.size;
    if (p.mod && frag) {
      const d = draftFor(ctx, [frag.id]);
      d.addObject(captionFor(objectId(), frag, p.doc, nextCompoundNumber(doc), size, style.bond_length, true));
      commitDraft(ctx, 'Add compound number', d);
      return;
    }
    const preview = captionFor('', frag, p.doc, '', size, style.bond_length);
    const at: Point = frag ? [preview.x + size * 0.3, preview.y + size * 0.6] : p.doc;
    ctx.editText(at, '', (text) => {
      if (text === null || !text.trim()) return;
      const d = draftFor(ctx, frag ? [frag.id] : []);
      const live = frag && d.doc.objects[frag.id]?.kind === 'fragment' ? (d.doc.objects[frag.id] as Fragment) : null;
      d.addObject(captionFor(objectId(), live, p.doc, text, size, ctx.style().bond_length));
      commitDraft(ctx, 'Add caption', d);
    });
  }
}
