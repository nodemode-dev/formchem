import '../styles/analysis-spectra.css';
import type { FormChemDocument, Fragment } from '../engine/model';
import { t } from '../i18n';
import { post } from '../io/api';
import { copyButtonHtml, copyText, flashCopied } from './dialogs';
import { el, patchList, pendingClass, q, qa, setAttr, setClass, setDisabled, setHidden, setText, setTitle } from './dom';
import { toast } from './toast';

const DEBOUNCE_MS = 200;
const DASH = '–';

type Mode = '1H' | '13C' | 'IR' | 'MS';

interface NmrSignal { id: string; shift: number; count: number; atoms: string[]; multiplicity?: string; j?: number[]; hydrogens_attached?: number; exchangeable?: boolean; range?: [number, number] | null; confidence?: string; label?: string }
interface NmrAnswer { nucleus: string; frequency: number; method: string; version: string; signals: NmrSignal[]; journal: string; warnings: Array<{ text?: string }> }
interface IrBand { group: string; assignment: string; low: number; high: number; intensity: string; broad: boolean; atoms: string[] }
interface IrAnswer { method: string; version: string; bands: IrBand[]; warnings: Array<{ text?: string }> }
interface MsIon { mz: number; formula: string; kind: string; rule: string; loss: string; atoms: string[] }
interface MsAnswer { method: string; version: string; ionisation: string; ions: MsIon[]; warnings: Array<{ text?: string }> }

interface Solvent { id: string; name: string; h: Array<[number, string, string]>; c: Array<[number, string]> }

export const SOLVENTS: readonly Solvent[] = [
  { id: 'cdcl3', name: 'CDCl3', h: [[7.26, 's', 'CHCl3'], [1.56, 's', 'H2O']], c: [[77.16, 't']] },
  { id: 'dmso', name: 'DMSO-d6', h: [[2.50, 'quint', 'DMSO-d5'], [3.33, 's', 'H2O']], c: [[39.52, 'sept']] },
  { id: 'cd3od', name: 'CD3OD', h: [[3.31, 'quint', 'CD2HOD'], [4.87, 's', 'HOD']], c: [[49.00, 'sept']] },
  { id: 'acetone', name: 'acetone-d6', h: [[2.05, 'quint', 'acetone-d5'], [2.84, 's', 'H2O']], c: [[29.84, 'sept'], [206.26, 's']] },
  { id: 'c6d6', name: 'C6D6', h: [[7.16, 's', 'C6D5H'], [0.40, 's', 'H2O']], c: [[128.06, 't']] },
  { id: 'cd3cn', name: 'CD3CN', h: [[1.94, 'quint', 'CD2HCN'], [2.13, 's', 'H2O']], c: [[1.32, 'sept'], [118.26, 's']] },
  { id: 'cd2cl2', name: 'CD2Cl2', h: [[5.32, 't', 'CDHCl2'], [1.52, 's', 'H2O']], c: [[53.84, 'quint']] },
  { id: 'd2o', name: 'D2O', h: [[4.79, 's', 'HDO']], c: [] },
];
const SOLVENT_SOURCE = 'Fulmer et al., Organometallics 2010, 29, 2176 (residual and water peaks at 298 K)';
const SOLVENT_KEY = 'formchem.nmrSolvent';

interface Row { key: string; cells: string[]; solvent: boolean; title: string }

const ionTitle = (i: MsIon): string => {
  const rule = t(i.rule);
  if (i.kind === 'molecular ion') return t(`molecular ion: ${rule}`);
  if (i.kind === 'neutral loss') return t(`neutral loss: ${rule}`);
  if (i.kind === 'rearrangement ion') return t(`rearrangement ion: ${rule}`);
  if (i.kind === 'fragment ion') return t(`fragment ion: ${rule}`);
  return `${i.kind}: ${rule}`;
};

export interface SpectraSection {
  readonly root: HTMLElement;
  update(doc: FormChemDocument | null, fragments: readonly Fragment[]): void;
  destroy(): void;
}

function dept(h: number | undefined): string {
  if (h === 3) return t('CH3 (up)');
  if (h === 2) return t('CH2 (down)');
  if (h === 1) return t('CH (up)');
  if (h === 0) return t('C (absent)');
  return '';
}

function jText(s: NmrSignal): string {
  return s.j?.length ? s.j.map((v) => v.toFixed(1)).join(', ') : '';
}

function readSolvent(): string {
  try { return localStorage.getItem(SOLVENT_KEY) ?? 'cdcl3'; } catch { return 'cdcl3'; }
}

