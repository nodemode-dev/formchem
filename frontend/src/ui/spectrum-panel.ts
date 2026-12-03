import { commandStateChanged } from '../app/commands-shell';
import { atomsOfSelection } from '../canvas/tools/common';
import { OBJECT_OPEN_EVENT, type ObjectOpenDetail } from '../canvas/tools/select';
import { fmt, inflate, type Box } from '../canvas/render/geom';
import { formatX, fullX, hasYAxis, vx, vy, type PlotFrame, type Range } from '../canvas/render/spectrum-axes';
import { OVERLAY_COLOURS, spectrumPlot, type PlotMark, type PlotPaint } from '../canvas/render/spectrum';
import { spectrumCache } from '../canvas/render/spectrum-data';
import { focusForMark, spectrumLinks } from '../canvas/spectrum-links';
import { patchChildren, specKey, svgEl, type NodeSpec } from '../canvas/render/svg';
import type { CanvasView } from '../canvas/view';
import { addPeakOps, findMark, linkOps, markLabel, removeMarkOps, spectrumOf, viewOps, yModeOps, type AnyMark } from '../chem/spectrum-ops';
import { commands } from '../commands/registry';
import type { DocumentClient } from '../engine/client-api';
import type { Id, SpectrumObject } from '../engine/model';
import { spectraApi, type SpectrumData, type YMode } from '../engine/spectra-api';
import { t } from '../i18n';
import { el, escapeHtml, patchList, q, qa, setAttr, setClass, setDisabled, setHidden, setText, setTitle, setValue } from './dom';
import { icon } from './icons';
import { toast } from './toast';

export type PlotMode = 'pan' | 'box' | 'pick' | 'peak' | 'integrate';

interface Gesture { kind: 'pan' | 'band'; x0: number; from: number; to: number; moved: boolean; pointer: number }

const MODES: Array<[PlotMode, string, string]> = [
  ['pan', 'hand', 'Pan and zoom: drag to pan, wheel to zoom, Shift-drag to zoom to a range'],
  ['box', 'boxZoom', 'Zoom to a range: drag across the plot'],
  ['pick', 'peakPick', 'Pick peaks: drag across a range'],
  ['peak', 'add', 'Add or remove a peak: click near a peak'],
  ['integrate', 'integral', 'Integrate: drag across a range'],
];

const DASH = '–';
const PEAK_SNAP_PX = 8;
const IDLE_MS = 160;

let section: HTMLElement | null = null;
let view: CanvasView | null = null;
let open = false;
let target: Id | null = null;
let client: DocumentClient | null = null;
let clientOff: (() => void) | null = null;
let mode: PlotMode = 'pan';
let range: Range | null = null;
let size = { w: 0, h: 0 };
let gesture: Gesture | null = null;
let idleTimer: number | undefined;
let gestureActive = false;
let lastFrame: PlotFrame | null = null;
let lastMarks: PlotMark[] = [];
let lastData: SpectrumData | null = null;
let selected: Id | null = null;
let linking: { mark: Id; frag: Id | null; atoms: Id[] } | null = null;
let plotKey = '';
let markKey = '';
let queued = false;
const listeners = new Set<(open: boolean) => void>();

const svgParts: { svg: SVGSVGElement | null; plot: SVGGElement | null; marks: SVGGElement | null; band: SVGRectElement | null } = { svg: null, plot: null, marks: null, band: null };

const obj = (): SpectrumObject | null => (client ? spectrumOf(client.doc, target) : null);

