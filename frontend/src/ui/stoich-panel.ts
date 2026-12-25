import { commandStateChanged } from '../app/commands-shell';
import { computeStoich, findStep, fixed, parseAmount, reactionSteps, sig, stepFor, typedText, type StepEntry, type StepRef, type StoichResult, type StoichRow } from '../chem/stoich';
import { componentEdit, stepEdit, stoichTableOps, windowTable, type ComponentField, type StepField } from '../chem/stoich-ops';
import type { DocEvent } from '../engine/client-api';
import type { Derived, FormChemDocument, Id } from '../engine/model';
import { apply as applyOp, type Op } from '../engine/ops';
import { saveFile } from '../app/save-file';
import { copyText } from './dialogs';
import { reactionsApi } from '../engine/reactions-api';
import { t } from '../i18n';
import { get } from '../io/api';
import { el, escapeHtml, patchList, q, qa, setAttr, setClass, setDisabled, setHidden, setHtml, setText, setTitle, setValue } from './dom';
import { icon } from './icons';
import { toast } from './toast';

export const STOICH_OPEN_KEY = 'formchem.stoichOpen';

const DASH = '–';
const ENGINE_DELAY_MS = 400;

type Col = { key: ComponentField | 'role' | 'mmol'; label: string; unit?: string; input: boolean; product: boolean };

const COLS: Col[] = [
  { key: 'label', label: 'Component', input: true, product: true },
  { key: 'role', label: 'Role', input: false, product: true },
  { key: 'mw', label: 'MW', unit: 'g/mol', input: true, product: true },
  { key: 'equiv', label: 'Equiv', input: true, product: false },
  { key: 'mass_mg', label: 'Mass', unit: 'mg', input: true, product: false },
  { key: 'volume_ml', label: 'Volume', unit: 'mL', input: true, product: false },
  { key: 'density_g_ml', label: 'Density', unit: 'g/mL', input: true, product: false },
  { key: 'conc_m', label: 'Conc', unit: 'M', input: true, product: false },
  { key: 'purity_pct', label: 'Purity', unit: '%', input: true, product: false },
  { key: 'mmol', label: 'mmol', input: false, product: true },
];

const ROLE_LABEL: Record<StoichRow['role'], string> = { reactant: 'Reactant', agent: 'Reagent', product: 'Product' };
const NUMERIC = new Set<string>(['mw', 'equiv', 'mass_mg', 'volume_ml', 'density_g_ml', 'conc_m', 'purity_pct']);

export interface StoichSource {
  readonly id: Id;
  readonly doc: FormChemDocument;
  readonly derived: Derived | null;
  readonly rev: number;
  on(fn: (e: DocEvent) => void): () => void;
  commit(label: string, ops: Op[], opts?: { coalesce?: string }): unknown;
}

let panel: HTMLElement | null = null;
let open = false;
const listeners = new Set<(open: boolean) => void>();
let source: StoichSource | null = null;
let sourceOff: (() => void) | null = null;
let scope: Id[] | null = null;
let scopePage: Id | null = null;
let pinned: StepRef | null = null;
let shown: { entry: StepEntry; result: StoichResult } | null = null;
let queued = false;

let engineMw: Record<Id, number> = {};
let engineKey = '';
let engineTimer: number | undefined;
let engineMissing = false;

function readOpen(): boolean {
  try { return localStorage.getItem(STOICH_OPEN_KEY) === '1'; } catch { return false; }
}

function saveOpen(on: boolean): void {
  try { localStorage.setItem(STOICH_OPEN_KEY, on ? '1' : '0'); } catch { return; }
}

function apply(): void {
  if (!panel) return;
  setClass(panel, 'is-open', open);
  const inner = q(panel, '.fc-sp');
  setAttr(inner, 'aria-hidden', open ? null : 'true');
  if (open) inner.removeAttribute('inert'); else inner.setAttribute('inert', '');
}

const head = (c: Col): string => `<th scope="col" class="fc-sp-c-${c.key}">${escapeHtml(t(c.label))}${c.unit ? ` <span class="fc-sp-unit" translate="no">${escapeHtml(c.unit)}</span>` : ''}</th>`;

