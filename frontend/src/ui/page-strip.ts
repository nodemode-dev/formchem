import '../styles/pages.css';
import type { CanvasView } from '../canvas/view';
import { commands } from '../commands/registry';
import type { DocEvent } from '../engine/client-api';
import type { Id, Page } from '../engine/model';
import { t } from '../i18n';
import { openContextMenu } from './context-menu';
import { el, q, setAttr, setClass, setDisabled, setHidden, setText } from './dom';
import { icon } from './icons';

export const PAGE_STRIP_PX = 30;

export interface PageStripDeps {
  view: CanvasView;
  movePage(id: Id, to: number): void;
}

export interface PageStrip { dispose(): void }

const TAB_MENU = ['new-page', 'duplicate-page', 'delete-page', '-', 'move-page-left', 'move-page-right', '-', 'page-setup', 'fit-page-to-drawing'];

const pageLabel = (p: Page, n: number): string => p.name?.trim() || t(`Page ${n}`);

export function mountPageStrip(stage: HTMLElement, deps: PageStripDeps): PageStrip {
  const { view } = deps;
  const root = el(`<div class="fc-pagestrip" role="toolbar" aria-label="${t('Pages')}" hidden>
<button class="fc-pagestrip-btn" type="button" data-step="-1" title="${t('Previous Page')}" aria-label="${t('Previous Page')}">${icon('chevronLeft', 14)}</button>
<div class="fc-pagestrip-tabs" role="tablist" aria-label="${t('Pages')}"></div>
<button class="fc-pagestrip-btn" type="button" data-step="1" title="${t('Next Page')}" aria-label="${t('Next Page')}">${icon('chevronRight', 14)}</button>
<button class="fc-pagestrip-btn" type="button" data-cmd="new-page" title="${t('New Page')}" aria-label="${t('New Page')}">${icon('plus', 14)}</button>
<span class="fc-pagestrip-size" aria-live="polite"></span>
<button class="fc-pagestrip-btn" type="button" data-cmd="page-setup" title="${t('Page Setup...')}" aria-label="${t('Page Setup...')}">${icon('headerFooter', 14)}</button>
</div>`);
  const tabs = q(root, '.fc-pagestrip-tabs');
  const size = q(root, '.fc-pagestrip-size');
  const prev = q<HTMLButtonElement>(root, '[data-step="-1"]');
  const next = q<HTMLButtonElement>(root, '[data-step="1"]');
  const nodes = new Map<Id, HTMLButtonElement>();
  stage.appendChild(root);
  view.setInsets({ bottom: PAGE_STRIP_PX });
  let shown: Id[] = [];
  let dragging: Id | null = null;
  let offClient: (() => void) | null = null;

  const tab = (id: Id): HTMLButtonElement => {
    let b = nodes.get(id);
    if (b) return b;
    b = el<HTMLButtonElement>('<button class="fc-pagetab" type="button" role="tab" draggable="true"></button>');
    b.dataset.id = id;
    nodes.set(id, b);
    return b;
  };

  const sizeText = (p: Page): string => {
    if (p.size === 'auto') return t('Auto-grow');
    const w = Math.round(p.size.w), h = Math.round(p.size.h);
    const orient = w > h ? t('landscape') : t('portrait');
    return t(`${w} x ${h} pt, ${orient}`);
  };

  const sync = (): void => {
    const doc = view.client ? view.doc : null;
    setHidden(root, !doc);
    if (!doc) return;
    const pages = doc.pages;
    const current = view.page()?.id ?? null;
    const ids = pages.map((p) => p.id);
    for (const [id, b] of nodes) if (!ids.includes(id)) { b.remove(); nodes.delete(id); }
    if (ids.join() !== shown.join()) {
      let before: ChildNode | null = tabs.firstChild;
      for (const id of ids) {
        const b = tab(id);
        if (b !== before) tabs.insertBefore(b, before);
        before = b.nextSibling;
      }
      shown = ids;
    }
    pages.forEach((p, i) => {
      const b = nodes.get(p.id)!;
      const label = pageLabel(p, i + 1);
      setText(b, label);
      setAttr(b, 'title', `${label}: ${sizeText(p)}`);
      setAttr(b, 'aria-selected', p.id === current ? 'true' : 'false');
      setAttr(b, 'tabindex', p.id === current ? '0' : '-1');
      setClass(b, 'is-current', p.id === current);
    });
    const at = view.pageIndex();
    setDisabled(prev, at <= 0);
    setDisabled(next, at < 0 || at >= pages.length - 1);
    const page = view.page();
    setText(size, page ? sizeText(page) : '');
  };

  const follow = (): void => {
    offClient?.();
    offClient = view.client ? view.client.on((e: DocEvent) => { if (e.type === 'tx' || e.type === 'reset') sync(); }) : null;
    sync();
  };

  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const b = target.closest<HTMLElement>('.fc-pagetab, [data-step], [data-cmd]');
    if (!b) return;
    if (b.dataset.id) view.setPage(b.dataset.id);
    else if (b.dataset.step) view.stepPage(Number(b.dataset.step));
    else if (b.dataset.cmd) void commands.run(b.dataset.cmd);
    view.focus();
  });
  tabs.addEventListener('keydown', (e) => {
    const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    if (view.stepPage(dir)) nodes.get(view.page()?.id ?? '')?.focus();
  });
  tabs.addEventListener('contextmenu', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.fc-pagetab');
    if (!b?.dataset.id) return;
    e.preventDefault();
    view.setPage(b.dataset.id);
    openContextMenu(e.clientX, e.clientY, TAB_MENU);
  });
  tabs.addEventListener('dragstart', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.fc-pagetab');
    if (!b?.dataset.id || !e.dataTransfer) return;
    dragging = b.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', b.textContent ?? '');
    setClass(b, 'is-dragging', true);
  });
  tabs.addEventListener('dragover', (e) => {
    if (!dragging) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  });
  tabs.addEventListener('drop', (e) => {
    const from = dragging;
    if (!from) return;
    e.preventDefault();
    const b = (e.target as HTMLElement).closest<HTMLElement>('.fc-pagetab');
    const to = b?.dataset.id ? shown.indexOf(b.dataset.id) : shown.length - 1;
    if (to >= 0) deps.movePage(from, to);
  });
  tabs.addEventListener('dragend', () => {
    if (dragging) setClass(nodes.get(dragging) ?? root, 'is-dragging', false);
    dragging = null;
  });

  const offs = [view.on('client', follow), view.on('page', sync)];
  follow();

  return {
    dispose(): void {
      for (const off of offs) off();
      offClient?.();
      root.remove();
      nodes.clear();
    },
  };
}