function markup(): string {
  const modeBtns = MODES.map(([m, ic, tip]) => `<button class="fc-icon-btn is-sm fc-spv-mode" type="button" data-mode="${m}" aria-pressed="false" title="${escapeHtml(t(tip))}" aria-label="${escapeHtml(t(tip))}">${icon(ic, 15)}</button>`).join('');
  return `<div class="fc-spv-in" role="region" aria-label="${escapeHtml(t('Spectrum'))}">
<div class="fc-spv-head"><span class="fc-spv-title">${escapeHtml(t('Spectrum'))}</span><span class="fc-spv-name" translate="no"></span><button class="fc-icon-btn is-sm" type="button" data-spv="close" title="${escapeHtml(t('Close'))}" aria-label="${escapeHtml(t('Close'))}">${icon('close', 14)}</button></div>
<div class="fc-spv-tools" role="toolbar" aria-label="${escapeHtml(t('Spectrum tools'))}">${modeBtns}<span class="fc-spv-sep"></span>
<button class="fc-icon-btn is-sm" type="button" data-spv="reset" title="${escapeHtml(t('Show the whole spectrum'))}" aria-label="${escapeHtml(t('Show the whole spectrum'))}">${icon('zoomFit', 15)}</button>
<span class="fc-spv-ymode" role="group" aria-label="${escapeHtml(t('Y axis'))}"><button class="fc-spv-seg" type="button" data-ymode="transmittance" aria-pressed="false" title="${escapeHtml(t('Transmittance'))}">%T</button><button class="fc-spv-seg" type="button" data-ymode="absorbance" aria-pressed="false" title="${escapeHtml(t('Absorbance'))}">A</button></span>
<span class="fc-spv-spacer"></span>
<button class="fc-icon-btn is-sm" type="button" data-spv="apply" title="${escapeHtml(t('Show this range on the page'))}" aria-label="${escapeHtml(t('Show this range on the page'))}">${icon('fitView', 15)}</button>
<button class="fc-icon-btn is-sm" type="button" data-spv="export" title="${escapeHtml(t('Export Spectrum...'))}" aria-label="${escapeHtml(t('Export Spectrum...'))}">${icon('download', 15)}</button>
</div>
<div class="fc-spv-plot"><svg class="fc-spv-svg" aria-hidden="true" focusable="false"></svg><span class="fc-spv-readout" translate="no"></span></div>
<div class="fc-spv-hint"><span class="fc-spv-hint-text"></span><span class="fc-spv-linkbar" hidden><button class="fc-btn fc-btn-sm" type="button" data-spv="link-done">${escapeHtml(t('Done'))}</button><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-spv="link-cancel">${escapeHtml(t('Cancel'))}</button></span></div>
<div class="fc-spv-body">
<p class="fc-spv-empty">${escapeHtml(t('Double-click a spectrum in the drawing to edit it here.'))}</p>
<ul class="fc-spv-list" aria-label="${escapeHtml(t('Peaks and integrals'))}"></ul>
</div>
</div>`;
}

function apply(): void {
  if (!section) return;
  setClass(section, 'is-open', open);
  const inner = q(section, '.fc-spv-in');
  setAttr(inner, 'aria-hidden', open ? null : 'true');
  if (open) inner.removeAttribute('inert'); else inner.setAttribute('inert', '');
}

export function mountSpectrumPanel(host: HTMLElement, canvas: CanvasView): HTMLElement {
  if (section) return section;
  const node = el(`<section class="fc-spv" aria-label="${escapeHtml(t('Spectrum'))}">${markup()}</section>`);
  host.appendChild(node);
  section = node;
  view = canvas;
  const svg = q<SVGSVGElement>(node, '.fc-spv-svg');
  svgParts.svg = svg;
  svgParts.plot = svgEl('g', { class: 'fc-spv-plotg' });
  svgParts.marks = svgEl('g', { class: 'fc-spv-marks' });
  svgParts.band = svgEl('rect', { class: 'fc-spv-band', x: '0', y: '0', width: '0', height: '0', visibility: 'hidden' });
  svg.append(svgParts.marks, svgParts.plot, svgParts.band);
  wire(node);
  apply();
  canvas.on('client', () => follow(canvas.client));
  follow(canvas.client);
  spectrumCache.subscribe(() => refreshSoon());
  spectrumLinks.subscribe(() => drawMarks());
  document.addEventListener(OBJECT_OPEN_EVENT, (e) => {
    const d = (e as CustomEvent<ObjectOpenDetail>).detail;
    if (d?.kind === 'spectrum') openSpectrumEditor(d.object);
  });
  new ResizeObserver(() => {
    const r = q(node, '.fc-spv-plot').getBoundingClientRect();
    const next = { w: Math.round(r.width), h: Math.round(r.height) };
    if (next.w !== size.w || next.h !== size.h) { size = next; refreshSoon(); }
  }).observe(q(node, '.fc-spv-plot'));
  requestAnimationFrame(() => requestAnimationFrame(() => node.classList.add('is-animated')));
  return node;
}

