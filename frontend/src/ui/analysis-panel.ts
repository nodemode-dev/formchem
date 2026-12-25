import { commandStateChanged } from '../app/commands-shell';
import { parseFormula } from '../canvas/find';
import { documentCounts, hillFormula, type FormulaCounts } from '../chem/formula';
import type { DocEvent } from '../engine/client-api';
import { isFragment, type Derived, type DerivedFragment, type FormChemDocument, type Fragment, type Id } from '../engine/model';
import { t } from '../i18n';
import { mountAnalysisName, type NameSection } from './analysis-name';
import { mountAnalysisProperties, type PropertiesSection } from './analysis-properties';
import { mountAnalysisSpectra, type SpectraSection } from './analysis-spectra';
import { setStatusFormula } from './status';
import { el, mountOnce, patchList, q, setAttr, setClass, setHidden, setText, setTitle, setValue } from './dom';
import { icon } from './icons';

export const ANALYSIS_OPEN_KEY = 'formchem.analysisOpen';

export type AnalysisRow = 'formula' | 'exact-mass' | 'molecular-weight' | 'mz' | 'elemental';

const ROWS: Array<[AnalysisRow, string]> = [
  ['formula', 'Formula'],
  ['exact-mass', 'Exact mass'],
  ['molecular-weight', 'Molecular weight'],
  ['mz', 'm/z'],
  ['elemental', 'Elemental analysis'],
];

const DASH = '–';
const EA_LIMIT = 0.4;

interface FoundSection {
  readonly root: HTMLElement;
  update(calc: Record<string, number> | null, formula: string): void;
}

const parsePercent = (s: string): number | null => {
  const v = Number(s.trim().replace(',', '.').replace(/%$/, ''));
  return s.trim() && Number.isFinite(v) ? v : null;
};

function mountFound(): FoundSection {
  const root = el(`<section class="fc-apx fc-ap-ea" hidden>
<div class="fc-apx-head"><span class="fc-apx-title"></span></div>
<dl class="fc-apx-rows"></dl>
<p class="fc-apx-note fc-note"></p>
</section>`);
  setText(q(root, '.fc-apx-title'), t('Elemental analysis: found'));
  setText(q(root, '.fc-apx-note'), t('Type the found percentages; a difference over 0.4 from the calculated value is flagged, the usual journal limit.'));
  const list = q(root, '.fc-apx-rows');
  const typed = new Map<string, Map<string, string>>();
  let formula = '';
  let calc: Record<string, number> = {};

  const paint = (row: HTMLElement, sym: string): void => {
    const c = calc[sym] ?? 0;
    const text = typed.get(formula)?.get(sym) ?? '';
    const input = q<HTMLInputElement>(row, 'input');
    setText(q(row, 'dt'), t(`${sym} calculated ${c.toFixed(2)}%`));
    setValue(input, text);
    setAttr(input, 'aria-label', t(`Found percentage of ${sym}`));
    const f = parsePercent(text);
    const diff = f === null ? null : f - c;
    setText(q(row, '.fc-ap-ea-diff'), diff === null ? DASH : `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}`);
    const bad = diff !== null && Math.abs(diff) > EA_LIMIT + 1e-9;
    setClass(row, 'is-fail', bad);
    setClass(row, 'is-pass', diff !== null && !bad);
    setTitle(row, diff === null ? '' : bad ? t(`Found differs from calculated by more than ${EA_LIMIT}`) : t(`Found is within ${EA_LIMIT} of calculated`));
  };

  const create = (sym: string): HTMLElement => {
    const row = el(`<div class="fc-apx-row"><dt translate="no"></dt><dd class="fc-apx-val"><input class="fc-input" type="text" inputmode="decimal" autocomplete="off" spellcheck="false"><span class="fc-ap-ea-diff" translate="no"></span></dd></div>`);
    const input = q<HTMLInputElement>(row, 'input');
    Object.assign(input.style, { width: '7ch', height: '24px', padding: '0 6px', textAlign: 'right', verticalAlign: 'baseline' });
    Object.assign(q(row, '.fc-ap-ea-diff').style, { display: 'inline-block', minWidth: '6ch', marginLeft: '8px' });
    input.addEventListener('input', () => {
      let m = typed.get(formula);
      if (!m) { m = new Map(); typed.set(formula, m); }
      m.set(sym, input.value);
      paint(row, sym);
    });
    paint(row, sym);
    return row;
  };

  return {
    root,
    update(next, nextFormula) {
      calc = next ?? {};
      formula = nextFormula;
      const symbols = Object.keys(calc);
      setHidden(root, !symbols.length);
      patchList(list, symbols, { key: (s) => s, create, update: (row, sym) => paint(row, sym) });
    },
  };
}

