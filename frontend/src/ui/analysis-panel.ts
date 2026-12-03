import { commandStateChanged } from '../app/commands-shell';
import { documentCounts, hillFormula } from '../chem/formula';
import type { DocEvent } from '../engine/client-api';
import { isFragment, type Derived, type DerivedFragment, type FormChemDocument, type Fragment, type Id } from '../engine/model';
import { t } from '../i18n';
import { mountAnalysisName, type NameSection } from './analysis-name';
import { mountAnalysisProperties, type PropertiesSection } from './analysis-properties';
import { setStatusFormula } from './status';
import { mountOnce, q, setAttr, setClass, setHidden, setText } from './dom';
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

let panel: HTMLElement | null = null;
let props: PropertiesSection | null = null;
let nameSection: NameSection | null = null;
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
  nameSection = mountAnalysisName(q(host, '.fc-ap-body'));
  props = mountAnalysisProperties(q(host, '.fc-ap-body'));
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

function combinedAnalysis(frags: DerivedFragment[], formula: string, charge: number): Partial<Record<AnalysisRow, string>> {
  const mw = frags.reduce((s, f) => s + (f.mw ?? 0), 0);
  const exact = frags.reduce((s, f) => s + (f.exact_mass ?? 0), 0);
  const mz = frags.length === 1 ? frags[0].mz : charge ? exact / Math.abs(charge) : undefined;
  const ea: Record<string, number> = {};
  for (const f of frags) {
    const part = f.elemental_analysis ?? {};
    for (const [el, pct] of Object.entries(part)) ea[el] = (ea[el] ?? 0) + (pct * (f.mw ?? 0)) / (mw || 1);
  }
  return {
    formula,
    'exact-mass': fixed(exact, 4),
    'molecular-weight': fixed(mw, 2),
    mz: fixed(mz, 4),
    elemental: Object.entries(ea).map(([el, pct]) => `${el} ${pct.toFixed(2)}%`).join(', '),
  };
}

export function refreshAnalysis(): void {
  const s = source;
  const frags = s ? pageFragments(s.doc) : [];
  if (open) nameSection?.update(s?.doc ?? null, frags);
  if (open) props?.update(s?.doc ?? null, frags);
  if (!s || !frags.length) {
    setAnalysis(null);
    setStatusFormula('');
    return;
  }
  const derived = s.derived && s.derived.rev === s.rev ? s.derived : null;
  const found = derived ? frags.map((f) => derived.fragments[f.id]) : [];
  const fresh = !!derived && found.every((d) => !!d);
  const counts = documentCounts(s.doc, frags.map((f) => f.id), fresh ? derived : null);
  if (!fresh) {
    if (panel) setHidden(q(panel, '.fc-ap-empty'), true);
    setStatusFormula(hillFormula(counts), true);
    return;
  }
  const formula = found.length === 1 && found[0].formula ? found[0].formula : hillFormula(counts);
  setAnalysis(combinedAnalysis(found, formula, counts.charge));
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
