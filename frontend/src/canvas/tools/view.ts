import type { Point } from '../../engine/model';
import type { Tool, ToolContext, ToolPointer, Viewport } from '../types';

export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 32;
export const ZOOM_STEP = 1.25;

export const clampZoom = (z: number): number => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));

export function zoomAbout(_v: Viewport, docPoint: Point, screen: Point, zoom: number): Viewport {
  const z = clampZoom(zoom);
  return { x: screen[0] - docPoint[0] * z, y: screen[1] - docPoint[1] * z, zoom: z };
}

export class HandTool implements Tool {
  readonly id = 'hand';
  readonly cursor = 'grab';
  private start: { screen: Point; v: Viewport } | null = null;

  down(ctx: ToolContext, p: ToolPointer): void {
    this.start = { screen: p.screen, v: ctx.viewport() };
    ctx.setCursor('grabbing');
  }

  move(ctx: ToolContext, p: ToolPointer): void {
    const s = this.start;
    if (!s) return;
    if (p.button < 0) return;
    ctx.setViewport({ x: s.v.x + p.screen[0] - s.screen[0], y: s.v.y + p.screen[1] - s.screen[1], zoom: s.v.zoom });
  }

  up(ctx: ToolContext): void {
    this.start = null;
    ctx.setCursor(this.cursor);
  }

  deactivate(): void {
    this.start = null;
  }
}

export class ZoomTool implements Tool {
  readonly id = 'zoom';
  readonly cursor = 'zoom-in';

  up(ctx: ToolContext, p: ToolPointer): void {
    const v = ctx.viewport();
    const out = p.alt || p.button === 2;
    ctx.setViewport(zoomAbout(v, p.doc, p.screen, out ? v.zoom / ZOOM_STEP : v.zoom * ZOOM_STEP));
  }

  key(ctx: ToolContext, e: KeyboardEvent): boolean {
    if (e.key === 'Alt') {
      ctx.setCursor(e.type === 'keyup' ? this.cursor : 'zoom-out');
      return true;
    }
    return false;
  }
}
