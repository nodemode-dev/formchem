import type { HitList, Query, SearchResult } from '../../engine/database-api';
import { t } from '../../i18n';
import type { DbContext, DbPane } from '../database/workspace-types';
import { segOn, segSet } from '../dialogs';
import { el, overlayRoot, pendingClass, q, setAttr, setChecked, setClass, setDisabled, setHidden, setText } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { drawingStructure, drawnLabel, type DrawnStructure } from './drawing';
import { quickName, quickQuery, structureName } from './query-text';
import { count, errText } from './shared';

type Mode = 'exact' | 'substructure' | 'similarity';

const KEY = 'formchem.dbStructureSearch';

interface Remembered { mode: Mode; threshold: number }

function remembered(): Remembered {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Remembered>;
    const mode = (['exact', 'substructure', 'similarity'] as const).find((m) => m === raw.mode) ?? 'substructure';
    const th = Number(raw.threshold);
    return { mode, threshold: Number.isFinite(th) && th >= 0 && th <= 1 ? th : 0.7 };
  } catch {
    return { mode: 'substructure', threshold: 0.7 };
  }
}

function remember(r: Remembered): void {
  try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { return; }
}

export interface SearchBar extends DbPane { focus(): void; structure(): void; search(text: string): void }

export function mountSearchBar(host: HTMLElement, ctx: DbContext, advanced: () => void): SearchBar {
  const root = el(`<div class="fc-dbf-bar" role="search">
    <span class="fc-dbf-bar-icon">${icon('search', 14)}</span>
    <input class="fc-dbf-bar-input" type="search" spellcheck="false" autocomplete="off">
    <span class="fc-dbf-bar-status" aria-live="polite"></span>
    <span class="fc-dbf-bar-busy">${icon('loading', 14)}</span>
    <button class="fc-dbf-bar-btn" type="button" data-structure aria-haspopup="dialog" aria-expanded="false">${icon('substructure', 14)}<span></span></button>
    <button class="fc-dbf-bar-btn" type="button" data-advanced>${icon('find', 14)}<span></span></button>
  </div>`);
  const input = q<HTMLInputElement>(root, 'input');
  const status = q(root, '.fc-dbf-bar-status');
  const busy = q(root, '.fc-dbf-bar-busy');
  const structBtn = q<HTMLButtonElement>(root, '[data-structure]');
  const advBtn = q<HTMLButtonElement>(root, '[data-advanced]');
  setAttr(input, 'placeholder', t('Search names, text, formula or SMILES'));
  setAttr(input, 'aria-label', t('Search the database'));
  setText(q(structBtn, 'span:not(.icon)'), t('Structure'));
  setAttr(structBtn, 'title', t('Search by the structure in the drawing'));
  setText(q(advBtn, 'span:not(.icon)'), t('Advanced'));
  setAttr(advBtn, 'title', t('Build a query with several terms'));
  host.appendChild(root);

  const pop = el(`<div class="fc-dbf-pop" role="dialog" hidden>
    <div class="fc-dbf-pop-title"></div>
    <div class="fc-dbf-pop-source"></div>
    <div class="fc-seg" role="group" data-mode>
      <button type="button" data-v="exact"></button><button type="button" data-v="substructure"></button><button type="button" data-v="similarity"></button>
    </div>
    <label class="fc-dbf-pop-slider"><span></span><input type="range" min="0" max="1" step="0.01"><output></output></label>
    <label class="fc-dbf-pop-check"><input type="checkbox" data-within><span></span></label>
    <div class="fc-dbf-pop-foot"><button class="fc-btn fc-btn-primary" type="button" data-go></button></div>
  </div>`);
  const mode = q(pop, '[data-mode]');
  const slider = q<HTMLInputElement>(pop, 'input[type="range"]');
  const sliderOut = q(pop, 'output');
  const sliderRow = q(pop, '.fc-dbf-pop-slider');
  const within = q<HTMLInputElement>(pop, '[data-within]');
  const go = q<HTMLButtonElement>(pop, '[data-go]');
  const source = q(pop, '.fc-dbf-pop-source');
  setText(q(pop, '.fc-dbf-pop-title'), t('Structure Search'));
  setAttr(pop, 'aria-label', t('Structure Search'));
  const [bExact, bSub, bSim] = Array.from(mode.querySelectorAll('button'));
  setText(bExact, t('Exact'));
  setText(bSub, t('Substructure'));
  setText(bSim, t('Similarity'));
  setText(q(sliderRow, 'span'), t('Threshold'));
  setAttr(slider, 'aria-label', t('Similarity threshold'));
  setText(q(within.parentElement!, 'span'), t('Within the current hit list'));
  setText(go, t('Search'));

  let state = remembered();
  let drawn: DrawnStructure | null = null;
  let seq = 0;

  const syncPop = (): void => {
    segSet(mode, state.mode);
    slider.value = String(state.threshold);
    setText(sliderOut, state.threshold.toFixed(2));
    setClass(sliderRow, 'is-off', state.mode !== 'similarity');
    setDisabled(slider, state.mode !== 'similarity');
    setDisabled(within, ctx.hitlist() === null);
    if (ctx.hitlist() === null) setChecked(within, false);
    setDisabled(go, !drawn || !ctx.info());
  };
  segOn(mode, (v) => { state = { ...state, mode: v as Mode }; remember(state); syncPop(); });
  slider.addEventListener('input', () => {
    state = { ...state, threshold: Math.round(Number(slider.value) * 100) / 100 };
    setText(sliderOut, state.threshold.toFixed(2));
  });
  slider.addEventListener('change', () => remember(state));

  const place = (): void => {
    const r = structBtn.getBoundingClientRect();
    const w = 300;
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
    pop.style.top = `${r.bottom + 6}px`;
  };

  const outside = (e: PointerEvent): void => {
    if (!pop.contains(e.target as Node) && !structBtn.contains(e.target as Node)) closePop();
  };
  const closePop = (): void => {
    if (pop.hidden) return;
    setHidden(pop, true);
    setAttr(structBtn, 'aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
  };
  const openPop = async (): Promise<void> => {
    if (!pop.isConnected) overlayRoot().appendChild(pop);
    place();
    drawn = null;
    setText(source, t('Reading the drawing...'));
    syncPop();
    setHidden(pop, false);
    setAttr(structBtn, 'aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    q<HTMLButtonElement>(mode, 'button.is-on').focus();
    const mine = ++seq;
    try {
      const got = await drawingStructure();
      if (mine !== seq) return;
      drawn = got;
      setText(source, got ? drawnLabel(got) : t('Draw a structure first, or select one in the drawing.'));
    } catch (e) {
      if (mine === seq) setText(source, errText(e));
    }
    syncPop();
  };
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closePop(); structBtn.focus(); }
    if (e.key === 'Enter' && !go.disabled && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); go.click(); }
  });

  const run = async (query: Query, name: string, inside: number | null): Promise<void> => {
    const info = ctx.info();
    if (!info) return;
    const done = pendingClass(busy, 150);
    setText(status, '');
    try {
      const hl = await ctx.runQuery(query, inside, name);
      if (!hl) return;
      if (ctx.hitlist() !== hl.id) ctx.showHitlist(hl.id);
      showResult(hl);
    } catch (e) {
      toast(t(`Could not search: ${errText(e)}`), 'error');
    } finally {
      done();
    }
  };

  const showResult = (hl: HitList): void => {
    const took = (hl as Partial<SearchResult>).took_ms;
    setText(status, typeof took === 'number' ? t(`${count(hl.count)} found in ${Math.round(took)} ms`) : t(`${count(hl.count)} found`));
  };

  go.addEventListener('click', () => {
    if (!drawn) return;
    const query: Query = state.mode === 'similarity'
      ? { kind: 'similarity', structure: drawn.structure, threshold: state.threshold }
      : state.mode === 'exact' ? { kind: 'exact', structure: drawn.structure } : { kind: 'substructure', structure: drawn.structure };
    const inside = within.checked ? ctx.hitlist() : null;
    closePop();
    void run(query, structureName(state.mode, state.threshold), inside);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) { ctx.showHitlist(null); setText(status, ''); return; }
      void run(quickQuery(text, ctx.info()), quickName(text), null);
    } else if (e.key === 'Escape' && input.value) {
      e.preventDefault();
      e.stopPropagation();
      input.value = '';
      setText(status, '');
      ctx.showHitlist(null);
    }
  });
  structBtn.addEventListener('click', () => { if (pop.hidden) void openPop(); else closePop(); });
  advBtn.addEventListener('click', advanced);
  window.addEventListener('resize', () => { if (!pop.hidden) place(); });

  const sync = (): void => {
    const ok = !!ctx.info();
    setDisabled(input, !ok);
    setDisabled(structBtn, !ok);
    setDisabled(advBtn, !ok);
  };
  sync();

  return {
    show: () => setHidden(root, false),
    hide: () => { setHidden(root, true); closePop(); },
    setDb: () => { input.value = ''; setText(status, ''); closePop(); sync(); },
    setHitlist: (id) => { if (id === null) setText(status, ''); },
    focus: () => { input.focus(); input.select(); },
    structure: () => { if (pop.hidden && ctx.info()) void openPop(); },
    search: (text) => {
      input.value = text;
      if (text.trim()) void run(quickQuery(text, ctx.info()), quickName(text), null);
    },
  };
}
