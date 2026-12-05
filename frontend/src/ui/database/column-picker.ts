import { t } from '../../i18n';
import { el, escapeHtml, overlayRoot, patchList, q, setChecked, setText } from '../dom';

export interface PickItem { key: string; label: string; shown: boolean; group: string }

export interface ColumnPicker { open(anchor: HTMLElement, items: PickItem[]): void; update(items: PickItem[]): void; close(): void; isOpen(): boolean }

export function columnPicker(toggle: (key: string, on: boolean) => void): ColumnPicker {
  const pop = el(`<div class="fc-pop fc-db-picker" role="dialog" aria-label="${escapeHtml(t('Columns'))}" hidden><div class="fc-db-picker-title">${escapeHtml(t('Columns'))}</div><div class="fc-db-picker-list"></div></div>`);
  const list = q(pop, '.fc-db-picker-list');
  let back: HTMLElement | null = null;
  const outside = (e: PointerEvent): void => { if (!pop.contains(e.target as Node) && e.target !== back && !back?.contains(e.target as Node)) close(); };
  const keys = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); back?.focus(); } };
  list.addEventListener('change', (e) => {
    const box = e.target as HTMLInputElement;
    const key = box.closest<HTMLElement>('[data-key]')?.dataset.key;
    if (key) toggle(key, box.checked);
  });
  function fill(n: HTMLElement, i: PickItem): void {
    setChecked(q<HTMLInputElement>(n, 'input'), i.shown);
    setText(q(n, '.fc-db-picker-label'), i.label);
    setText(q(n, '.fc-db-picker-group'), i.group);
  }
  function update(items: PickItem[]): void {
    patchList(list, items, {
      key: (i) => i.key,
      create: (i) => {
        const n = el('<label class="fc-db-picker-row"><input type="checkbox"><span class="fc-db-picker-label"></span><span class="fc-db-picker-group"></span></label>');
        fill(n, i);
        return n;
      },
      update: fill,
    });
  }
  function close(): void {
    if (pop.hidden) return;
    pop.hidden = true;
    document.removeEventListener('pointerdown', outside, true);
    pop.removeEventListener('keydown', keys);
  }
  return {
    open(anchor, items) {
      back = anchor;
      if (!pop.isConnected) overlayRoot().appendChild(pop);
      update(items);
      const r = anchor.getBoundingClientRect();
      pop.style.top = `${Math.round(r.bottom + 6)}px`;
      pop.style.right = `${Math.round(window.innerWidth - r.right)}px`;
      pop.hidden = false;
      document.addEventListener('pointerdown', outside, true);
      pop.addEventListener('keydown', keys);
      pop.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
    },
    update,
    close,
    isOpen: () => !pop.hidden,
  };
}
