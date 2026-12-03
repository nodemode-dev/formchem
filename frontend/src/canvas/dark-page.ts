import { el } from '../ui/dom';

export const DARK_PAGE_KEY = 'formchem.darkPage';
const ATTR = 'data-page-dark';

const listeners = new Set<(on: boolean) => void>();
let wired = false;

function stored(): boolean {
  try { return localStorage.getItem(DARK_PAGE_KEY) !== '0'; } catch { return true; }
}

function paint(on: boolean): boolean {
  const root = document.documentElement;
  if (root.hasAttribute(ATTR) === on) return false;
  if (on) root.setAttribute(ATTR, '');
  else root.removeAttribute(ATTR);
  return true;
}

function changed(on: boolean): void {
  for (const fn of [...listeners]) fn(on);
}

export function darkPageOn(): boolean {
  return document.documentElement.hasAttribute(ATTR);
}

export function setDarkPage(on: boolean): boolean {
  try { localStorage.setItem(DARK_PAGE_KEY, on ? '1' : '0'); } catch { void 0; }
  if (paint(on)) changed(on);
  return on;
}

export function toggleDarkPage(): boolean {
  return setDarkPage(!darkPageOn());
}

export function onDarkPage(fn: (on: boolean) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

const UNDARK = '0.7175 -1.7875 -0.18 0 1.125 -0.5325 -0.5375 -0.18 0 1.125 -0.5325 -1.7875 1.07 0 1.125 0 0 0 1 0';
const UNDARK_OLED = '0.574 -1.43 -0.144 0 1 -0.426 -0.43 -0.144 0 1 -0.426 -1.43 0.856 0 1 0 0 0 1 0';

function defs(): SVGSVGElement {
  const filter = (id: string, values: string): string => `<filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${values}"/></filter>`;
  return el<HTMLElement>(`<svg class="fc-canvas-defs" aria-hidden="true" focusable="false">${filter('fc-page-undark', UNDARK)}${filter('fc-page-undark-oled', UNDARK_OLED)}</svg>`) as unknown as SVGSVGElement;
}

export function initDarkPage(host: Element): void {
  if (wired) return;
  wired = true;
  host.appendChild(defs());
  if (paint(stored())) changed(darkPageOn());
  window.addEventListener('storage', (e) => {
    if (e.key !== DARK_PAGE_KEY && e.key !== null) return;
    if (paint(stored())) changed(darkPageOn());
  });
}
