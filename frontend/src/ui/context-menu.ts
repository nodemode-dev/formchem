import { commands } from '../commands/registry';
import { PopupMenu, restoreFocus, type MenuItem } from './menu';
import { closeUnlessKeyboard } from './touch';

export interface ContextMenuOptions { keyboard?: boolean; onClose?: () => void }

let menu: PopupMenu | null = null;
let returnTo: HTMLElement | null = null;
let closed: (() => void) | null = null;

function shared(): PopupMenu {
  if (menu) return menu;
  const m = new PopupMenu(commands, null, true);
  m.panel.classList.add('is-context');
  m.onClose = () => {
    const back = returnTo, done = closed;
    returnTo = null;
    closed = null;
    if (document.activeElement?.closest('.fc-menu')) restoreFocus(back);
    done?.();
  };
  document.addEventListener('keydown', (e) => {
    if (!m.isOpen || e.ctrlKey || e.metaKey || e.altKey) return;
    const handled = m.deepest().nav(e);
    if (!handled && e.key !== 'Escape' && e.key !== 'Tab') return;
    e.preventDefault();
    e.stopPropagation();
    if (!handled) m.close();
  }, true);
  window.addEventListener('blur', () => m.close());
  closeUnlessKeyboard(() => m.close(), () => m.fit());
  menu = m;
  return m;
}

export function openContextMenu(x: number, y: number, items: MenuItem[], opts: ContextMenuOptions = {}): boolean {
  const m = shared();
  m.close();
  m.setItems(items);
  if (m.empty) return false;
  const from = document.activeElement;
  returnTo = from instanceof HTMLElement && !from.closest('.fc-menu') ? from : null;
  closed = opts.onClose ?? null;
  m.openAt(x, y);
  if (opts.keyboard) m.focusFirst();
  return true;
}

export function closeContextMenu(): void { menu?.close(); }

export const contextMenuOpen = (): boolean => !!menu?.isOpen;

export function bindContextMenu(target: HTMLElement, items: (e: MouseEvent) => MenuItem[] | null): () => void {
  const onMenu = (e: MouseEvent): void => {
    const list = items(e);
    if (!list) return;
    e.preventDefault();
    e.stopPropagation();
    const kb = e.button !== 2 && e.clientX === 0 && e.clientY === 0;
    if (kb) {
      const r = (e.target instanceof Element ? e.target : target).getBoundingClientRect();
      openContextMenu(r.left + Math.min(16, r.width / 2), r.top + Math.min(16, r.height / 2), list, { keyboard: true });
    } else openContextMenu(e.clientX, e.clientY, list);
  };
  target.addEventListener('contextmenu', onMenu);
  return () => target.removeEventListener('contextmenu', onMenu);
}
