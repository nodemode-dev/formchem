import '../styles/home-demos.css';
import { session } from '../engine/session';
import { t } from '../i18n';
import { get, post } from '../io/api';
import { el, escapeHtml, q, qa, setAttr, setClass, setHidden, setHtml, setText } from './dom';
import { toast } from './toast';

export interface DemoItem {
  id: string;
  title: string;
  description: string;
  kind: string;
  thumbnail: string;
  objects?: Record<string, number>;
}

export interface HomeDemosOptions {
  open?(id: string): void;
  opened?(id: string, doc: string): void;
}

export interface HomeDemos {
  readonly root: HTMLElement;
  refresh(force?: boolean): Promise<void>;
  reveal(): void;
  items(): DemoItem[];
}

const COUNT_KEY = 'formchem.demoCount';
const DEFAULT_SLOTS = 5;
const REDUCED = '(prefers-reduced-motion: reduce)';

const x = (s: string): string => escapeHtml(t(s));

function slots(): number {
  try {
    const n = parseInt(localStorage.getItem(COUNT_KEY) ?? '', 10);
    return Number.isFinite(n) && n > 0 && n <= 24 ? n : DEFAULT_SLOTS;
  } catch {
    return DEFAULT_SLOTS;
  }
}

function remember(n: number): void {
  try { localStorage.setItem(COUNT_KEY, String(n)); } catch { return; }
}

function cardNode(): HTMLElement {
  return el(`<button class="fc-card is-slot" type="button" tabindex="-1"><span class="fc-card-preview" aria-hidden="true"></span><span class="fc-card-body"><span class="fc-card-name" translate="no"></span><span class="fc-card-meta"></span></span></button>`);
}

function fill(node: HTMLElement, item: DemoItem): void {
  const title = t(item.title);
  const about = t(item.description);
  if (node.dataset.key !== item.id) node.dataset.key = item.id;
  if (node.dataset.demo !== item.id) node.dataset.demo = item.id;
  if (node.classList.contains('is-slot')) {
    node.classList.remove('is-slot');
    node.removeAttribute('tabindex');
  }
  setText(node.querySelector('.fc-card-name'), title);
  setText(node.querySelector('.fc-card-meta'), about);
  setAttr(node, 'title', about || title);
  setAttr(node, 'aria-label', about ? `${title}. ${about}` : title);
  setHtml(q(node, '.fc-card-preview'), item.thumbnail || '', `${item.id}:${item.thumbnail.length}`);
}

export async function openDemo(id: string): Promise<string | null> {
  try {
    const info = await post<{ id: string }>(`/api/demos/${encodeURIComponent(id)}/open`, {});
    const client = await session.attach(info.id);
    session.activate(client.id);
    return client.id;
  } catch (e) {
    toast(`${t('Could not open the demo')}: ${t(e instanceof Error ? e.message : String(e))}`, 'error');
    return null;
  }
}

export function mountHomeDemos(host: HTMLElement, opts: HomeDemosOptions = {}): HomeDemos {
  const root = el(`<section class="fc-home-block fc-home-demos" aria-label="${x('Demos')}" data-demos>
<header class="fc-home-block-head"><h2 class="fc-home-block-title">${x('Demos')}</h2><p class="fc-home-demos-sub">${x('Each demo opens as a new drawing; your changes stay in the copy.')}</p></header>
<div class="fc-home-grid" data-demo-grid aria-busy="true"></div>
<p class="fc-home-demos-note" hidden></p>
</section>`);
  host.appendChild(root);
  const grid = q(root, '[data-demo-grid]');
  const note = q(root, '.fc-home-demos-note');
  for (let i = 0; i < slots(); i++) grid.appendChild(cardNode());
  let list: DemoItem[] = [];
  let loaded = false;
  let busy: Promise<void> | null = null;

  const render = (items: DemoItem[]): void => {
    const byKey = new Map<string, HTMLElement>();
    const spare: HTMLElement[] = [];
    for (const n of qa(grid, '.fc-card')) {
      if (n.dataset.key) byKey.set(n.dataset.key, n);
      else spare.push(n);
    }
    let cursor: Element | null = grid.firstElementChild;
    for (const item of items) {
      let node = byKey.get(item.id);
      byKey.delete(item.id);
      if (!node) node = spare.shift() ?? cardNode();
      fill(node, item);
      if (node !== cursor) grid.insertBefore(node, cursor);
      else cursor = cursor.nextElementSibling;
    }
    for (const n of [...byKey.values(), ...spare]) n.remove();
    setAttr(grid, 'aria-busy', null);
    remember(items.length || DEFAULT_SLOTS);
  };

  const refresh = (force = false): Promise<void> => {
    if (loaded && !force) return Promise.resolve();
    if (busy) return busy;
    busy = (async () => {
      try {
        const answer = await get<{ demos?: DemoItem[] }>('/api/demos');
        list = (answer.demos ?? []).filter((d) => d && typeof d.id === 'string' && typeof d.title === 'string')
          .map((d) => ({ ...d, description: typeof d.description === 'string' ? d.description : '', thumbnail: typeof d.thumbnail === 'string' ? d.thumbnail : '' }));
        loaded = true;
        render(list);
        if (!list.length) setText(note, t('No demos are installed with this copy of FormChem.'));
        setHidden(note, list.length > 0);
      } catch (e) {
        setText(note, `${t('Could not load the demos')}: ${t(e instanceof Error ? e.message : String(e))}`);
        setHidden(note, false);
      } finally {
        busy = null;
      }
    })();
    return busy;
  };

  grid.addEventListener('click', (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.fc-card[data-demo]');
    const id = card?.dataset.demo;
    if (!card || !id || card.getAttribute('aria-busy') === 'true') return;
    e.stopPropagation();
    if (opts.open) { opts.open(id); return; }
    setAttr(card, 'aria-busy', 'true');
    setClass(card, 'is-opening', true);
    void openDemo(id).then((doc) => {
      setAttr(card, 'aria-busy', null);
      setClass(card, 'is-opening', false);
      if (doc) opts.opened?.(id, doc);
    });
  });

  const reveal = (): void => {
    void refresh();
    requestAnimationFrame(() => {
      const smooth = !window.matchMedia(REDUCED).matches;
      root.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
      grid.querySelector<HTMLElement>('.fc-card[data-demo]')?.focus({ preventScroll: true });
    });
  };

  void refresh();
  return { root, refresh, reveal, items: () => list };
}