function follow(next: DocumentClient | null): void {
  if (next === client) return;
  clientOff?.();
  clientOff = null;
  client = next;
  if (next) clientOff = next.on((e) => { if (e.type === 'tx' || e.type === 'reset' || e.type === 'preview') refreshSoon(); });
  if (!obj()) { target = null; range = null; selected = null; stopLinking(false); }
  refreshSoon();
}

export function isSpectrumEditorOpen(): boolean { return open; }
export function spectrumEditorTarget(): Id | null { return open ? target : null; }

export function onSpectrumEditorToggle(fn: (open: boolean) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function setSpectrumEditorOpen(on: boolean): void {
  if (on === open) return;
  open = on;
  if (!on) { stopLinking(false); spectrumLinks.clear('panel'); }
  apply();
  refreshSoon();
  for (const l of [...listeners]) l(on);
  commandStateChanged();
}

export function openSpectrumEditor(id: Id): void {
  if (id !== target) { target = id; range = null; selected = null; stopLinking(false); plotKey = ''; }
  setSpectrumEditorOpen(true);
  refreshSoon();
}

export function closeSpectrumEditor(): void { setSpectrumEditorOpen(false); }

export function selectSpectrumMark(id: Id | null): void {
  selected = id;
  refreshSoon();
}

export function spectrumEditorMark(): Id | null { return open ? selected : null; }

export function spectrumEditorRange(): Range | null { return open ? currentRange() : null; }

export function setSpectrumEditorMode(next: PlotMode): void {
  mode = next;
  refreshSoon();
}

function refreshSoon(): void {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; refresh(); });
}

function panelPaint(): PlotPaint {
  return { ink: 'currentColor', overlay: OVERLAY_COLOURS, integral: '#4dabf7', lineWidth: 1, font: { family: 'Arimo', size: 11 }, size: 10 };
}

function plotBox(o: SpectrumObject): Box {
  const left = hasYAxis(o.technique) ? 52 : 14;
  const bottom = o.technique === 'nmr' && o.integrals?.length ? 58 : 42;
  return { x: left, y: 22, w: Math.max(40, size.w - left - 14), h: Math.max(40, size.h - 22 - bottom) };
}

function shownObject(o: SpectrumObject): SpectrumObject {
  if (!range) return o;
  return { ...o, view: { ...(o.view ?? {}), x_from: range.from, x_to: range.to } };
}

function refresh(): void {
  if (!section) return;
  const o = open ? obj() : null;
  setHidden(q(section, '.fc-spv-empty'), !!o);
  const name = o ? spectrumName(o) : '';
  setText(q(section, '.fc-spv-name'), name);
  setTitle(q(section, '.fc-spv-name'), name);
  syncTools(o);
  drawPlot(o);
  syncList(o);
  drawMarks();
  syncHint(o);
}

function spectrumName(o: SpectrumObject): string {
  const n = o.technique === 'nmr' ? `${o.nucleus ?? '1H'} NMR` : o.technique === 'uvvis' ? 'UV-Vis' : o.technique.toUpperCase();
  if ('predicted' in o.source) {
    const p = o.source.predicted;
    return `${n} · ${t('Predicted')} · ${[p.method, p.version].filter(Boolean).join(' ')}${p.frequency ? ` · ${p.frequency} MHz` : ''}`;
  }
  return lastData?.title ? `${n} · ${lastData.title}` : n;
}

function syncTools(o: SpectrumObject | null): void {
  if (!section) return;
  for (const b of qa<HTMLButtonElement>(section, '.fc-spv-mode')) {
    const m = b.dataset.mode as PlotMode;
    setAttr(b, 'aria-pressed', m === mode ? 'true' : 'false');
    setClass(b, 'is-active', m === mode);
    setDisabled(b, !o || (m === 'integrate' && o.technique !== 'nmr'));
    setHidden(b, m === 'integrate' && !!o && o.technique !== 'nmr');
  }
  const yGroup = q(section, '.fc-spv-ymode');
  const canY = !!o && (o.technique === 'ir' || o.technique === 'uvvis' || o.technique === 'raman') && (lastData?.yModes.length ?? 0) !== 1;
  setHidden(yGroup, !canY);
  const ym = lastFrame?.yMode ?? null;
  for (const b of qa<HTMLButtonElement>(yGroup, '[data-ymode]')) setAttr(b, 'aria-pressed', b.dataset.ymode === ym ? 'true' : 'false');
  for (const k of ['reset', 'apply', 'export']) setDisabled(q<HTMLButtonElement>(section, `[data-spv="${k}"]`), !o);
}