function markup(): string {
  return `<div class="fc-sp" role="region" aria-label="${escapeHtml(t('Stoichiometry'))}">
<div class="fc-sp-head">
<span class="fc-sp-title">${escapeHtml(t('Stoichiometry'))}</span>
<select class="fc-sp-step" data-sp="step" aria-label="${escapeHtml(t('Reaction step'))}"></select>
<span class="fc-sp-spacer"></span>
<button class="fc-icon-btn is-sm" type="button" data-sp="copy" disabled title="${escapeHtml(t('Copy the grid as tab-separated text'))}" aria-label="${escapeHtml(t('Copy the grid as tab-separated text'))}">${icon('copy', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-sp="csv" disabled title="${escapeHtml(t('Export the grid as a CSV file'))}" aria-label="${escapeHtml(t('Export the grid as a CSV file'))}">${icon('download', 14)}</button>
<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-sp="table" disabled title="${escapeHtml(t('Insert the grid into the drawing as a table under the reaction'))}">${icon('table', 14)}<span>${escapeHtml(t('Insert as table'))}</span></button>
<button class="fc-icon-btn is-sm" type="button" data-sp="close" title="${escapeHtml(t('Close'))}" aria-label="${escapeHtml(t('Close'))}">${icon('close', 14)}</button>
</div>
<div class="fc-sp-body">
<p class="fc-sp-empty">${escapeHtml(t('Draw a reaction arrow with reactants and products, then type amounts here.'))}</p>
<div class="fc-sp-scroll">
<table class="fc-sp-grid">
<colgroup>${COLS.map((c) => `<col class="fc-sp-col-${c.key}">`).join('')}</colgroup>
<thead><tr>${COLS.map(head).join('')}</tr></thead>
<tbody></tbody>
</table>
</div>
</div>
<div class="fc-sp-foot">
<label class="fc-sp-field"><span>${escapeHtml(t('Scale'))} <span class="fc-sp-unit" translate="no">mmol</span></span><input class="fc-sp-in" data-step="scale_mmol" inputmode="decimal" autocomplete="off" spellcheck="false"></label>
<label class="fc-sp-field"><span>${escapeHtml(t('Limiting reagent'))}</span><select class="fc-sp-sel" data-step="limiting"></select></label>
<label class="fc-sp-field"><span>${escapeHtml(t('Product'))}</span><select class="fc-sp-sel" data-step="product"></select></label>
<label class="fc-sp-field"><span>${escapeHtml(t('Isolated'))} <span class="fc-sp-unit" translate="no">mg</span></span><input class="fc-sp-in" data-step="isolated_mg" inputmode="decimal" autocomplete="off" spellcheck="false"></label>
<span class="fc-sp-stat"><span>${escapeHtml(t('Theoretical yield'))}</span><b data-out="theo" translate="no">${DASH}</b></span>
<span class="fc-sp-stat"><span>${escapeHtml(t('Yield'))}</span><b data-out="yield" translate="no">${DASH}</b></span>
</div>
</div>`;
}

export function mountStoichPanel(host: HTMLElement): HTMLElement {
  if (panel) return panel;
  const section = el(`<section class="fc-stoich" aria-label="${escapeHtml(t('Stoichiometry'))}">${markup()}</section>`);
  host.appendChild(section);
  panel = section;
  open = readOpen();
  wire(section);
  apply();
  refreshSoon();
  requestAnimationFrame(() => requestAnimationFrame(() => section.classList.add('is-animated')));
  return section;
}

export function isStoichOpen(): boolean { return open; }

export function setStoichOpen(on: boolean): void {
  if (on === open) return;
  open = on;
  saveOpen(on);
  apply();
  if (on) refreshSoon();
  for (const l of [...listeners]) l(on);
  commandStateChanged();
}

export function toggleStoich(): void { setStoichOpen(!open); }

