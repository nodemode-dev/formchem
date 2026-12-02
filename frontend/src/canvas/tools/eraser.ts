import type { Hit, Tool, ToolContext, ToolPointer } from '../types';
import { commitDraft, draftFor, previewDraft } from './common';
import type { Draft } from './draft';
import { deleteHit } from './edit';

const hitKey = (h: Hit): string | null => {
  if (h.kind === 'atom') return `a:${h.frag}/${h.atom}`;
  if (h.kind === 'bond') return `b:${h.frag}/${h.bond}`;
  if (h.kind === 'object') return `o:${h.object}`;
  return null;
};

export function eraseDraft(ctx: ToolContext, hits: Hit[]): Draft {
  const near = hits.map((h) => (h.kind === 'atom' || h.kind === 'bond' ? h.frag : h.kind === 'object' ? h.object : '')).filter(Boolean);
  const d = draftFor(ctx, near);
  const atomsFirst = [...hits.filter((h) => h.kind === 'atom'), ...hits.filter((h) => h.kind !== 'atom')];
  for (const h of atomsFirst) deleteHit(d, h);
  return d;
}

export class EraserTool implements Tool {
  readonly id = 'eraser';
  readonly cursor = 'cell';
  private hits: Hit[] | null = null;
  private seen = new Set<string>();

  deactivate(ctx: ToolContext): void {
    if (this.hits) ctx.client.preview(null);
    this.hits = null;
  }

  down(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    this.hits = [];
    this.seen.clear();
    this.collect(ctx, p.hit);
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    if (!this.hits) {
      ctx.setHover(p.hit);
      return;
    }
    if (this.collect(ctx, p.hit)) previewDraft(ctx, eraseDraft(ctx, this.hits));
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    if (!this.hits) return;
    this.collect(ctx, p.hit);
    const hits = this.hits;
    this.hits = null;
    if (!hits.length) {
      ctx.client.preview(null);
      return;
    }
    commitDraft(ctx, 'Erase', eraseDraft(ctx, hits));
  }

  key(ctx: ToolContext, e: KeyboardEvent): boolean {
    if (this.hits && e.key === 'Escape') {
      this.deactivate(ctx);
      return true;
    }
    return false;
  }

  private collect(_ctx: ToolContext, h: Hit): boolean {
    const k = hitKey(h);
    if (!k || this.seen.has(k) || !this.hits) return false;
    this.seen.add(k);
    this.hits.push(h);
    return true;
  }
}
