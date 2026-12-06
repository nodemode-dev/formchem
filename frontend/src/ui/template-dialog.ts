import { armTemplate } from '../canvas/tools/template';
import type { EngineDocumentClient } from '../engine/client';
import { isFragment, resolveStyle, type DocObject, type Fragment, type Id, type Point, type StyleOverride } from '../engine/model';
import type { Op } from '../engine/ops';
import { session } from '../engine/session';
import { t } from '../i18n';
import { get } from '../io/api';
import { Dialog } from './dialogs';
import { el, escapeHtml, q, qa, setAttr, setClass, setHidden, setHtml, setText } from './dom';
import { icon } from './icons';
import { templateThumb, thumbBounds } from './template-thumb';
import { toast } from './toast';

export interface TemplateCategory { id: string; name: string; count: number; origin?: string }

export interface TemplateItem {
  id: string;
  name: string;
  category: string;
  tags: string[];
  origin?: string;
  objects?: DocObject[];
  order?: Id[];
  error?: string;
}

export interface TemplateLibrary { categories: TemplateCategory[]; templates: TemplateItem[] }

export interface TemplateInsert { id: string; name: string; objects: DocObject[]; order: Id[]; bounds: { x: number; y: number; w: number; h: number } }

export interface TemplateHooks {
  placement?(client: EngineDocumentClient): { page: Id; at: Point } | null;
  inserted?(client: EngineDocumentClient, fragments: Fragment[]): void;
  createOptions?(): { preset?: string; style?: StyleOverride };
}

const LIST_URL = '/api/templates?objects=1';
const ITEM_URL = (id: string): string => `/api/templates/${encodeURIComponent(id)}`;

let library: Promise<TemplateLibrary> | null = null;
const thumbs = new Map<string, string>();

export function loadTemplates(force = false): Promise<TemplateLibrary> {
  if (!library || force) {
    library = get<Partial<TemplateLibrary>>(LIST_URL).then((raw) => ({
      categories: Array.isArray(raw.categories) ? raw.categories.filter((c) => c && typeof c.id === 'string') : [],
      templates: Array.isArray(raw.templates) ? raw.templates.filter((x) => x && typeof x.id === 'string') : [],
    }));
    library.catch(() => { library = null; });
  }
  return library;
}

export function thumbFor(item: TemplateItem): string {
  let svg = thumbs.get(item.id);
  if (svg === undefined) {
    svg = item.objects?.length ? templateThumb(item.objects, item.order) : '';
    thumbs.set(item.id, svg);
  }
  return svg;
}

export function matches(item: TemplateItem, category: string | null, query: string): boolean {
  if (category && item.category !== category) return false;
  if (!query) return true;
  const hay = `${item.name} ${item.tags.join(' ')} ${item.category}`.toLowerCase();
  return query.split(/\s+/).every((w) => hay.includes(w));
}

function shift(o: DocObject, dx: number, dy: number): DocObject {
  const r = { ...(o as unknown as Record<string, unknown>) };
  const move = (k: string, d: number): void => { if (typeof r[k] === 'number') r[k] = +((r[k] as number) + d).toFixed(3); };
  if (isFragment(o)) {
    r.atoms = Object.fromEntries(Object.entries(o.atoms).map(([id, a]) => [id, { ...a, x: +(a.x + dx).toFixed(3), y: +(a.y + dy).toFixed(3) }]));
  } else if (Array.isArray(r.points)) {
    r.points = (r.points as Point[]).map((p) => [+(p[0] + dx).toFixed(3), +(p[1] + dy).toFixed(3)]);
  } else {
    move('x', dx); move('y', dy); move('x1', dx); move('y1', dy); move('x2', dx); move('y2', dy);
  }
  return r as unknown as DocObject;
}

export function placeTemplateOps(client: EngineDocumentClient, found: TemplateInsert, spot: { page: Id; at: Point } | null): { ops: Op[]; fragments: Fragment[] } | null {
  const page = client.doc.pages.find((p) => p.id === spot?.page) ?? client.doc.pages[0];
  if (!page) return null;
  const size = page.size === 'auto' ? { w: 612, h: 792 } : page.size;
  const centre: Point = spot && spot.page === page.id ? spot.at : [size.w / 2, size.h / 2];
  const b = thumbBounds(found.objects) ?? found.bounds;
  const dx = centre[0] - (b.x + b.w / 2), dy = centre[1] - (b.y + b.h / 2);
  const moved = found.objects.map((o) => shift(o, dx, dy));
  const ops: Op[] = moved.map((o) => ({ op: 'set', path: ['objects', o.id], value: o }));
  for (const id of found.order) ops.push({ op: 'ins', path: ['pages', { id: page.id }, 'order'], value: id });
  return { ops, fragments: moved.filter(isFragment) };
}