export function onStoichToggle(fn: (open: boolean) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function setStoichSource(next: StoichSource | null): void {
  if (next === source) return;
  sourceOff?.();
  sourceOff = null;
  source = next;
  scope = null;
  pinned = null;
  engineMw = {};
  engineKey = '';
  if (next) {
    sourceOff = next.on((e) => { if (e.type === 'tx' || e.type === 'reset' || e.type === 'derived') refreshSoon(); });
    loadDensities();
  }
  refreshSoon();
}

export function setStoichScope(objectIds: readonly Id[] | null, pageId: Id | null = null): void {
  scope = objectIds && objectIds.length ? [...objectIds] : null;
  scopePage = pageId;
  if (scope && source) {
    const hit = stepFor(source.doc, scope, pageId);
    const want = new Set(scope);
    if (hit && (want.has(hit.step.arrow) || [...hit.step.reactants, ...hit.step.products, ...hit.step.agents].some((id) => want.has(id)))) pinned = null;
  }
  refreshSoon();
}

export function currentStoichStep(): StepRef | null { return shown?.entry.ref ?? null; }

function refreshSoon(): void {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; refreshStoich(); });
}

function sameRef(a: StepRef | null, b: StepRef | null): boolean {
  return !!a && !!b && a.page === b.page && a.reaction === b.reaction && a.step === b.step;
}

function resolveEntry(doc: FormChemDocument): StepEntry | null {
  if (pinned) {
    const step = findStep(doc, pinned);
    if (step) return reactionSteps(doc).find((e) => sameRef(e.ref, pinned)) ?? null;
    pinned = null;
  }
  return stepFor(doc, scope, scopePage);
}

export function refreshStoich(): void {
  if (!panel) return;
  const s = source;
  const entry = s && open ? resolveEntry(s.doc) : null;
  if (!s || !entry) {
    shown = null;
    render(null, s ? reactionSteps(s.doc) : []);
    return;
  }
  const derived = s.derived && s.derived.rev === s.rev ? s.derived : null;
  const result = computeStoich(s.doc, entry.step, derived, engineMw);
  shown = { entry, result };
  render(shown, reactionSteps(s.doc));
  reconcileSoon(s, entry, result);
}

function stepLabel(e: StepEntry, all: StepEntry[]): string {
  const multi = new Set(all.map((x) => x.ref.reaction)).size > 1;
  return multi ? `${t('Reaction')} ${e.reactionIndex + 1}, ${t('step')} ${e.index + 1}` : `${t('Step')} ${e.index + 1}`;
}

function renderSteps(all: StepEntry[], current: StepEntry | null): void {
  const sel = q<HTMLSelectElement>(panel as HTMLElement, '[data-sp="step"]');
  const key = all.map((e) => `${e.ref.page}/${e.ref.reaction}/${e.ref.step}`).join('|');
  setHtml(sel, all.map((e) => `<option value="${escapeHtml(`${e.ref.page}/${e.ref.reaction}/${e.ref.step}`)}">${escapeHtml(stepLabel(e, all))}</option>`).join(''), key);
  setValue(sel, current ? `${current.ref.page}/${current.ref.reaction}/${current.ref.step}` : '');
  setHidden(sel, all.length < 2);
}

function rowNode(row: StoichRow): HTMLElement {
  const cells = COLS.map((c) => {
    if (c.key === 'role') return '<td class="fc-sp-c-role"><span class="fc-sp-role"></span></td>';
    if (c.key === 'mmol') return '<td class="fc-sp-c-mmol"><output class="fc-sp-out" translate="no"></output></td>';
    const mode = NUMERIC.has(c.key) ? ' inputmode="decimal"' : '';
    return `<td class="fc-sp-c-${c.key}"><input class="fc-sp-in" data-f="${c.key}"${mode} autocomplete="off" spellcheck="false" aria-label="${escapeHtml(t(c.label))}"></td>`;
  }).join('');
  const tr = el<HTMLTableRowElement>(`<table><tbody><tr class="fc-sp-row">${cells}</tr></tbody></table>`).querySelector('tr') as HTMLElement;
  updateRow(tr, row);
  return tr;
}

interface DensityEntry { name: string; density: number }
interface DensityTable { version: string; source: string; byKey: Record<string, DensityEntry> }
let densities: DensityTable | null = null;
let densityAsked = false;