let eaFound: FoundSection | null = null;

let panel: HTMLElement | null = null;
let props: PropertiesSection | null = null;
let nameSection: NameSection | null = null;
let spectra: SpectraSection | null = null;
let open = false;
const listeners = new Set<(open: boolean) => void>();

function readOpen(): boolean {
  try { return localStorage.getItem(ANALYSIS_OPEN_KEY) === '1'; } catch { return false; }
}

function saveOpen(on: boolean): void {
  try { localStorage.setItem(ANALYSIS_OPEN_KEY, on ? '1' : '0'); } catch { return; }
}

function apply(): void {
  if (!panel) return;
  setClass(panel, 'is-open', open);
  const inner = q(panel, '.fc-ap');
  setAttr(inner, 'aria-hidden', open ? null : 'true');
  if (open) inner.removeAttribute('inert'); else inner.setAttribute('inert', '');
}

export function mountAnalysisPanel(host: HTMLElement): void {
  if (panel) return;
  const rows = ROWS.map(([key, label]) => `<div class="fc-ap-row" data-row="${key}"><dt>${t(label)}</dt><dd class="fc-ap-val" translate="no">${DASH}</dd></div>`).join('');
  mountOnce(host, `<div class="fc-ap">
<div class="fc-ap-head"><span class="fc-ap-title">${t('Analysis')}</span><button class="fc-icon-btn is-sm" type="button" data-cmd="toggle-analysis" title="${t('Close')}" aria-label="${t('Close')}">${icon('close', 14)}</button></div>
<div class="fc-ap-body">
<p class="fc-ap-empty">${t('Formula, masses and properties appear here when a structure is selected.')}</p>
<dl class="fc-ap-rows" hidden>${rows}</dl>
</div>
</div>`);
  panel = host;
  const ea = mountFound();
  eaFound = ea;
  nameSection = mountAnalysisName(q(host, '.fc-ap-body'));
  q(host, '.fc-ap-body').appendChild(ea.root);
  props = mountAnalysisProperties(q(host, '.fc-ap-body'));
  spectra = mountAnalysisSpectra(q(host, '.fc-ap-body'));
  open = readOpen();
  apply();
  requestAnimationFrame(() => requestAnimationFrame(() => host.classList.add('is-animated')));
}

export function isAnalysisOpen(): boolean { return open; }

export function setAnalysisOpen(on: boolean): void {
  if (on === open) return;
  open = on;
  saveOpen(on);
  apply();
  if (on) refreshSoon();
  for (const l of [...listeners]) l(on);
  commandStateChanged();
}

export function toggleAnalysis(): void { setAnalysisOpen(!open); }

export function onAnalysisToggle(fn: (open: boolean) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

interface AnalysisSource {
  readonly doc: FormChemDocument;
  readonly derived: Derived | null;
  readonly rev: number;
  on(fn: (e: DocEvent) => void): () => void;
}

let source: AnalysisSource | null = null;
let sourceOff: (() => void) | null = null;
let scope: Id[] | null = null;
let queued = false;

export function setAnalysisScope(fragmentIds: readonly Id[] | null): void {
  scope = fragmentIds ? [...fragmentIds] : null;
  refreshSoon();
}

export function setAnalysisSource(next: AnalysisSource | null): void {
  if (next === source) return;
  sourceOff?.();
  sourceOff = null;
  source = next;
  scope = null;
  if (next) sourceOff = next.on((e) => { if (e.type === 'tx' || e.type === 'reset' || e.type === 'derived') refreshSoon(); });
  refreshSoon();
}

function refreshSoon(): void {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; refreshAnalysis(); });
}

function pageFragments(doc: FormChemDocument): Fragment[] {
  const out: Fragment[] = [];
  const seen = new Set<Id>();
  const walk = (ids: readonly Id[]): void => {
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      const o = doc.objects[id];
      if (isFragment(o)) out.push(o);
      else if (o?.kind === 'group') walk(o.children);
    }
  };
  if (scope) walk(scope);
  else walk(doc.pages[0]?.order ?? []);
  return out.filter((f) => Object.keys(f.atoms).length > 0);
}

