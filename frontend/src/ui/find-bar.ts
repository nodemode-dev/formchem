import { findIndex, hitSelection, replaceable, replaceOps, search, smilesCandidate, type FindGeometry, type FindHit, type FindIndex } from '../canvas/find';
import { FindMarks } from '../canvas/find-marks';
import { objectBounds } from '../canvas/hit';
import type { CanvasView } from '../canvas/view';
import type { DocumentClient } from '../engine/client-api';
import type { Derived, DerivedFragment, FormChemDocument, Fragment, Id } from '../engine/model';
import { t } from '../i18n';
import { post } from '../io/api';
import { el, q, setAttr, setClass, setDisabled, setHidden, setText, setTitle } from './dom';
import { icon } from './icons';
import { toast } from './toast';

export interface FindBar {
  readonly root: HTMLElement;
  isOpen(): boolean;
  open(replace?: boolean): void;
  close(): void;
  next(): void;
  previous(): void;
  replace(): void;
  replaceAll(): void;
  count(): number;
  onChange(fn: () => void): () => void;
}

const SMILES_DELAY_MS = 280;

const HTML = `<div class="fc-find" role="search" hidden>
  <div class="fc-find-row">
    <button type="button" class="fc-icon-btn fc-find-more" aria-expanded="false">${icon('chevronRight', 14)}</button>
    <input class="fc-find-input fc-find-query" type="text" spellcheck="false" autocomplete="off">
    <span class="fc-find-count" aria-live="polite"></span>
    <button type="button" class="fc-icon-btn fc-find-case" aria-pressed="false">${icon('allCaps', 15)}</button>
    <button type="button" class="fc-icon-btn fc-find-prev">${icon('chevronUp', 16)}</button>
    <button type="button" class="fc-icon-btn fc-find-next">${icon('chevronDown', 16)}</button>
    <button type="button" class="fc-icon-btn fc-find-close">${icon('close', 14)}</button>
  </div>
  <div class="fc-find-row fc-find-replace" hidden>
    <span class="fc-find-gap" aria-hidden="true"></span>
    <input class="fc-find-input fc-find-with" type="text" spellcheck="false" autocomplete="off">
    <button type="button" class="fc-btn fc-btn-sm fc-find-one"></button>
    <button type="button" class="fc-btn fc-btn-sm fc-find-all"></button>
  </div>
</div>`;

interface Canonical { text: string; smiles: string[] | null }