function loadDensities(): void {
  if (densityAsked) return;
  densityAsked = true;
  get<{ version: string; source: string; by_inchikey: Record<string, DensityEntry> }>('/api/chem/densities').then((raw) => {
    densities = { version: raw.version, source: raw.source, byKey: raw.by_inchikey ?? {} };
    refreshSoon();
  }).catch(() => { densities = null; });
}

function tableDensity(id: Id): DensityEntry | null {
  const s = source;
  if (!densities || !s) return null;
  const key = s.derived?.fragments[id]?.inchikey;
  return key ? densities.byKey[key] ?? null : null;
}

function typedOf(row: StoichRow, key: ComponentField): string {
  const v = (row.typed as Record<string, unknown>)[key];
  if (key === 'label') return typeof v === 'string' ? v : '';
  return typedText(typeof v === 'number' ? v : undefined);
}

function computedOf(row: StoichRow, key: ComponentField): string {
  switch (key) {
    case 'label': return row.name;
    case 'mw': return fixed(row.mw, 2);
    case 'equiv': return sig(row.equiv, 3);
    case 'mass_mg': return sig(row.massMg, 3);
    case 'volume_ml': return sig(row.volumeMl, 3);
    case 'density_g_ml': {
      const found = row.role === 'product' ? null : tableDensity(row.id);
      return found ? sig(found.density, 3) : '';
    }
    case 'conc_m': return '';
    case 'purity_pct': return row.role === 'product' ? '' : '100';
  }
}

function updateRow(tr: HTMLElement, row: StoichRow): void {
  setClass(tr, 'is-limiting', row.limiting);
  setClass(tr, 'is-product', row.role === 'product');
  setAttr(tr, 'data-role', row.role);
  setText(tr.querySelector('.fc-sp-role'), t(ROLE_LABEL[row.role]) + (row.limiting ? ` · ${t('limiting')}` : ''));
  setText(tr.querySelector('.fc-sp-out'), sig(row.mmol, 3) || DASH);
  for (const input of qa<HTMLInputElement>(tr, 'input[data-f]')) {
    const key = input.dataset.f as ComponentField;
    const col = COLS.find((c) => c.key === key);
    const locked = row.role === 'product' && !col?.product;
    setDisabled(input, locked);
    setValue(input, locked ? '' : typedOf(row, key));
    setAttr(input, 'placeholder', computedOf(row, key) || (locked ? '' : DASH));
    const source = (key === 'mass_mg' && row.source === 'mass') || (key === 'volume_ml' && row.source === 'volume') || (key === 'equiv' && row.source === 'equiv');
    setClass(input, 'is-source', source);
    setClass(input, 'is-typed', !!typedOf(row, key));
  }
  const name = tr.querySelector<HTMLInputElement>('input[data-f="label"]');
  if (name) setTitle(name, row.formula ? `${row.name} (${row.formula})` : row.name);
  const dens = tr.querySelector<HTMLInputElement>('input[data-f="density_g_ml"]');
  const found = row.role === 'product' ? null : tableDensity(row.id);
  if (dens) setTitle(dens, found && densities && !typedOf(row, 'density_g_ml') ? t(`Density of ${found.name} from the built-in table ${densities.version}; it is filled in when you enter an amount.`) : '');
}