export function mountAnalysisSpectra(host: HTMLElement): SpectraSection {
  const solvents = SOLVENTS.map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
  const root = el(`<section class="fc-apx fc-aps" aria-busy="false">
<div class="fc-apx-head"><span class="fc-apx-title"></span>${copyButtonHtml()}</div>
<div class="fc-aps-bar">
<div class="fc-aps-modes" role="tablist"><button type="button" role="tab" data-mode="1H">1H</button><button type="button" role="tab" data-mode="13C">13C</button><button type="button" role="tab" data-mode="IR">IR</button><button type="button" role="tab" data-mode="MS">MS</button></div>
<select class="fc-aps-solvent" translate="no">${solvents}</select>
</div>
<div class="fc-aps-scroll"><table class="fc-aps-table"><thead><tr><th></th><th></th><th></th><th></th></tr></thead><tbody></tbody></table><p class="fc-aps-empty fc-note"></p></div>
<p class="fc-aps-method fc-note"></p>
</section>`);
  setText(q(root, '.fc-apx-title'), t('Predicted spectra'));
  const tbody = q(root, '.fc-aps-table tbody');
  const heads = qa<HTMLElement>(root, '.fc-aps-table thead th');
  const empty = q(root, '.fc-aps-empty');
  const method = q(root, '.fc-aps-method');
  const solventSel = q<HTMLSelectElement>(root, '.fc-aps-solvent');
  const copyBtn = q<HTMLButtonElement>(root, '[data-copy]');
  setAttr(solventSel, 'aria-label', t('NMR solvent'));
  solventSel.value = readSolvent();
  host.appendChild(root);

  let mode: Mode = '1H';
  let frag: Fragment | null = null;
  let expansions: FormChemDocument['expansions'] | undefined;
  let fragKey = '';
  const cache = new Map<string, NmrAnswer | IrAnswer | MsAnswer>();
  let timer = 0;
  let ticket = 0;
  let pending: (() => void) | null = null;
  let journal = '';

  const solvent = (): Solvent => SOLVENTS.find((s) => s.id === solventSel.value) ?? SOLVENTS[0];

  const setHeads = (): void => {
    const names = mode === 'MS' ? [t('m/z'), t('Formula'), t('Rule'), t('Loss')]
      : mode === 'IR' ? [t('Range (cm-1)'), t('Intensity'), t('Assignment'), t('Group')]
      : mode === '13C' ? [t('Shift (ppm)'), t('DEPT-135'), t('Carbons'), t('Source')]
        : [t('Shift (ppm)'), t('Mult.'), t('J (Hz)'), t('H')];
    heads.forEach((h, i) => setText(h, names[i]));
    for (const b of qa<HTMLButtonElement>(root, '[data-mode]')) {
      setClass(b, 'is-on', b.dataset.mode === mode);
      setAttr(b, 'aria-selected', b.dataset.mode === mode ? 'true' : 'false');
    }
    setClass(solventSel, 'is-off', mode === 'IR' || mode === 'MS');
    setDisabled(solventSel, mode === 'IR' || mode === 'MS');
  };

  const paintRows = (rows: Row[]): void => {
    patchList(tbody, rows, {
      key: (r) => r.key,
      create: (r) => {
        const tr = document.createElement('tr');
        for (let i = 0; i < 4; i++) tr.appendChild(document.createElement('td'));
        fill(tr, r);
        return tr;
      },
      update: (tr, r) => fill(tr, r),
    });
  };

  const fill = (tr: HTMLElement, r: Row): void => {
    Array.from(tr.children).forEach((td, i) => setText(td, r.cells[i] ?? ''));
    setClass(tr, 'is-solvent', r.solvent);
    setTitle(tr, r.title);
  };

  const paint = (): void => {
    setHeads();
    const found = frag ? cache.get(`${fragKey}|${mode}`) : undefined;
    const rows: Row[] = [];
    journal = '';
    setTitle(method, '');
    if (found && mode === 'MS') {
      const ms = found as MsAnswer;
      for (const i of ms.ions) rows.push({ key: `m:${i.formula}`, cells: [i.mz.toFixed(4), i.formula, i.rule, i.loss], solvent: false, title: ionTitle(i) });
      journal = `MS (${ms.ionisation}, predicted, ${ms.method} ${ms.version}): m/z ${ms.ions.map((i) => `${i.mz.toFixed(4)} (${i.formula})`).join(', ')}`;
      setText(method, t(`Predicted with ${ms.method} ${ms.version}: indicative fragment ions, not measured data.`));
    } else if (found && mode !== 'IR') {
      const nmr = found as NmrAnswer;
      const sv = solvent();
      for (const s of nmr.signals) {
        const shift = s.range ? `${s.range[0].toFixed(1)}-${s.range[1].toFixed(1)}` : s.shift.toFixed(mode === '1H' ? 2 : 1);
        const cells = mode === '1H'
          ? [shift, s.exchangeable ? t('br s') : s.multiplicity ?? '', jText(s), `${s.count}H`]
          : [shift, dept(s.hydrogens_attached), String(s.count), s.confidence ?? ''];
        rows.push({ key: `s:${s.id}`, cells, solvent: false, title: s.label ?? '' });
      }
      const ref = mode === '1H' ? sv.h.map(([v, m, what]) => ({ v, cells: [v.toFixed(2), m, '', what] })) : sv.c.map(([v, m]) => ({ v, cells: [v.toFixed(2), m, '', sv.name] }));
      for (const r of ref) rows.push({ key: `v:${sv.id}:${r.v}`, cells: r.cells, solvent: true, title: t(`Residual solvent peak of ${sv.name}, not predicted: ${SOLVENT_SOURCE}`) });
      rows.sort((a, b) => parseFloat(b.cells[0]) - parseFloat(a.cells[0]));
      journal = nmr.journal.replace(/\((\d+) MHz, /, `($1 MHz, ${sv.name}, `);
      setText(method, t(`Predicted with ${nmr.method} ${nmr.version}; italic rows are reference solvent peaks (Fulmer 2010).`));
      setTitle(method, t(`Solvent residual and water peaks: ${SOLVENT_SOURCE}.`));
    } else if (found) {
      const ir = found as IrAnswer;
      for (const b of ir.bands) rows.push({ key: `b:${b.group}:${b.assignment}`, cells: [`${b.low}-${b.high}`, b.broad ? t(`${b.intensity}, broad`) : b.intensity, b.assignment, b.group], solvent: false, title: '' });
      journal = `IR (predicted, ${ir.method} ${ir.version}): ${ir.bands.map((b) => `${b.low}-${b.high} (${b.intensity[0]}${b.broad ? ', br' : ''}, ${b.assignment})`).join('; ')}`;
      setText(method, t(`Predicted with ${ir.method} ${ir.version}: indicative ranges, not a simulated spectrum.`));
    } else {
      setText(method, '');
    }
    paintRows(rows);
    const msg = !frag ? t('Select one structure to list its predicted NMR peaks and IR bands.') : !found ? DASH : rows.length ? '' : t('No bands or peaks were predicted for this structure.');
    setText(empty, msg);
    setHidden(empty, !msg);
    setDisabled(copyBtn, !journal);
  };

  const settle = (): void => {
    pending?.();
    pending = null;
    root.setAttribute('aria-busy', 'false');
  };

  const fetchNow = (): void => {
    if (!frag) { paint(); return; }
    const key = `${fragKey}|${mode}`;
    if (cache.has(key)) { paint(); return; }
    const mine = ++ticket;
    pending ??= pendingClass(root, 200, 250);
    root.setAttribute('aria-busy', 'true');
    const body: Record<string, unknown> = { fragment: frag, ...(expansions && Object.keys(expansions).length ? { expansions } : {}) };
    const req: Promise<NmrAnswer | IrAnswer | MsAnswer> = mode === 'IR' ? post<IrAnswer>('/api/chem/ir-bands', body)
      : mode === 'MS' ? post<MsAnswer>('/api/chem/ms-fragments', body)
        : post<NmrAnswer>('/api/nmr/predict', { ...body, nucleus: mode });
    req.then((ans) => {
      if (cache.size > 64) cache.clear();
      cache.set(key, ans);
      if (mine === ticket) { paint(); settle(); }
    }, (e: unknown) => {
      if (mine !== ticket) return;
      settle();
      setText(empty, t(`Could not predict: ${t(e instanceof Error ? e.message : String(e))}`));
      setHidden(empty, false);
    });
  };

  const schedule = (): void => {
    window.clearTimeout(timer);
    timer = window.setTimeout(fetchNow, DEBOUNCE_MS);
  };

  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]');
    if (b && b.dataset.mode !== mode) { mode = b.dataset.mode as Mode; paint(); schedule(); return; }
    const c = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-copy]');
    if (c && journal) void copyText(journal).then((ok) => flashCopied(c, ok, () => toast(t('The clipboard is not available.'), 'error')));
  });
  solventSel.addEventListener('change', () => {
    try { localStorage.setItem(SOLVENT_KEY, solventSel.value); } catch { void 0; }
    paint();
  });
  paint();

  return {
    root,
    update(doc, fragments) {
      const next = doc && fragments.length === 1 ? fragments[0] : null;
      const key = next ? JSON.stringify([next.atoms, next.bonds]) : '';
      if (key === fragKey && next === frag) return;
      frag = next;
      expansions = doc?.expansions;
      if (key !== fragKey) { fragKey = key; ticket++; settle(); }
      paint();
      schedule();
    },
    destroy() {
      window.clearTimeout(timer);
      root.remove();
    },
  };
}
