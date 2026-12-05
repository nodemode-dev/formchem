import { databaseApi } from '../../engine/database-api';
import { el, setAttr, setClass } from '../dom';
import { isLightTheme, SETTINGS_EVENT } from '../themes';

export const thumbTheme = (): 'dark' | 'light' =>
  (document.body ? document.body.classList.contains('theme-light') : isLightTheme()) ? 'light' : 'dark';

export function thumbSrc(db: string, uid: string, size: number, modified: number): string {
  const url = databaseApi.thumbUrl(db, uid, size, Math.round(modified * 1000) / 1000);
  return `${url}${url.includes('?') ? '&' : '?'}theme=${thumbTheme()}`;
}

export function thumbBox(cls: string): HTMLElement {
  const box = el(`<span class="fc-db-thumb ${cls} is-empty"><img alt="" decoding="async" draggable="false"></span>`);
  const img = box.firstElementChild as HTMLImageElement;
  img.addEventListener('load', () => { if (box.dataset.src === img.getAttribute('src')) setClass(box, 'is-empty', false); });
  img.addEventListener('error', () => { if (box.dataset.src === img.getAttribute('src')) setClass(box, 'is-broken', true); });
  return box;
}

export function setThumb(box: HTMLElement, src: string | null): void {
  if ((box.dataset.src ?? null) === src) return;
  const img = box.firstElementChild as HTMLImageElement;
  setClass(box, 'is-broken', false);
  if (!src) {
    delete box.dataset.src;
    setClass(box, 'is-empty', true);
    img.removeAttribute('src');
    return;
  }
  box.dataset.src = src;
  setAttr(img, 'src', src);
  setClass(box, 'is-empty', !(img.complete && img.naturalWidth > 0));
}

export function onThumbTheme(fn: () => void): () => void {
  let last = thumbTheme();
  const check = (): void => {
    const now = thumbTheme();
    if (now === last) return;
    last = now;
    fn();
  };
  window.addEventListener(SETTINGS_EVENT, check);
  const mo = new MutationObserver(check);
  mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  return () => { window.removeEventListener(SETTINGS_EVENT, check); mo.disconnect(); };
}