const fixed = (n: number | undefined, digits: number): string => (typeof n === 'number' && Number.isFinite(n) ? n.toFixed(digits) : '');

function engineCounts(f: DerivedFragment): FormulaCounts | null {
  const text = f.formula ?? '';
  const sign = /[+-]$/.exec(text)?.[0];
  const size = sign && f.mz ? Math.round((f.exact_mass ?? 0) / f.mz) : 0;
  if (sign && !size) return null;
  const counts = parseFormula(sign ? text.slice(0, -1 - (size > 1 ? String(size).length : 0)) : text);
  return counts && { counts, charge: sign === '-' ? -size : size };
}

function combinedCounts(frags: DerivedFragment[]): FormulaCounts | null {
  const out: FormulaCounts = { counts: {}, charge: 0 };
  for (const f of frags) {
    const one = engineCounts(f);
    if (!one) return null;
    for (const [el, n] of Object.entries(one.counts)) out.counts[el] = (out.counts[el] ?? 0) + n;
    out.charge += one.charge;
  }
  return out;
}

function combinedEa(frags: DerivedFragment[]): Record<string, number> {
  const mw = frags.reduce((s, f) => s + (f.mw ?? 0), 0);
  const ea: Record<string, number> = {};
  for (const f of frags) {
    const part = f.elemental_analysis ?? {};
    for (const [sym, pct] of Object.entries(part)) ea[sym] = (ea[sym] ?? 0) + (pct * (f.mw ?? 0)) / (mw || 1);
  }
  return ea;
}

function combinedAnalysis(frags: DerivedFragment[], formula: string, charge: number, ea: Record<string, number>): Partial<Record<AnalysisRow, string>> {
  const mw = frags.reduce((s, f) => s + (f.mw ?? 0), 0);
  const exact = frags.reduce((s, f) => s + (f.exact_mass ?? 0), 0);
  const mz = frags.length === 1 ? frags[0].mz : charge ? exact / Math.abs(charge) : undefined;
  return {
    formula,
    'exact-mass': fixed(exact, 4),
    'molecular-weight': fixed(mw, 2),
    mz: fixed(mz, 4),
    elemental: Object.entries(ea).map(([sym, pct]) => `${sym} ${pct.toFixed(2)}%`).join(', '),
  };
}

export function refreshAnalysis(): void {
  const s = source;
  const frags = s ? pageFragments(s.doc) : [];
  if (open) nameSection?.update(s?.doc ?? null, frags);
  const one = s && frags.length === 1 && s.derived && s.derived.rev === s.rev ? s.derived.fragments[frags[0].id] : undefined;
  if (open) props?.update(s?.doc ?? null, frags, one ? one.inchikey ?? '' : undefined);
  if (open) spectra?.update(s?.doc ?? null, frags);
  if (!s || !frags.length) {
    setAnalysis(null);
    eaFound?.update(null, '');
    setStatusFormula('');
    return;
  }
  const derived = s.derived && s.derived.rev === s.rev ? s.derived : null;
  const found = derived ? frags.map((f) => derived.fragments[f.id]) : [];
  const fresh = !!derived && found.every((d) => !!d);
  const counts = (fresh && combinedCounts(found)) || documentCounts(s.doc, frags.map((f) => f.id), fresh ? derived : null);
  if (!fresh) {
    if (panel) setHidden(q(panel, '.fc-ap-empty'), true);
    setStatusFormula(hillFormula(counts), true);
    return;
  }
  const polymer = found.length === 1 ? (found[0] as DerivedFragment & { polymer?: { formula?: string } }).polymer?.formula : undefined;
  const formula = polymer || (found.length === 1 && found[0].formula ? found[0].formula : hillFormula(counts));
  const ea = combinedEa(found);
  setAnalysis(combinedAnalysis(found, formula, counts.charge, ea));
  if (open) eaFound?.update(ea, formula);
  setStatusFormula(formula, false);
}

export function setAnalysis(values: Partial<Record<AnalysisRow, string>> | null): void {
  if (!panel) return;
  for (const [key] of ROWS) {
    const v = values?.[key];
    setText(q(panel, `.fc-ap-row[data-row="${key}"] .fc-ap-val`), v && v.trim() ? v : DASH);
  }
  setHidden(q(panel, '.fc-ap-empty'), !!values);
}
