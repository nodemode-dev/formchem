import { commandStateChanged } from '../app/commands-shell';
import { t } from '../i18n';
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
<dl class="fc-ap-rows">${rows}</dl>
</div>
</div>`);
  panel = host;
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
  for (const l of [...listeners]) l(on);
  commandStateChanged();
}

export function toggleAnalysis(): void { setAnalysisOpen(!open); }

export function onAnalysisToggle(fn: (open: boolean) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function setAnalysis(values: Partial<Record<AnalysisRow, string>> | null): void {
  if (!panel) return;
  for (const [key] of ROWS) {
    const v = values?.[key];
    setText(q(panel, `.fc-ap-row[data-row="${key}"] .fc-ap-val`), v && v.trim() ? v : DASH);
  }
  setHidden(q(panel, '.fc-ap-empty'), !!values);
}