function drawPlot(o: SpectrumObject | null): void {
  const { svg, plot } = svgParts;
  if (!svg || !plot) return;
  setAttr(svg, 'width', String(size.w));
  setAttr(svg, 'height', String(size.h));
  if (!o || !client || size.w < 40 || size.h < 40) {
    if (plotKey !== '') { plotKey = ''; patchChildren(plot, []); }
    lastFrame = null;
    lastMarks = [];
    return;
  }
  const shown = shownObject(o);
  const out = spectrumPlot(client.doc, shown, panelPaint(), gestureActive ? undefined : window.devicePixelRatio || 1, plotBox(o), 'fc-spv-clip');
  lastFrame = out.state.frame;
  lastMarks = out.marks;
  lastData = out.state.data;
  const key = specKey(out.specs);
  if (key === plotKey) return;
  plotKey = key;
  patchChildren(plot, out.specs);
}

function drawMarks(): void {
  const g = svgParts.marks;
  if (!g) return;
  const f = spectrumLinks.focus;
  const lit = new Set(f.marks.filter((m) => m.spectrum === target).map((m) => m.mark));
  const specs: NodeSpec[] = [];
  for (const m of lastMarks) {
    const on = lit.has(m.id), sel = m.id === selected, link = linking?.mark === m.id;
    if (!on && !sel && !link) continue;
    const b = inflate(m.hit, 2);
    specs.push({ tag: 'rect', a: { x: fmt(b.x), y: fmt(b.y), width: fmt(b.w), height: fmt(b.h), rx: '3', class: `fc-spv-mark${on ? ' is-lit' : ''}${sel ? ' is-selected' : ''}${link ? ' is-linking' : ''}` } });
  }
  const key = specKey(specs);
  if (key !== markKey) { markKey = key; patchChildren(g, specs); }
  if (section) for (const row of qa(section, '.fc-spv-row')) setClass(row, 'is-lit', lit.has(row.dataset.key ?? ''));
}

interface Row { id: Id; kind: 'peak' | 'integral' | 'multiplet'; mark: AnyMark }

function rowsOf(o: SpectrumObject | null): Row[] {
  if (!o) return [];
  return [
    ...(o.peaks ?? []).map((m): Row => ({ id: m.id, kind: 'peak', mark: m })),
    ...(o.integrals ?? []).map((m): Row => ({ id: m.id, kind: 'integral', mark: m })),
    ...(o.multiplets ?? []).map((m): Row => ({ id: m.id, kind: 'multiplet', mark: m })),
  ];
}

const KIND_LABEL: Record<Row['kind'], string> = { peak: 'Peak', integral: 'Integral', multiplet: 'Multiplet' };

function rowNode(r: Row): HTMLElement {
  return el(`<li class="fc-spv-row" data-kind="${r.kind}">
<button class="fc-spv-pick" type="button" data-row="select"><span class="fc-spv-kind"></span><span class="fc-spv-pos" translate="no"></span></button>
<input class="fc-spv-val" data-row="value" inputmode="decimal" autocomplete="off" spellcheck="false" aria-label="${escapeHtml(t('Integral value'))}">
<span class="fc-spv-atoms" translate="no"></span>
<button class="fc-icon-btn is-sm" type="button" data-row="link" title="${escapeHtml(t('Link to Atoms'))}" aria-label="${escapeHtml(t('Link to Atoms'))}">${icon('link', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-row="unlink" title="${escapeHtml(t('Unlink'))}" aria-label="${escapeHtml(t('Unlink'))}">${icon('unlink', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-row="remove" title="${escapeHtml(t('Remove'))}" aria-label="${escapeHtml(t('Remove'))}">${icon('delete', 14)}</button>
</li>`);
}

