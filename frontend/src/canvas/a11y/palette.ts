import { ELEMENT_PALETTES, elementPalette, setElementPalette, type ElementPalette } from '../render/atom';
import { measure } from '../render/measure';
import type { RenderDisplay } from '../types';
import type { CanvasView } from '../view';

export const PALETTE_KEY = 'formchem.elementPalette';
export const PALETTE_EVENT = 'formchem:element-palette';

export const isPalette = (v: unknown): v is ElementPalette => typeof v === 'string' && Object.prototype.hasOwnProperty.call(ELEMENT_PALETTES, v);

export function storedPalette(): ElementPalette {
  try {
    const v = localStorage.getItem(PALETTE_KEY);
    return isPalette(v) ? v : 'standard';
  } catch { return 'standard'; }
}

export { elementPalette };

export function applyPalette(next: ElementPalette, persist = true): boolean {
  if (persist) {
    try {
      if (next === 'standard') localStorage.removeItem(PALETTE_KEY);
      else localStorage.setItem(PALETTE_KEY, next);
    } catch { void 0; }
  }
  if (!setElementPalette(next)) return false;
  measure.reset();
  document.dispatchEvent(new CustomEvent(PALETTE_EVENT, { detail: { palette: next } }));
  return true;
}

export function initPalette(): ElementPalette {
  const p = storedPalette();
  setElementPalette(p);
  return p;
}

export function watchPalette(view: CanvasView, display: () => RenderDisplay): () => void {
  const redraw = (): void => {
    for (const s of document.querySelectorAll<HTMLSelectElement>('select[data-a11y-palette]')) if (s.value !== elementPalette()) s.value = elementPalette();
    const d = display();
    view.setDisplay({ ...d, colorByElement: !d.colorByElement });
    view.setDisplay(d);
  };
  const onChange = (e: Event): void => {
    const target = e.target as HTMLSelectElement | null;
    if (!target?.matches?.('select[data-a11y-palette]') || !isPalette(target.value)) return;
    applyPalette(target.value);
  };
  const onStorage = (e: StorageEvent): void => {
    if (e.key === PALETTE_KEY) applyPalette(storedPalette(), false);
  };
  document.addEventListener('change', onChange);
  document.addEventListener(PALETTE_EVENT, redraw);
  window.addEventListener('storage', onStorage);
  return () => {
    document.removeEventListener('change', onChange);
    document.removeEventListener(PALETTE_EVENT, redraw);
    window.removeEventListener('storage', onStorage);
  };
}
