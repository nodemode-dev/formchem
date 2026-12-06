import { isFragment, type Id, type Point, type Run, type TextObject } from '../../engine/model';
import { objectPath } from '../../engine/ops';
import type { Hit, Tool, ToolContext, ToolPointer } from '../types';
import type { ViewToolContext } from '../view';
import { elementPatch } from './build';
import { commitDraft, draftFor, freshTextId, textOf } from './common';
import type { AtomRef } from './draft';
import { applyLabel, labelText } from './edit';
import { hoverKey } from './hotkeys';

export function editAtomLabel(ctx: ToolContext, at: AtomRef): void {
  const f = ctx.client.doc.objects[at.frag];
  if (!isFragment(f) || !f.atoms[at.atom]) return;
  const atom = f.atoms[at.atom];
  ctx.editText([atom.x, atom.y], labelText(atom), (text) => {
    if (text === null) return;
    const d = draftFor(ctx, [at.frag]);
    const g = d.doc.objects[at.frag];
    if (!isFragment(g) || !g.atoms[at.atom]) return;
    applyLabel(d, at, text);
    commitDraft(ctx, 'Set label', d);
  });
}

export function newLabelledAtom(ctx: ToolContext, at: Point): void {
  ctx.editText(at, '', (text) => {
    if (text === null || !text.trim()) return;
    const d = draftFor(ctx);
    const fid = d.newFragment();
    const aid = d.addAtom(fid, at);
    applyLabel(d, { frag: fid, atom: aid }, text);
    commitDraft(ctx, 'Add atom', d);
  });
}

const sameRuns = (a: readonly Run[], b: readonly Run[]): boolean => JSON.stringify(a) === JSON.stringify(b);

export function editTextObject(ctx: ToolContext, oid: Id): boolean {
  const o = ctx.client.doc.objects[oid];
  if (!o || (o.kind !== 'text' && o.kind !== 'caption')) return false;
  const editor = (ctx as Partial<ViewToolContext>).view?.editor;
  if (editor) {
    editor.openRuns([o.x, o.y], o.runs, (runs) => {
      if (!runs) return;
      const d = draftFor(ctx, [oid]);
      const cur = d.doc.objects[oid];
      if (!cur || (cur.kind !== 'text' && cur.kind !== 'caption') || sameRuns(cur.runs, runs)) return;
      if (!runs.some((r) => r.t.trim())) d.removeObject(oid);
      else d.push({ op: 'set', path: objectPath(oid, 'runs'), value: runs });
      commitDraft(ctx, 'Edit text', d);
    });
    return true;
  }
  const before = textOf(o);
  ctx.editText([o.x, o.y], before, (text) => {
    if (text === null || text === before) return;
    const d = draftFor(ctx, [oid]);
    const cur = d.doc.objects[oid];
    if (!cur || (cur.kind !== 'text' && cur.kind !== 'caption')) return;
    if (!text.trim()) d.removeObject(oid);
    else {
      const first = cur.runs[0] ?? { t: '' };
      d.push({ op: 'set', path: objectPath(oid, 'runs'), value: [{ ...first, t: text }] });
    }
    commitDraft(ctx, 'Edit text', d);
  });
  return true;
}

export function newTextObject(ctx: ToolContext, at: Point): void {
  const editor = (ctx as Partial<ViewToolContext>).view?.editor;
  if (editor) {
    editor.openRuns(at, [], (runs) => {
      if (!runs || !runs.some((r) => r.t.trim())) return;
      const d = draftFor(ctx);
      d.addObject({ id: freshTextId(), kind: 'text', x: at[0], y: at[1], runs } satisfies TextObject);
      commitDraft(ctx, 'Add text', d);
    });
    return;
  }
  ctx.editText(at, '', (text) => {
    if (text === null || !text.trim()) return;
    const d = draftFor(ctx);
    const obj: TextObject = { id: freshTextId(), kind: 'text', x: at[0], y: at[1], runs: [{ t: text }] };
    d.addObject(obj);
    commitDraft(ctx, 'Add text', d);
  });
}

export class LabelTool implements Tool {
  readonly id = 'label';
  readonly cursor = 'text';

  move(ctx: ToolContext, p: ToolPointer): void {
    ctx.setHover(p.hit);
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    const h = p.hit;
    if (h.kind === 'atom') editAtomLabel(ctx, { frag: h.frag, atom: h.atom });
    else if (h.kind === 'object') editTextObject(ctx, h.object);
    else if (h.kind === 'none') newLabelledAtom(ctx, p.doc);
  }

  key(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean {
    return hoverKey(ctx, e, hover);
  }
}

export class TextTool implements Tool {
  readonly id = 'text';
  readonly cursor = 'text';

  move(ctx: ToolContext, p: ToolPointer): void {
    ctx.setHover(p.hit);
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    const h = p.hit;
    if (h.kind === 'atom') editAtomLabel(ctx, { frag: h.frag, atom: h.atom });
    else if (h.kind === 'object' && editTextObject(ctx, h.object)) return;
    else if (h.kind === 'none') newTextObject(ctx, p.doc);
  }

  key(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean {
    return hoverKey(ctx, e, hover);
  }
}

export class ElementTool implements Tool {
  readonly id: string;
  readonly cursor = 'crosshair';
  readonly element: string;

  constructor(element: string) {
    this.element = element;
    this.id = `element:${element}`;
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    ctx.setHover(p.hit);
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    const h = p.hit;
    if (h.kind === 'atom') {
      const d = draftFor(ctx, [h.frag]);
      if (!isFragment(d.doc.objects[h.frag])) return;
      d.setAtom(h.frag, h.atom, elementPatch(this.element));
      commitDraft(ctx, 'Set element', d);
    } else if (h.kind === 'none') {
      const d = draftFor(ctx);
      const fid = d.newFragment();
      d.addAtom(fid, p.doc, this.element);
      commitDraft(ctx, 'Add atom', d);
    }
  }

  key(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean {
    return hoverKey(ctx, e, hover);
  }
}