function syncRow(node: HTMLElement, r: Row, o: SpectrumObject): void {
  setText(q(node, '.fc-spv-kind'), t(KIND_LABEL[r.kind]));
  setText(q(node, '.fc-spv-pos'), markLabel(o, r.mark));
  const input = q<HTMLInputElement>(node, '.fc-spv-val');
  setHidden(input, r.kind !== 'integral');
  if (r.kind === 'integral') setValue(input, 'value' in r.mark && r.mark.value !== undefined ? String(r.mark.value) : '');
  const n = r.mark.atoms?.atoms.length ?? 0;
  setText(q(node, '.fc-spv-atoms'), n ? `${n} ${t(n === 1 ? 'atom' : 'atoms')}` : DASH);
  setHidden(q(node, '[data-row="unlink"]'), !n);
  setClass(node, 'is-selected', r.id === selected);
  setClass(node, 'is-linking', linking?.mark === r.id);
  setTitle(node, r.mark.atoms ? `${t('Linked to')} ${r.mark.atoms.atoms.join(', ')}` : '');
}

function syncList(o: SpectrumObject | null): void {
  if (!section) return;
  const list = q(section, '.fc-spv-list');
  const rows = rowsOf(o);
  if (!o) { patchList(list, [], { key: (r: Row) => r.id, create: rowNode, update: () => undefined }); return; }
  patchList(list, rows, { key: (r) => r.id, create: (r) => { const n = rowNode(r); syncRow(n, r, o); return n; }, update: (n, r) => syncRow(n, r, o) });
}

const HINTS: Record<PlotMode, string> = {
  pan: 'Drag to pan, wheel to zoom, Shift-drag to zoom to a range. Click a label to select it.',
  box: 'Drag across the plot to zoom to that range.',
  pick: 'Drag across a range to pick its peaks.',
  peak: 'Click near a peak to add it; click a peak label to remove it.',
  integrate: 'Drag across a range to integrate it.',
};

function syncHint(o: SpectrumObject | null): void {
  if (!section) return;
  const bar = q(section, '.fc-spv-linkbar');
  setHidden(bar, !linking);
  let text = o ? t(HINTS[mode]) : '';
  if (linking) {
    const n = linking.atoms.length;
    text = n ? `${t('Atoms to link')}: ${n}. ${t('Click more atoms, then Done.')}` : t('Click the atoms in the drawing that belong to this peak, then Done.');
  }
  setText(q(section, '.fc-spv-hint-text'), text);
}

