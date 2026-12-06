import { t } from '../i18n';
import { el, escapeHtml, q, qa, setAttr, setHidden, setHtml, setText } from './dom';
import { icon } from './icons';
import { fillThumb, loadTemplates, matches, templateCard, type TemplateItem, type TemplateLibrary } from './template-dialog';

export interface HomeTemplatesOptions {
  insert(id: string): void;
  limit?: number;
  title?: boolean;
}

export interface HomeTemplates {
  readonly root: HTMLElement;
  refresh(force?: boolean): Promise<void>;
  setCategory(id: string | null): void;
}

const x = (s: string): string => escapeHtml(t(s));

function byKey(item: TemplateItem, category: string | null, query: string): boolean {
  const key = (item as TemplateItem & { inchikey?: string }).inchikey;
  return query.length >= 14 && !!key && key.toLowerCase().startsWith(query) && (!category || item.category === category);
}

function markup(opts: HomeTemplatesOptions): string {
  const head = opts.title === false ? '' : `<h2 class="fc-home-block-title">${x('Templates')}</h2>`;
  const more = opts.limit ? `<button class="fc-btn fc-btn-ghost fc-btn-sm" type="button" data-v="templates">${x('See all')}</button>` : '';
  return `<section class="fc-home-block fc-home-tl-block" aria-label="${x('Templates')}">
<header class="fc-home-block-head">${head}<div class="fc-home-filters" role="group" aria-label="${x('Template categories')}"></div>
<label class="fc-home-search">${icon('search', 14)}<input type="search" class="fc-home-tl-input" spellcheck="false" autocomplete="off" placeholder="${x('Search templates')}" aria-label="${x('Search templates')}"></label>${more}</header>
<div class="fc-home-tl"><div class="fc-tl-grid" role="list"></div><p class="fc-home-tl-empty">${x('Loading templates...')}</p></div>
</section>`;
}

export function homeTemplatesSection(host: HTMLElement, opts: HomeTemplatesOptions): HomeTemplates {
  const root = el(markup(opts));
  host.appendChild(root);
  const chips = q(root, '.fc-home-filters');
  const grid = q(root, '.fc-tl-grid');
  const empty = q(root, '.fc-home-tl-empty');
  const input = q<HTMLInputElement>(root, '.fc-home-tl-input');
  const items = new Map<string, TemplateItem>();
  let category: string | null = null;
  let query = '';
  let loaded = false;

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const card = e.target as HTMLElement;
      const item = items.get(card.dataset.tlId ?? '');
      if (item) fillThumb(card, item);
      io.unobserve(card);
    }
  }, { rootMargin: '200px 0px' });

  const filter = (): void => {
    for (const chip of qa(chips, '[data-tl-cat]')) setAttr(chip, 'aria-pressed', (chip.dataset.tlCat || null) === category ? 'true' : 'false');
    let shown = 0;
    for (const card of qa(grid, '.fc-tl-card')) {
      const item = items.get(card.dataset.tlId ?? '');
      const on = !!item && (matches(item, category, query) || byKey(item, category, query)) && (!opts.limit || shown < opts.limit);
      setHidden(card, !on);
      if (on) shown++;
    }
    if (loaded) setText(empty, t('No templates match this filter.'));
    setHidden(empty, loaded && shown > 0);
  };

  const build = (lib: TemplateLibrary): void => {
    const key = lib.templates.map((i) => i.id).join('|');
    setHtml(chips, lib.categories.map((c) => `<button class="fc-chip" type="button" data-tl-cat="${escapeHtml(c.id)}" aria-pressed="false">${escapeHtml(t(c.name))}</button>`).join(''), `c:${lib.categories.map((c) => c.id).join('|')}`);
    if (grid.dataset.key !== key) {
      grid.dataset.key = key;
      const have = new Map(qa(grid, '.fc-tl-card').map((n) => [n.dataset.tlId ?? '', n]));
      items.clear();
      let cursor: Element | null = grid.firstElementChild;
      for (const item of lib.templates) {
        if (item.error) continue;
        items.set(item.id, item);
        let card = have.get(item.id);
        have.delete(item.id);
        if (!card) { card = templateCard(item); io.observe(card); }
        if (card !== cursor) grid.insertBefore(card, cursor); else cursor = cursor.nextElementSibling;
      }
      for (const stale of have.values()) { io.unobserve(stale); stale.remove(); }
    }
    loaded = true;
    filter();
  };

  const refresh = async (force = false): Promise<void> => {
    try {
      build(await loadTemplates(force));
    } catch (e) {
      setText(empty, `${t('Could not load the templates')}: ${e instanceof Error ? e.message : String(e)}`);
      setHidden(empty, false);
    }
  };

  chips.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-tl-cat]');
    if (!chip) return;
    e.stopPropagation();
    const cat = chip.dataset.tlCat || null;
    category = cat === category ? null : cat;
    filter();
  });
  input.addEventListener('input', () => { query = input.value.trim().toLowerCase(); filter(); });
  grid.addEventListener('click', (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-tl-id]');
    if (!card?.dataset.tlId) return;
    e.stopPropagation();
    opts.insert(card.dataset.tlId);
  });

  void refresh();
  return {
    root,
    refresh,
    setCategory(id) { category = id; filter(); },
  };
}