export async function insertTemplate(id: string, hooks: TemplateHooks = {}, fromAgent = false): Promise<string | undefined> {
  const refuse = (text: string): undefined => {
    toast(text, 'error');
    if (fromAgent) throw new Error(text);
    return undefined;
  };
  const had = session.active;
  let found: TemplateInsert;
  try {
    const length = had ? resolveStyle(had.doc).bond_length : undefined;
    found = await get<TemplateInsert>(`${ITEM_URL(id)}${length ? `?bond_length=${length}` : ''}`);
  } catch (e) {
    return refuse(`${t('Could not load the template')}: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!Array.isArray(found.objects) || !found.objects.length || !Array.isArray(found.order)) return refuse(t('The template is empty.'));
  let created = '';
  const c = session.active ?? await session.create(hooks.createOptions?.() ?? {}).catch((e: unknown) => { created = e instanceof Error ? e.message : String(e); return null; });
  if (!c) return refuse(`${t('Could not create a drawing')}: ${created}`);
  if (!had) {
    const length = resolveStyle(c.doc).bond_length;
    if (Math.abs(length - 14.4) > 1e-6) {
      try { found = await get<TemplateInsert>(`${ITEM_URL(id)}?bond_length=${length}`); } catch { void 0; }
    }
  }
  const placed = placeTemplateOps(c, found, hooks.placement?.(c) ?? null);
  if (!placed) return refuse(t('The drawing has no page to insert into.'));
  let errors: string[] = [];
  const off = c.on((e) => { if (e.type === 'rejected') errors = e.errors; });
  const tx = c.commit(`${t('Insert Template')}: ${found.name}`, placed.ops);
  off();
  if (!tx) return refuse(`${t('Could not insert the template')}: ${errors[0] ?? ''}`);
  hooks.inserted?.(c, placed.fragments);
  return `Inserted template ${found.name} (${found.order.join(', ')}) into "${c.title || 'Untitled'}" (${c.id}) as one undo step`;
}

export const TEMPLATE_TOOL_EVENT = 'formchem:template-tool';
const CLICK_KEY = 'formchem.templates.clickToPlace';

export function clickToPlace(): boolean {
  try { return localStorage.getItem(CLICK_KEY) !== '0'; } catch { return true; }
}

function setClickToPlace(on: boolean): void {
  try { localStorage.setItem(CLICK_KEY, on ? '1' : '0'); } catch { void 0; }
}

export async function armForCanvas(id: string): Promise<boolean> {
  const c = session.active;
  if (!c) return false;
  try {
    const found = await get<TemplateInsert>(`${ITEM_URL(id)}?bond_length=${resolveStyle(c.doc).bond_length}`);
    if (!Array.isArray(found.objects) || !found.objects.length) { toast(t('The template is empty.'), 'error'); return false; }
    armTemplate({ id: found.id, name: found.name, objects: found.objects, order: found.order });
    document.dispatchEvent(new CustomEvent(TEMPLATE_TOOL_EVENT));
    return true;
  } catch (e) {
    toast(`${t('Could not load the template')}: ${e instanceof Error ? e.message : String(e)}`, 'error');
    return false;
  }
}

export function templateCard(item: TemplateItem): HTMLElement {
  const n = el(`<button class="fc-tl-card" type="button" data-tl-id="${escapeHtml(item.id)}"><span class="fc-tl-thumb" aria-hidden="true"></span><span class="fc-tl-name" translate="no"></span></button>`);
  setText(q(n, '.fc-tl-name'), item.name);
  setAttr(n, 'title', item.tags.length ? `${item.name} (${item.tags.join(', ')})` : item.name);
  return n;
}

export function fillThumb(card: HTMLElement, item: TemplateItem): void {
  const box = q(card, '.fc-tl-thumb');
  const svg = thumbFor(item);
  setHtml(box, svg || icon('template', 24), svg ? `t:${item.id}` : 'blank');
  setClass(box, 'is-blank', !svg);
}

export function lazyThumbs(root: HTMLElement, items: Map<string, TemplateItem>): IntersectionObserver {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const card = e.target as HTMLElement;
      const item = items.get(card.dataset.tlId ?? '');
      if (item) fillThumb(card, item);
      io.unobserve(card);
    }
  }, { root, rootMargin: '160px 0px' });
  return io;
}

class TemplateDialog extends Dialog {
  private readonly search = el<HTMLInputElement>(`<input type="search" class="fc-tl-search" spellcheck="false" autocomplete="off">`);
  private readonly chips = el('<div class="fc-tl-chips" role="group"></div>');
  private readonly grid = el('<div class="fc-tl-grid" role="list"></div>');
  private readonly status = el('<p class="fc-tl-status" aria-live="polite"></p>');
  private readonly clickPlace = el<HTMLInputElement>('<input type="checkbox">');
  private readonly items = new Map<string, TemplateItem>();
  private category: string | null = null;
  private query = '';
  private built = false;
  private busy = false;
  private observer: IntersectionObserver | null = null;
  hooks: TemplateHooks = {};

  constructor() {
    super(t('Insert Template'), 820);
    setClass(this.frame, 'fc-tl-dialog', true);
    const bar = el(`<div class="fc-tl-bar"><label class="fc-search">${icon('search', 14)}</label></div>`);
    setAttr(this.search, 'placeholder', t('Search templates'));
    setAttr(this.search, 'aria-label', t('Search templates'));
    q(bar, '.fc-search').appendChild(this.search);
    setAttr(this.chips, 'aria-label', t('Template categories'));
    bar.appendChild(this.chips);
    const scroll = el('<div class="fc-tl-scroll"></div>');
    scroll.append(this.grid, this.status);
    const place = el('<label class="fc-check"></label>');
    this.clickPlace.checked = clickToPlace();
    place.append(this.clickPlace, document.createTextNode(t('Place by clicking on the canvas (click an atom or bond to fuse)')));
    this.clickPlace.addEventListener('change', () => setClickToPlace(this.clickPlace.checked));
    this.body.append(bar, scroll, place);
    setText(this.status, t('Loading templates...'));
    this.search.addEventListener('input', () => { this.query = this.search.value.trim().toLowerCase(); this.filter(); });
    this.search.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      const first = qa<HTMLElement>(this.grid, '.fc-tl-card:not([hidden])')[0];
      if (first) { e.preventDefault(); first.click(); }
    });
    this.chips.addEventListener('click', (e) => {
      const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-tl-cat]');
      if (!chip) return;
      const cat = chip.dataset.tlCat || null;
      this.category = cat === this.category ? null : cat;
      this.filter();
    });
    this.grid.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-tl-id]');
      if (card?.dataset.tlId) void this.pick(card.dataset.tlId);
    });
    this.observer = lazyThumbs(scroll, this.items);
  }

  show(hooks: TemplateHooks): void {
    this.hooks = hooks;
    this.open(this.search);
    this.search.select();
    if (!this.built) void this.load();
  }

  private async load(): Promise<void> {
    try {
      const lib = await loadTemplates();
      this.build(lib);
    } catch (e) {
      setText(this.status, `${t('Could not load the templates')}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private build(lib: TemplateLibrary): void {
    this.built = true;
    const all = `<button class="fc-tl-chip" type="button" data-tl-cat="" aria-pressed="true">${escapeHtml(t('All'))}</button>`;
    setHtml(this.chips, all + lib.categories.map((c) => `<button class="fc-tl-chip" type="button" data-tl-cat="${escapeHtml(c.id)}" aria-pressed="false">${escapeHtml(t(c.name))}<span class="fc-tl-count">${c.count}</span></button>`).join(''), 'cats');
    const frag = document.createDocumentFragment();
    for (const item of lib.templates) {
      if (item.error) continue;
      this.items.set(item.id, item);
      const card = templateCard(item);
      frag.appendChild(card);
      this.observer?.observe(card);
    }
    this.grid.appendChild(frag);
    this.filter();
  }

  private filter(): void {
    for (const chip of qa(this.chips, '[data-tl-cat]')) setAttr(chip, 'aria-pressed', (chip.dataset.tlCat || null) === this.category ? 'true' : 'false');
    let shown = 0;
    for (const card of qa(this.grid, '.fc-tl-card')) {
      const item = this.items.get(card.dataset.tlId ?? '');
      const on = !!item && matches(item, this.category, this.query);
      setHidden(card, !on);
      if (on) shown++;
    }
    if (this.built) setText(this.status, shown ? '' : t('No templates match this search.'));
    setHidden(this.status, this.built && shown > 0);
  }

  private async pick(id: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    setClass(this.grid, 'is-busy', true);
    try {
      const done = this.clickPlace.checked && session.active ? await armForCanvas(id) : await insertTemplate(id, this.hooks);
      if (done) this.close();
    } finally {
      this.busy = false;
      setClass(this.grid, 'is-busy', false);
    }
  }
}

let dialog: TemplateDialog | null = null;

export function templateDialog(hooks: TemplateHooks = {}): void {
  dialog ??= new TemplateDialog();
  dialog.show(hooks);
}