function local(e: PointerEvent | WheelEvent | MouseEvent): [number, number] {
  const r = svgParts.svg!.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

function fullRange(o: SpectrumObject): Range {
  return fullX(o, lastData);
}

function currentRange(): Range | null {
  return lastFrame ? { from: lastFrame.x.from, to: lastFrame.x.to } : null;
}

function clampRange(o: SpectrumObject, r: Range): Range {
  const full = fullRange(o);
  const lo = Math.min(full.from, full.to), hi = Math.max(full.from, full.to);
  const span = Math.max(Math.abs(r.to - r.from), (hi - lo) / 5000);
  if (span >= hi - lo) return { ...full };
  const dir = Math.sign(r.to - r.from) || Math.sign(full.to - full.from) || 1;
  let a = Math.min(r.from, r.to);
  a = Math.max(lo, Math.min(hi - span, a));
  return dir > 0 ? { from: a, to: a + span } : { from: a + span, to: a };
}

function setRange(r: Range | null, during: boolean): void {
  const o = obj();
  range = r && o ? clampRange(o, r) : null;
  gestureActive = during;
  window.clearTimeout(idleTimer);
  if (during) idleTimer = window.setTimeout(() => { gestureActive = false; refreshSoon(); }, IDLE_MS);
  refreshSoon();
}

function markAt(p: [number, number]): PlotMark | null {
  let best: PlotMark | null = null, bd = Infinity;
  for (const m of lastMarks) {
    const b = inflate(m.hit, 2);
    if (p[0] < b.x || p[0] > b.x + b.w || p[1] < b.y || p[1] > b.y + b.h) continue;
    const d = Math.abs(m.at[0] - p[0]);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

function snapPeak(f: PlotFrame, px: number): { x: number; y: number | null } {
  const d = lastData;
  const x = vx(f, px);
  if (!d || !d.x.length) return { x, y: null };
  const lo = Math.min(vx(f, px - PEAK_SNAP_PX), vx(f, px + PEAK_SNAP_PX)), hi = Math.max(vx(f, px - PEAK_SNAP_PX), vx(f, px + PEAK_SNAP_PX));
  const dips = f.yMode === 'transmittance';
  let bi = -1;
  for (let i = 0; i < d.x.length; i++) {
    if (d.x[i] < lo || d.x[i] > hi) continue;
    if (bi < 0 || (dips ? d.y[i] < d.y[bi] : d.y[i] > d.y[bi])) bi = i;
  }
  return bi >= 0 ? { x: d.x[bi], y: d.y[bi] } : { x, y: null };
}

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

async function runBand(o: SpectrumObject, r: Range): Promise<void> {
  if (!client) return;
  if (mode === 'box' || (mode === 'pan')) { setRange(r, false); return; }
  const c = client;
  try {
    if (mode === 'pick') {
      const done = await spectraApi.pickPeaks(c, o, r);
      toast(done.changed ? `${t('Peaks picked')}: ${done.count}` : t('No new peaks in that range.'));
    } else if (mode === 'integrate') {
      const done = await spectraApi.integrate(c, o, r);
      if (!done.changed) toast(t('Nothing to integrate in that range.'));
    }
  } catch (e) {
    toast(`${t(mode === 'pick' ? 'Could not pick peaks' : 'Could not integrate')}: ${errText(e)}`, 'error');
  }
}

function clickPlot(o: SpectrumObject, p: [number, number]): void {
  if (!client || !lastFrame) return;
  const hit = markAt(p);
  if (mode === 'peak') {
    if (hit && hit.kind === 'peak') {
      client.commit(t('Remove Peak'), removeMarkOps(o, hit.id));
      if (selected === hit.id) selected = null;
      return;
    }
    const b = lastFrame.box;
    if (p[0] < b.x || p[0] > b.x + b.w) return;
    const s = snapPeak(lastFrame, p[0]);
    const added = addPeakOps(o, s.x, s.y);
    if (client.commit(t('Add Peak'), added.ops)) selected = added.id;
    refreshSoon();
    return;
  }
  selected = hit ? hit.id : null;
  refreshSoon();
}

function readout(p: [number, number] | null): void {
  if (!section) return;
  const node = q(section, '.fc-spv-readout');
  const f = lastFrame, o = obj();
  if (!p || !f || !o || p[0] < f.box.x || p[0] > f.box.x + f.box.w || p[1] < f.box.y || p[1] > f.box.y + f.box.h) { setText(node, ''); return; }
  const y = vy(f, p[1]);
  setText(node, `x ${formatX(o, vx(f, p[0]))}   y ${Math.abs(y) >= 100 ? y.toFixed(0) : y.toPrecision(3)}`);
}

function hoverMark(p: [number, number] | null): void {
  const o = obj();
  const m = p && !gesture ? markAt(p) : null;
  if (o && m) spectrumLinks.set(focusForMark(o, m.id, m.atoms, 'panel'));
  else spectrumLinks.clear('panel');
}

function showBand(a: number, b: number): void {
  const band = svgParts.band, f = lastFrame;
  if (!band || !f) return;
  const x0 = Math.max(f.box.x, Math.min(a, b)), x1 = Math.min(f.box.x + f.box.w, Math.max(a, b));
  setAttr(band, 'x', fmt(x0));
  setAttr(band, 'y', fmt(f.box.y));
  setAttr(band, 'width', fmt(Math.max(0, x1 - x0)));
  setAttr(band, 'height', fmt(f.box.h));
  setAttr(band, 'class', `fc-spv-band is-${mode}`);
  setAttr(band, 'visibility', 'visible');
}

function hideBand(): void {
  if (svgParts.band) setAttr(svgParts.band, 'visibility', 'hidden');
}

function wirePlot(svg: SVGSVGElement): void {
  svg.addEventListener('pointerdown', (e) => {
    const o = obj(), f = lastFrame;
    if (!o || !f || e.button !== 0) return;
    const p = local(e);
    const r = currentRange() ?? { from: f.x.from, to: f.x.to };
    const band = mode === 'box' || mode === 'pick' || mode === 'integrate' || (mode === 'pan' && e.shiftKey);
    gesture = { kind: band ? 'band' : 'pan', x0: p[0], from: r.from, to: r.to, moved: false, pointer: e.pointerId };
    svg.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  svg.addEventListener('pointermove', (e) => {
    const p = local(e);
    readout(p);
    const g = gesture, f = lastFrame;
    if (!g || !f || g.pointer !== e.pointerId) { hoverMark(p); return; }
    if (!g.moved && Math.abs(p[0] - g.x0) < 3) return;
    g.moved = true;
    if (g.kind === 'band') { showBand(g.x0, p[0]); return; }
    const dv = -((p[0] - g.x0) / f.box.w) * (g.to - g.from);
    setRange({ from: g.from + dv, to: g.to + dv }, true);
  });
  const end = (e: PointerEvent): void => {
    const g = gesture, o = obj(), f = lastFrame;
    gesture = null;
    hideBand();
    if (!g || g.pointer !== e.pointerId || !o || !f) return;
    const p = local(e);
    if (!g.moved) { clickPlot(o, p); return; }
    if (g.kind === 'band') {
      const a = vx(f, Math.max(f.box.x, Math.min(f.box.x + f.box.w, g.x0))), b = vx(f, Math.max(f.box.x, Math.min(f.box.x + f.box.w, p[0])));
      if (Math.abs(sxOf(f, a) - sxOf(f, b)) < 3) return;
      const dir = Math.sign(f.x.to - f.x.from) || 1;
      const r = dir > 0 ? { from: Math.min(a, b), to: Math.max(a, b) } : { from: Math.max(a, b), to: Math.min(a, b) };
      void runBand(o, r);
      return;
    }
    setRange(range, false);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('pointerleave', () => { readout(null); if (!gesture) spectrumLinks.clear('panel'); });
  svg.addEventListener('wheel', (e) => {
    const f = lastFrame;
    if (!f || !obj()) return;
    e.preventDefault();
    const p = local(e);
    const v = vx(f, Math.max(f.box.x, Math.min(f.box.x + f.box.w, p[0])));
    const k = Math.exp(Math.max(-1, Math.min(1, (e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * 0.0015)));
    setRange({ from: v + (f.x.from - v) * k, to: v + (f.x.to - v) * k }, true);
  }, { passive: false });
  svg.addEventListener('dblclick', () => { if (mode === 'pan' || mode === 'box') setRange(null, false); });
}

const sxOf = (f: PlotFrame, v: number): number => f.box.x + ((v - f.x.from) / (f.x.to - f.x.from || 1)) * f.box.w;

function startLinking(id: Id): void {
  const o = obj();
  if (!o || !client || !view) return;
  const picked = atomsOfSelection(client.doc, view.selection(), false);
  const groups = [...picked.entries()].filter(([, s]) => s.size);
  if (groups.length === 1) {
    const [frag, atoms] = groups[0];
    client.commit(t('Link Peak to Atoms'), linkOps(o, id, { object: frag, atoms: [...atoms] }));
    toast(`${t('Linked to')} ${atoms.size} ${t(atoms.size === 1 ? 'atom' : 'atoms')}`);
    return;
  }
  const have = findMark(o, id)?.mark.atoms;
  linking = { mark: id, frag: have?.object ?? null, atoms: have ? [...have.atoms] : [] };
  selected = id;
  spectrumLinks.setPending(linking.frag ? { frag: linking.frag, atoms: linking.atoms } : null);
  view.root.addEventListener('pointerdown', canvasPick, true);
  document.addEventListener('keydown', linkKeys, true);
  refreshSoon();
}

export function linkSpectrumMark(id: Id | null = selected): boolean {
  if (!id || !obj() || !findMark(obj()!, id)) return false;
  startLinking(id);
  return true;
}

function canvasPick(e: PointerEvent): void {
  if (!linking || !view || e.button !== 0) return;
  const h = view.hitTest(view.toDoc(e.clientX, e.clientY));
  if (h.kind !== 'atom') return;
  e.preventDefault();
  e.stopPropagation();
  if (linking.frag !== h.frag) linking = { ...linking, frag: h.frag, atoms: [] };
  const at = linking.atoms.indexOf(h.atom);
  linking.atoms = at >= 0 ? linking.atoms.filter((a) => a !== h.atom) : [...linking.atoms, h.atom];
  spectrumLinks.setPending({ frag: h.frag, atoms: [...linking.atoms] });
  refreshSoon();
}

function linkKeys(e: KeyboardEvent): void {
  if (!linking) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stopLinking(false); }
  else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); stopLinking(true); }
}

function stopLinking(commit: boolean): void {
  const l = linking;
  linking = null;
  view?.root.removeEventListener('pointerdown', canvasPick, true);
  document.removeEventListener('keydown', linkKeys, true);
  spectrumLinks.setPending(null);
  const o = obj();
  if (commit && l && o && client) {
    const ops = linkOps(o, l.mark, l.frag && l.atoms.length ? { object: l.frag, atoms: l.atoms } : null);
    if (ops.length) client.commit(t(l.atoms.length ? 'Link Peak to Atoms' : 'Unlink Peak'), ops);
  }
  refreshSoon();
}

function setYMode(m: YMode): void {
  const o = obj();
  if (o && client) client.commit(t('Spectrum Y Axis'), yModeOps(o, m));
}

function applyView(): void {
  const o = obj(), r = currentRange();
  if (!o || !client || !r) return;
  const full = fullRange(o);
  const whole = Math.abs(r.from - full.from) + Math.abs(r.to - full.to) < Math.abs(full.to - full.from) * 1e-4;
  const ops = viewOps(o, whole ? { x_from: undefined, x_to: undefined } : { x_from: Math.round(r.from * 1e4) / 1e4, x_to: Math.round(r.to * 1e4) / 1e4 });
  if (ops.length) client.commit(t('Set Spectrum Range'), ops);
}

function wire(node: HTMLElement): void {
  wirePlot(q<SVGSVGElement>(node, '.fc-spv-svg'));
  node.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLElement>('button') : null;
    if (!b || !node.contains(b)) return;
    if (b.dataset.mode) { mode = b.dataset.mode as PlotMode; refreshSoon(); return; }
    if (b.dataset.ymode) { setYMode(b.dataset.ymode as YMode); return; }
    const act = b.dataset.spv;
    if (act === 'close') closeSpectrumEditor();
    else if (act === 'reset') setRange(null, false);
    else if (act === 'apply') applyView();
    else if (act === 'export' && target) commands.run('export-spectrum', { object: target });
    else if (act === 'link-done') stopLinking(true);
    else if (act === 'link-cancel') stopLinking(false);
    const row = b.closest<HTMLElement>('.fc-spv-row');
    const id = row?.dataset.key;
    const o = obj();
    if (!row || !id || !o || !client) return;
    const what = b.dataset.row;
    if (what === 'select') { selected = selected === id ? null : id; refreshSoon(); }
    else if (what === 'link') startLinking(id);
    else if (what === 'unlink') client.commit(t('Unlink Peak'), linkOps(o, id, null));
    else if (what === 'remove') { client.commit(t('Remove'), removeMarkOps(o, id)); if (selected === id) selected = null; }
  });
  node.addEventListener('change', (e) => {
    const input = e.target instanceof HTMLInputElement && e.target.dataset.row === 'value' ? e.target : null;
    const id = input?.closest<HTMLElement>('.fc-spv-row')?.dataset.key;
    const o = obj();
    if (!input || !id || !o || !client) return;
    const v = Number(input.value.replace(',', '.'));
    if (!(v > 0)) { toast(t('Type a positive number.'), 'error'); refreshSoon(); return; }
    spectraApi.setIntegralValue(client, o, id, v).catch((err: unknown) => toast(`${t('Could not set the integral')}: ${errText(err)}`, 'error'));
  });
  node.addEventListener('pointerover', (e) => {
    const row = e.target instanceof Element ? e.target.closest<HTMLElement>('.fc-spv-row') : null;
    const o = obj();
    const id = row?.dataset.key;
    if (!o || !id) return;
    const m = findMark(o, id);
    if (m) spectrumLinks.set(focusForMark(o, id, m.mark.atoms, 'panel'));
  });
  q(node, '.fc-spv-list').addEventListener('pointerleave', () => spectrumLinks.clear('panel'));
}