export function mountFindBar(host: HTMLElement, view: CanvasView): FindBar {
  const root = el(HTML);
  const input = q<HTMLInputElement>(root, '.fc-find-query');
  const withInput = q<HTMLInputElement>(root, '.fc-find-with');
  const countEl = q(root, '.fc-find-count');
  const more = q<HTMLButtonElement>(root, '.fc-find-more');
  const caseBtn = q<HTMLButtonElement>(root, '.fc-find-case');
  const prevBtn = q<HTMLButtonElement>(root, '.fc-find-prev');
  const nextBtn = q<HTMLButtonElement>(root, '.fc-find-next');
  const closeBtn = q<HTMLButtonElement>(root, '.fc-find-close');
  const replaceRow = q(root, '.fc-find-replace');
  const oneBtn = q<HTMLButtonElement>(root, '.fc-find-one');
  const allBtn = q<HTMLButtonElement>(root, '.fc-find-all');
  host.appendChild(root);

  const marks = new FindMarks(view);
  const listeners = new Set<() => void>();
  let open = false;
  let matchCase = false;
  let hits: FindHit[] = [];
  let current = -1;
  let index: FindIndex | null = null;
  let indexFor: [FormChemDocument | null, Id | null, Derived | null] = [null, null, null];
  let canonical: Canonical = { text: '', smiles: null };
  let smilesTimer: number | undefined;
  let raf = 0;
  let pendingSelect = false;
  let advanceFrom: { i: number; target: string; at: number } | null = null;
  let offClient: (() => void) | null = null;

  const changed = (): void => { for (const fn of [...listeners]) fn(); };
  const query = (): string => input.value.trim();
  const derivedNow = (): Derived | null => view.client?.derived ?? null;

  const geo: FindGeometry = {
    objectBox: (id) => {
      const r = view.renderer as typeof view.renderer & { objectBox?: (id: Id) => { x: number; y: number; w: number; h: number } | null };
      return r.objectBox?.(id) ?? objectBounds(view.doc, id);
    },
    atomBox: (f, a) => view.renderer.labelBox(f, a),
  };

  const labels = (): void => {
    input.placeholder = t('Find text, labels, formulas or SMILES');
    setAttr(input, 'aria-label', t('Find'));
    withInput.placeholder = t('Replace with');
    setAttr(withInput, 'aria-label', t('Replace with'));
    setTitle(more, t('Show Replace'));
    setAttr(more, 'aria-label', t('Show Replace'));
    setTitle(caseBtn, t('Match Case'));
    setAttr(caseBtn, 'aria-label', t('Match Case'));
    setTitle(prevBtn, `${t('Previous Match')} (Shift+F3)`);
    setAttr(prevBtn, 'aria-label', t('Previous Match'));
    setTitle(nextBtn, `${t('Next Match')} (F3)`);
    setAttr(nextBtn, 'aria-label', t('Next Match'));
    setTitle(closeBtn, `${t('Close')} (Esc)`);
    setAttr(closeBtn, 'aria-label', t('Close'));
    setText(oneBtn, t('Replace'));
    setText(allBtn, t('Replace All'));
  };
  labels();

  function freshIndex(): FindIndex | null {
    const client = view.client;
    if (!client) return null;
    const doc = view.doc, page = view.page()?.id ?? null, derived = derivedNow();
    if (!index || indexFor[0] !== doc || indexFor[1] !== page || indexFor[2] !== derived) {
      index = findIndex(doc, page, derived);
      indexFor = [doc, page, derived];
    }
    return index;
  }

  function showCount(): void {
    const n = hits.length;
    const text = !query() ? '' : n ? t(`${current + 1} of ${n}`) : t('No results');
    setText(countEl, text);
    setClass(root, 'is-empty', !!query() && !n);
    setDisabled(prevBtn, !n);
    setDisabled(nextBtn, !n);
    const canReplace = hits.some(replaceable);
    setDisabled(oneBtn, !canReplace || !view.client);
    setDisabled(allBtn, !canReplace || !view.client);
  }

  function avoid(): { top: number } {
    const hostBox = view.root.getBoundingClientRect(), mine = root.getBoundingClientRect();
    return { top: Math.max(0, mine.bottom - hostBox.top - view.insets().top) };
  }

  function go(i: number, select = true): void {
    if (!hits.length) { current = -1; marks.sync(hits, current); showCount(); return; }
    current = ((i % hits.length) + hits.length) % hits.length;
    const hit = hits[current];
    marks.sync(hits, current);
    showCount();
    if (!select) return;
    view.setSelection(hitSelection(view.doc, hit));
    if (hit.box) view.reveal(hit.box, avoid());
  }

  function run(select: boolean): void {
    const idx = open ? freshIndex() : null;
    const text = query();
    const keep = current >= 0 ? hits[current]?.key : undefined;
    const smiles = canonical.text === text && canonical.smiles ? canonical.smiles : [];
    hits = idx && text ? search(idx, text, { matchCase, smiles }, geo) : [];
    if (advanceFrom) {
      const from = advanceFrom;
      advanceFrom = null;
      let i = hits.findIndex((h, k) => k >= from.i && !(h.target === from.target && (h.at ?? 0) < from.at));
      if (i < 0) i = 0;
      go(i, true);
    } else if (select || current < 0) {
      go(0, select && hits.length > 0);
    } else {
      const at = keep ? hits.findIndex((h) => h.key === keep) : -1;
      current = at >= 0 ? at : Math.min(current, hits.length - 1);
      marks.sync(hits, current);
      showCount();
    }
    changed();
  }

  function schedule(select = false): void {
    pendingSelect ||= select;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const s = pendingSelect;
      pendingSelect = false;
      if (open) run(s);
    });
  }

  async function canonicalise(text: string): Promise<void> {
    const out: string[] = [];
    try {
      const parsed = await post<{ fragments?: Fragment[] }>('/api/chem/parse', { text, format: 'smiles' });
      for (const f of parsed.fragments ?? []) {
        const d = await post<DerivedFragment>('/api/chem/derive', { fragment: f });
        if (d.smiles) out.push(d.smiles);
      }
    } catch {
      out.length = 0;
    }
    if (canonical.text !== text) return;
    canonical = { text, smiles: out };
    if (open && query() === text && out.length) schedule(current < 0);
  }

  function onQuery(): void {
    const text = query();
    window.clearTimeout(smilesTimer);
    canonical = { text, smiles: null };
    if (smilesCandidate(text)) smilesTimer = window.setTimeout(() => { void canonicalise(text); }, SMILES_DELAY_MS);
    current = -1;
    schedule(true);
  }

  function hook(client: DocumentClient | null): void {
    offClient?.();
    offClient = client ? client.on((e) => { if (e.type === 'tx' || e.type === 'reset' || e.type === 'derived') schedule(false); }) : null;
    index = null;
    current = -1;
    if (open) schedule(false);
  }

  function openBar(replace = false): void {
    if (replace) toggleReplace(true);
    if (!open) {
      open = true;
      setHidden(root, false);
      hook(view.client);
      if (query()) schedule(false);
    }
    const field = replace && query() ? withInput : input;
    field.focus({ preventScroll: true });
    field.select();
    changed();
  }

  function closeBar(): void {
    if (!open) return;
    open = false;
    window.clearTimeout(smilesTimer);
    offClient?.();
    offClient = null;
    setHidden(root, true);
    marks.clear();
    hits = [];
    current = -1;
    index = null;
    view.focus();
    changed();
  }

  function toggleReplace(on: boolean = replaceRow.hidden !== false): void {
    setHidden(replaceRow, !on);
    setAttr(more, 'aria-expanded', on ? 'true' : 'false');
    setClass(root, 'has-replace', on);
    const label = on ? t('Hide Replace') : t('Show Replace');
    setTitle(more, label);
    setAttr(more, 'aria-label', label);
  }

  function step(dir: 1 | -1): void {
    if (!open) { openBar(); return; }
    if (!hits.length) return;
    go(current < 0 ? (dir > 0 ? 0 : hits.length - 1) : current + dir);
  }

  function replaceOne(): void {
    const client = view.client;
    if (!client || !hits.length) return;
    const i = current < 0 ? 0 : current;
    const hit = hits[i];
    if (!replaceable(hit)) {
      const next = hits.findIndex((h, k) => k > i && replaceable(h));
      go(next >= 0 ? next : hits.findIndex(replaceable));
      return;
    }
    const ops = replaceOps(view.doc, [hit], withInput.value);
    if (!ops.length) { go(i + 1); return; }
    advanceFrom = { i, target: hit.target, at: (hit.at ?? 0) + withInput.value.length };
    if (!client.commit(t('Replace'), ops)) advanceFrom = null;
  }

  function replaceEvery(): void {
    const client = view.client;
    if (!client) return;
    const all = hits.filter(replaceable);
    const ops = replaceOps(view.doc, all, withInput.value);
    if (!ops.length) return;
    if (client.commit(t('Replace All'), ops)) {
      current = -1;
      toast(all.length === 1 ? t('Replaced 1 match') : t(`Replaced ${all.length} matches`));
    }
  }

  const keys = (e: KeyboardEvent, enter: () => void): void => {
    if (e.isComposing) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeBar(); return; }
    if (e.key === 'F3') { e.preventDefault(); e.stopPropagation(); step(e.shiftKey ? -1 : 1); return; }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); enter(); }
  };

  input.addEventListener('input', onQuery);
  input.addEventListener('keydown', (e) => keys(e, () => step(e.shiftKey ? -1 : 1)));
  withInput.addEventListener('keydown', (e) => keys(e, () => ((e.ctrlKey || e.metaKey) ? replaceEvery() : replaceOne())));
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); closeBar(); } });
  more.addEventListener('click', () => toggleReplace());
  caseBtn.addEventListener('click', () => {
    matchCase = !matchCase;
    setAttr(caseBtn, 'aria-pressed', matchCase ? 'true' : 'false');
    setClass(caseBtn, 'is-on', matchCase);
    current = -1;
    schedule(true);
  });
  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));
  closeBtn.addEventListener('click', () => closeBar());
  oneBtn.addEventListener('click', () => replaceOne());
  allBtn.addEventListener('click', () => replaceEvery());
  view.on('client', () => { if (open) hook(view.client); });
  view.on('page', () => { if (open) { current = -1; schedule(false); } });

  return {
    root,
    isOpen: () => open,
    open: openBar,
    close: closeBar,
    next: () => step(1),
    previous: () => step(-1),
    replace: replaceOne,
    replaceAll: replaceEvery,
    count: () => hits.length,
    onChange(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };
}