function renderOptions(sel: HTMLSelectElement, items: { id: Id; label: string }[], value: string, auto: string | null): void {
  const opts = [...(auto !== null ? [{ id: '', label: auto }] : []), ...items];
  setHtml(sel, opts.map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.label)}</option>`).join(''), opts.map((o) => `${o.id}:${o.label}`).join('|'));
  setValue(sel, value);
  setDisabled(sel, items.length === 0);
}

function render(view: { entry: StepEntry; result: StoichResult } | null, all: StepEntry[]): void {
  const root = panel as HTMLElement;
  renderSteps(all, view?.entry ?? null);
  const body = q(root, '.fc-sp-grid tbody');
  const rows = view?.result.rows ?? [];
  patchList(body, rows, { key: (r) => r.id, create: rowNode, update: updateRow });
  setHidden(q(root, '.fc-sp-empty'), rows.length > 0);
  setClass(root, 'is-empty', rows.length === 0);
  setDisabled(q<HTMLButtonElement>(root, '[data-sp="table"]'), rows.length === 0);
  setDisabled(q<HTMLButtonElement>(root, '[data-sp="copy"]'), rows.length === 0);
  setDisabled(q<HTMLButtonElement>(root, '[data-sp="csv"]'), rows.length === 0);
  const r = view?.result;
  const data = view?.entry.step.stoich;
  const scale = q<HTMLInputElement>(root, '[data-step="scale_mmol"]');
  setValue(scale, typedText(data?.scale_mmol));
  setAttr(scale, 'placeholder', sig(r?.refMmol, 3) || DASH);
  setDisabled(scale, !r);
  const isolated = q<HTMLInputElement>(root, '[data-step="isolated_mg"]');
  setValue(isolated, typedText(data?.isolated_mg));
  setAttr(isolated, 'placeholder', DASH);
  setDisabled(isolated, !r?.product);
  const inputsOf = rows.filter((x) => x.role !== 'product');
  const autoName = r?.limitingAuto && r.limiting ? rows.find((x) => x.id === r.limiting)?.name : null;
  renderOptions(q<HTMLSelectElement>(root, '[data-step="limiting"]'), inputsOf.map((x) => ({ id: x.id, label: x.name })), data?.limiting ?? '', autoName ? `${t('Auto')} (${autoName})` : t('Auto'));
  renderOptions(q<HTMLSelectElement>(root, '[data-step="product"]'), rows.filter((x) => x.role === 'product').map((x) => ({ id: x.id, label: x.name })), data?.product ?? r?.product ?? '', null);
  setText(root.querySelector('[data-out="theo"]'), r?.theoMg !== null && r?.theoMg !== undefined ? `${sig(r.theoMg, 3)} mg · ${sig(r.theoMmol, 3)} mmol` : DASH);
  setText(root.querySelector('[data-out="yield"]'), r?.yieldPct !== null && r?.yieldPct !== undefined ? `${fixed(r.yieldPct, 1)} %` : DASH);
}

function commit(ops: Op[], label: string): void {
  if (!source || !ops.length) return;
  source.commit(label, ops);
}

function commitCell(input: HTMLInputElement): void {
  const tr = input.closest<HTMLElement>('tr[data-key]');
  const view = shown;
  if (!tr || !view || !source) return;
  const comp = tr.dataset.key as Id;
  const key = input.dataset.f as ComponentField;
  const row = view.result.rows.find((r) => r.id === comp);
  if (!row) return;
  let value: number | string | null;
  if (key === 'label') value = input.value.trim() || null;
  else {
    const parsed = parseAmount(input.value);
    if (parsed === undefined || (key === 'purity_pct' && parsed !== null && (parsed <= 0 || parsed > 100))) { input.value = typedOf(row, key); return; }
    value = parsed === 0 && key !== 'equiv' ? null : parsed;
  }
  const ops = componentEdit(source.doc, view.entry.ref, comp, key, value);
  const found = row.role === 'product' ? null : tableDensity(comp);
  if (ops.length && found && value !== null && (key === 'mass_mg' || key === 'volume_ml' || key === 'equiv') && !typedOf(row, 'density_g_ml') && !typedOf(row, 'conc_m')) {
    const after = ops.reduce((d, op) => applyOp(d, op), source.doc);
    ops.push(...componentEdit(after, view.entry.ref, comp, 'density_g_ml', found.density));
  }
  const scaleSet = view.entry.step.stoich?.scale_mmol !== undefined;
  if (ops.length && row.id === view.result.basis && scaleSet && value !== null && (key === 'mass_mg' || key === 'volume_ml')) ops.push(...stepEdit(source.doc, view.entry.ref, 'scale_mmol', null));
  commit(ops, t('Edit Stoichiometry'));
}

function commitStep(control: HTMLInputElement | HTMLSelectElement): void {
  const view = shown;
  if (!view || !source) return;
  const field = control.dataset.step as StepField;
  let value: number | string | null;
  if (control instanceof HTMLSelectElement) value = control.value || null;
  else {
    const parsed = parseAmount(control.value);
    if (parsed === undefined) { control.value = typedText((view.entry.step.stoich as Record<string, number> | undefined)?.[field]); return; }
    value = parsed === 0 && field === 'scale_mmol' ? null : parsed;
  }
  commit(stepEdit(source.doc, view.entry.ref, field, value, { limiting: view.result.basis }), t('Edit Stoichiometry'));
}

function wire(root: HTMLElement): void {
  root.addEventListener('change', (e) => {
    const target = e.target as HTMLElement;
    if (target instanceof HTMLInputElement && target.dataset.f) commitCell(target);
    else if ((target instanceof HTMLInputElement || target instanceof HTMLSelectElement) && target.dataset.step) commitStep(target);
    else if (target instanceof HTMLSelectElement && target.dataset.sp === 'step') {
      const [page, reaction, step] = target.value.split('/');
      pinned = page && reaction && step ? { page, reaction, step } : null;
      refreshSoon();
    }
  });
  root.addEventListener('keydown', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    e.stopPropagation();
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); target.blur(); }
    else if (e.key === 'Escape') {
      e.preventDefault();
      const tr = target.closest<HTMLElement>('tr[data-key]');
      const row = tr ? shown?.result.rows.find((r) => r.id === tr.dataset.key) : undefined;
      if (row && target.dataset.f) target.value = typedOf(row, target.dataset.f as ComponentField);
      else if (target.dataset.step) target.value = typedText((shown?.entry.step.stoich as Record<string, number> | undefined)?.[target.dataset.step]);
      target.blur();
    }
  });
  root.addEventListener('focusout', () => { queueMicrotask(() => { if (!root.contains(document.activeElement)) refreshSoon(); }); });
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-sp]');
    if (!b || b.disabled) return;
    if (b.dataset.sp === 'close') setStoichOpen(false);
    else if (b.dataset.sp === 'table') insertStoichTable();
    else if (b.dataset.sp === 'copy') void copyGrid();
    else if (b.dataset.sp === 'csv') void exportGridCsv();
  });
}

export function stoichGrid(): string[][] | null {
  const view = shown;
  if (!view) return null;
  const r = view.result;
  const head = [t('Component'), t('Formula'), t('Role'), 'MW (g/mol)', t('Equiv'), 'mmol', `${t('Mass')} (mg)`, `${t('Volume')} (mL)`, `${t('Density')} (g/mL)`, `${t('Purity')} (%)`, t('Limiting'), `${t('Yield')} (%)`];
  const body = r.rows.map((row) => {
    const typed = row.typed as Record<string, unknown>;
    const dens = typeof typed.density_g_ml === 'number' ? typed.density_g_ml : null;
    const purity = typeof typed.purity_pct === 'number' ? typed.purity_pct : row.role === 'product' ? null : 100;
    const isTarget = row.role === 'product' && row.id === r.product;
    return [
      row.name,
      row.formula ?? '',
      t(ROLE_LABEL[row.role]),
      fixed(row.mw, 2),
      row.role === 'product' ? '' : sig(row.equiv, 3),
      sig(row.mmol, 3),
      sig(row.massMg, 3),
      row.role === 'product' ? '' : sig(row.volumeMl, 3),
      dens === null ? '' : sig(dens, 3),
      purity === null ? '' : String(purity),
      row.limiting ? t('yes') : '',
      isTarget && r.yieldPct !== null && r.yieldPct !== undefined ? fixed(r.yieldPct, 1) : '',
    ];
  });
  return [head, ...body];
}

const csvCell = (s: string): string => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

async function copyGrid(): Promise<void> {
  const grid = stoichGrid();
  if (!grid) return;
  const ok = await copyText(grid.map((line) => line.map((c) => c.replace(/[\t\n\r]+/g, ' ')).join('\t')).join('\n') + '\n');
  toast(ok ? t('Copied the stoichiometry grid as text.') : t('The clipboard is not available.'), ok ? 'info' : 'error');
}

async function exportGridCsv(): Promise<void> {
  const grid = stoichGrid();
  if (!grid || !source) return;
  const title = (source.doc.title || 'reaction').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'reaction';
  const done = await saveFile({ name: `${title} stoichiometry.csv`, mime: 'text/csv', data: grid.map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n', kind: 'CSV' });
  if (done.saved) toast(t(`Exported the grid to ${done.path ?? done.name}`));
}

export function insertStoichTable(): Id | null {
  const s = source;
  if (!s) return null;
  const entry = shown?.entry ?? resolveEntry(s.doc);
  if (!entry) return null;
  const bound = Object.values(s.doc.objects).find((o) => o.kind === 'table' && o.stoich?.reaction === entry.ref.reaction && o.stoich.step === entry.ref.step);
  const table = bound?.kind === 'table' ? bound : undefined;
  if (table && !windowTable(table)) {
    void reactionsApi.stoichTable(s.id, entry.ref).catch((e: unknown) => toast(`${t('Could not refresh the stoichiometry table')}: ${t(e instanceof Error ? e.message : String(e))}`, 'error'));
    return table.id;
  }
  const derived = s.derived && s.derived.rev === s.rev ? s.derived : null;
  const result = shown?.entry === entry ? shown.result : computeStoich(s.doc, entry.step, derived, engineMw);
  const built = stoichTableOps(s.doc, entry.ref, result, {
    header: [t('Component'), t('Role'), 'MW', t('Equiv'), 'mmol', `${t('Mass')} (mg)`, `${t('Volume')} (mL)`],
    roles: { reactant: t(ROLE_LABEL.reactant), agent: t(ROLE_LABEL.agent), product: t(ROLE_LABEL.product) },
    theoretical: t('Theoretical yield'),
    isolated: t('Isolated'),
  }, table);
  if (!built) return null;
  if (!built.ops.length) return built.id;
  return s.commit(table ? t('Edit Stoichiometry') : t('Insert Stoichiometry Table'), built.ops) ? built.id : null;
}

function engineUrl(docId: Id, ref: StepRef): string {
  return `/api/documents/${encodeURIComponent(docId)}/reactions/${encodeURIComponent(ref.reaction)}/steps/${encodeURIComponent(ref.step)}/stoich`;
}

function engineWeights(raw: unknown): Record<Id, number> {
  const out: Record<Id, number> = {};
  const comps = (raw as { components?: unknown; rows?: unknown } | null)?.components ?? (raw as { rows?: unknown } | null)?.rows;
  const take = (id: unknown, rec: unknown): void => {
    const mw = (rec as { mw?: unknown } | null)?.mw;
    if (typeof id === 'string' && typeof mw === 'number' && Number.isFinite(mw) && mw > 0) out[id] = mw;
  };
  if (Array.isArray(comps)) for (const c of comps) take((c as { id?: unknown; object?: unknown })?.id ?? (c as { object?: unknown })?.object, c);
  else if (comps && typeof comps === 'object') for (const [id, c] of Object.entries(comps)) take(id, c);
  return out;
}

function reconcileSoon(s: StoichSource, entry: StepEntry, result: StoichResult): void {
  if (engineMissing) return;
  const unsure = result.rows.some((r) => r.mwFrom !== 'typed' && r.mwFrom !== 'engine');
  const key = `${s.id}@${s.rev}/${entry.ref.reaction}/${entry.ref.step}`;
  if (!unsure || key === engineKey) return;
  engineKey = key;
  window.clearTimeout(engineTimer);
  engineTimer = window.setTimeout(() => {
    get<unknown>(engineUrl(s.id, entry.ref)).then((raw) => {
      if (source !== s || engineKey !== key) return;
      const found = engineWeights(raw);
      if (!Object.keys(found).length) return;
      engineMw = { ...engineMw, ...found };
      refreshSoon();
    }).catch((e: unknown) => {
      const status = (e as { status?: number })?.status;
      if (status === 405 || (status === 404 && (e as Error).message === 'Not Found')) engineMissing = true;
    });
  }, ENGINE_DELAY_MS);
}
