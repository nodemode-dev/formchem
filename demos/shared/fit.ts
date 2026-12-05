import { CanvasView, PT_PX } from '../../frontend/src/canvas/view';

export function fitContent(view: CanvasView, maxPercent: number): void {
  view.zoomToContent();
  if (view.zoomPercent() > maxPercent) view.zoomAt((maxPercent / 100) * PT_PX);
}
