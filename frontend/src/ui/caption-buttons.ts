import { t } from '../i18n';
import { q, setAttr, setHidden, setTitle } from './dom';
import { icon } from './icons';

type Win = ReturnType<typeof import('@tauri-apps/api/window').getCurrentWindow>;
type Edge = 'North' | 'South' | 'East' | 'West' | 'NorthEast' | 'NorthWest' | 'SouthEast' | 'SouthWest';
const EDGES: Edge[] = ['North', 'South', 'East', 'West', 'NorthEast', 'NorthWest', 'SouthEast', 'SouthWest'];

export const wantsOwnTitlebar = (): boolean => document.documentElement.classList.contains('has-own-titlebar');

export function mountCaptionButtons(header: HTMLElement): void {
  if (!wantsOwnTitlebar()) return;
  let win: Promise<Win> | null = null;
  let maximized = false;
  const use = async <T>(run: (w: Win) => Promise<T>): Promise<T | undefined> => {
    win ??= import('@tauri-apps/api/window').then((m) => m.getCurrentWindow());
    try { return await run(await win); } catch { return undefined; }
  };
  const box = document.createElement('div');
  box.className = 'fc-caption';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', t('Window'));
  box.innerHTML =
    `<button class="fc-caption-btn" type="button" data-cap="min" title="${t('Minimise')}" aria-label="${t('Minimise')}">${icon('capMin', 16)}</button>`
    + `<button class="fc-caption-btn" type="button" data-cap="max" title="${t('Maximise')}" aria-label="${t('Maximise')}"><span class="fc-cap-ic" data-ic="max">${icon('capMax', 16)}</span><span class="fc-cap-ic" data-ic="restore" hidden>${icon('capRestore', 16)}</span></button>`
    + `<button class="fc-caption-btn is-close" type="button" data-cap="close" title="${t('Close')}" aria-label="${t('Close')}">${icon('capClose', 16)}</button>`;
  header.append(box);
  const max = q<HTMLButtonElement>(box, '[data-cap="max"]');
  const look = async (): Promise<void> => {
    const now = (await use((w) => w.isMaximized())) ?? false;
    if (now === maximized && box.dataset.shown) return;
    maximized = now;
    box.dataset.shown = '1';
    document.documentElement.classList.toggle('is-maximized', now);
    setHidden(q<HTMLElement>(max, '[data-ic="max"]'), now);
    setHidden(q<HTMLElement>(max, '[data-ic="restore"]'), !now);
    const label = now ? t('Restore') : t('Maximise');
    setTitle(max, label);
    setAttr(max, 'aria-label', label);
  };
  box.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-cap]') : null;
    const cap = b?.dataset.cap;
    if (cap === 'min') void use((w) => w.minimize());
    else if (cap === 'max') void use((w) => w.toggleMaximize()).then(look);
    else if (cap === 'close') void use((w) => w.close());
  });
  const edges = document.createElement('div');
  edges.className = 'fc-edges';
  edges.setAttribute('aria-hidden', 'true');
  edges.innerHTML = EDGES.map((e) => `<div class="fc-edge" data-edge="${e}"></div>`).join('');
  document.body.append(edges);
  edges.addEventListener('pointerdown', (e) => {
    const edge = e.target instanceof HTMLElement ? (e.target.dataset.edge as Edge | undefined) : undefined;
    if (edge && e.button === 0 && !maximized) { e.preventDefault(); void use((w) => w.startResizeDragging(edge)); }
  });
  window.addEventListener('resize', () => { void look(); });
  void look();
}
