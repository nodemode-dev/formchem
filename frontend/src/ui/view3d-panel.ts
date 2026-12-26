import '../styles/view3d.css';
import { uploadMedia } from '../canvas/tools/image';
import { activeConformer, conformerMolblock } from '../chem/conformer-mol';
import { formatMeasure, measure, MEASURE_ATOMS, type MeasureKind } from '../chem/geom3d';
import type { DocEvent, DocumentClient } from '../engine/client-api';
import { newId, type Conformer, type FormChemDocument, type Fragment, type Id, type Model3dLabel, type Model3dObject, type Model3dStyle } from '../engine/model';
import type { Op } from '../engine/ops';
import { methodLabel, threeApi, untilRev, type Constraint3d, type CrystalAnswer, type EnergyTerms, type ForceField, type ScanAnswer, type VariantAnswer } from '../engine/three-api';
import { t } from '../i18n';
import { ApiError } from '../io/api';
import { onReturn } from '../io/live';
import { signedUrl } from '../io/signed-url';
import { el, escapeHtml, overlayRoot, patchList, q, qa, setAttr, setChecked, setClass, setDisabled, setHidden, setText, setTitle, setValue } from './dom';
import { icon } from './icons';
import { toast } from './toast';
import { askConformers, openScan } from './view3d-dialogs';
import { load3dmol, webglAvailable } from './view3d-lib';
import type { RenderAsk } from './view3d-render';
import { ConformerTable, EnergyPane, ModelPane, SurfacePane } from './view3d-tools';
import { HBOND_MAX_DA, HBOND_MIN_ANGLE, Scene3dViewer, type Axis3d, type Camera3d, type ColourScheme, type LabelKind, type Mark3d, type PolymerRep, type Source3d, type Surface3d } from './view3d-viewer';

export interface View3dHost {
  client(): DocumentClient | null;
  selectedFragment(): Id | null;
  onSelection(fn: () => void): () => void;
  selectedAtoms?(fragment: Id): string[];
}

export interface View3dTarget { object?: Id; fragment?: Id }

export type SurfaceChoice = 'none' | 'vdw' | 'sas' | 'ses';

interface Mark { id: Id; kind: MeasureKind; atoms: string[]; value: number }

const DISPLAYS: { key: Model3dStyle; label: string }[] = [
  { key: 'wire', label: 'Wire' },
  { key: 'stick', label: 'Stick' },
  { key: 'ballstick', label: 'Ball and Stick' },
  { key: 'spacefill', label: 'Space Filling' },
  { key: 'cartoon', label: 'Cartoon' },
];
const SURFACES: { key: SurfaceChoice; label: string }[] = [
  { key: 'none', label: 'No surface' },
  { key: 'vdw', label: 'Van der Waals' },
  { key: 'sas', label: 'Solvent accessible' },
  { key: 'ses', label: 'Solvent excluded' },
];
const MEASURES: { key: MeasureKind; label: string }[] = [
  { key: 'distance', label: 'Distance' },
  { key: 'angle', label: 'Angle' },
  { key: 'dihedral', label: 'Dihedral' },
];
const POLYMERS: { key: PolymerRep; label: string }[] = [
  { key: 'cartoon', label: 'Cartoon' },
  { key: 'trace', label: 'Trace' },
  { key: 'ribbon', label: 'Ribbon' },
];
const COLOURS: { key: ColourScheme; label: string }[] = [
  { key: 'element', label: 'By element' },
  { key: 'chain', label: 'By chain' },
  { key: 'residue', label: 'By residue' },
  { key: 'structure', label: 'By secondary structure' },
  { key: 'bfactor', label: 'By B-factor' },
  { key: 'charge', label: 'By partial charge' },
  { key: 'single', label: 'One colour' },
];
const LABELS: { key: LabelKind; label: string }[] = [
  { key: 'none', label: 'No labels' },
  { key: 'symbol', label: 'Element symbols' },
  { key: 'index', label: 'Atom numbers' },
  { key: 'charge', label: 'Partial charges' },
  { key: 'cip', label: 'CIP labels' },
  { key: 'residue', label: 'Residue names' },
];
type Tab = 'confs' | 'measure' | 'energy' | 'surface' | 'model';
const TABS: { key: Tab; label: string }[] = [
  { key: 'confs', label: 'Conformers' },
  { key: 'measure', label: 'Measure' },
  { key: 'energy', label: 'Energy' },
  { key: 'surface', label: 'Surface' },
  { key: 'model', label: 'Model' },
];
export const LINK_DEFAULT = 500;
export const LINK_MIN = 50;
export const LINK_MAX = 20000;
const PLAY_MS = 700;
const ROTATE_DELAY_MS = 250;
const WRITE_DELAY_MS = 700;
const SURFACE_OPACITY = 0.72;
const REDUCED = '(prefers-reduced-motion: reduce)';

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));
const missingRoute = (e: unknown): boolean => e instanceof ApiError && (e.status === 404 || e.status === 405);

function markup(): string {
  const h = (s: string): string => escapeHtml(t(s));
  const seg = (attr: string, items: { key: string; label: string }[]): string =>
    items.map((i) => `<button type="button" role="radio" aria-checked="false" data-${attr}="${i.key}">${h(i.label)}</button>`).join('');
  return `<section class="fc-v3d" role="dialog" aria-label="${h('3D View')}" hidden>
<header class="fc-v3d-head" data-drag>
${icon('model3d', 16)}<span class="fc-v3d-title">${h('3D View')}</span><span class="fc-v3d-source" translate="no"></span>
<button class="fc-icon-btn is-sm" type="button" data-act="side" aria-pressed="true" title="${h('Hide the 3D tools')}" aria-label="${h('Hide the 3D tools')}">${icon('collapseRight', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-act="max" aria-pressed="false" title="${h('Fill the window')}" aria-label="${h('Fill the window')}">${icon('maximize', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-act="close" title="${h('Close')}" aria-label="${h('Close')}">${icon('close', 14)}</button>
</header>
<div class="fc-v3d-bar">
<div class="fc-seg fc-v3d-display" role="radiogroup" aria-label="${h('Display style')}">${seg('display', DISPLAYS)}</div>
<select class="fc-input" data-k="polymer" aria-label="${h('Protein representation')}">${POLYMERS.map((s) => `<option value="${s.key}">${h(s.label)}</option>`).join('')}</select>
<select class="fc-input" data-k="colour" aria-label="${h('Colour by')}">${COLOURS.map((s) => `<option value="${s.key}">${h(s.label)}</option>`).join('')}</select>
<input class="fc-v3d-swatch" type="color" value="#9aa4b2" data-k="single" aria-label="${h('Single colour')}" title="${h('Single colour')}">
<select class="fc-input" data-k="labels" aria-label="${h('Atom labels')}">${LABELS.map((s) => `<option value="${s.key}">${h(s.label)}</option>`).join('')}</select>
<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="hbonds" aria-pressed="false" title="${h(`Dashed hydrogen bonds: donor to acceptor at most ${HBOND_MAX_DA} Å, D-H...A angle at least ${HBOND_MIN_ANGLE}°`)}">${h('H-bonds')}</button>
<select class="fc-input fc-v3d-surface" aria-label="${h('Surface')}">${SURFACES.map((s) => `<option value="${s.key}">${h(s.label)}</option>`).join('')}</select>
<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="esp" aria-pressed="false" title="${h('Colour the surface by electrostatic potential from empirical partial charges')}">${h('ESP')}</button>
</div>
<div class="fc-v3d-bar">
<button class="fc-btn fc-btn-sm" type="button" data-act="build">${icon('model3d', 14)}<span>${h('Build 3D')}</span></button>
<span class="fc-v3d-group"><button class="fc-btn fc-btn-sm" type="button" data-act="minimise">${icon('magic', 14)}<span>${h('Minimise')}</span></button><select class="fc-input fc-v3d-method" aria-label="${h('Force field')}"><option>MMFF94</option><option>MMFF94s</option><option>UFF</option></select></span>
<span class="fc-v3d-group"><button class="fc-btn fc-btn-sm" type="button" data-act="conformers">${icon('layers', 14)}<span>${h('Conformers...')}</span></button><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="cancel" disabled title="${h('Stop the conformer search and keep what it has made')}">${h('Cancel')}</button></span>
<button class="fc-btn fc-btn-sm" type="button" data-act="scan">${icon('chartLine', 14)}<span>${h('Scan...')}</span></button>
<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="rectify" title="${h('Add missing and remove extra hydrogens without moving heavy atoms')}">${icon('hydrogenAdd', 14)}<span>${h('Repair H')}</span></button>
<label class="fc-check fc-v3d-link" title="${h('Rebuild 3D by itself after a 2D edit, for structures up to the link limit')}"><input type="checkbox" data-k="link" checked><span>${h('Live link')}</span><input class="fc-input" type="number" min="${LINK_MIN}" max="${LINK_MAX}" step="50" value="${LINK_DEFAULT}" data-k="link-limit" aria-label="${h('Live link limit (atoms)')}"></label>
<span class="fc-v3d-spacer"></span>
<span class="fc-seg" role="group" aria-label="${h('Look along an axis')}"><button type="button" data-axis="x">x</button><button type="button" data-axis="y">y</button><button type="button" data-axis="z">z</button></span>
<button class="fc-icon-btn is-sm" type="button" data-act="ortho" aria-pressed="false" title="${h('Orthographic projection')}" aria-label="${h('Orthographic projection')}">${icon('grid', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-act="ligand" title="${h('Focus the ligand')}" aria-label="${h('Focus the ligand')}">${icon('search', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-act="zoom-out" title="${h('Zoom out')}" aria-label="${h('Zoom out')}">${icon('zoomOut', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-act="zoom-in" title="${h('Zoom in')}" aria-label="${h('Zoom in')}">${icon('zoomIn', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-act="reset" title="${h('Reset view')}" aria-label="${h('Reset view')}">${icon('fitView', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-act="spin" aria-pressed="false" title="${h('Spin')}" aria-label="${h('Spin')}">${icon('orbit', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-act="export" title="${h('Export the 3D view')}" aria-label="${h('Export the 3D view')}">${icon('download', 14)}</button>
</div>
<div class="fc-v3d-main">
<div class="fc-v3d-stage"><div class="fc-v3d-gl"></div><p class="fc-v3d-empty"></p><p class="fc-v3d-mouse">${h('Drag to rotate · Scroll, right-drag or Shift+drag to zoom · Middle-drag or Ctrl+drag to pan')}</p><div class="fc-v3d-legend" hidden><span class="fc-v3d-legend-bar"></span><span class="fc-v3d-legend-text"></span></div></div>
<aside class="fc-v3d-side">
<div class="fc-v3d-tabs" role="tablist" aria-label="${h('3D tools')}">${TABS.map((tb) => `<button type="button" role="tab" aria-selected="false" data-tab="${tb.key}">${h(tb.label)}</button>`).join('')}</div>
<div class="fc-v3d-panes">
<div class="fc-v3d-pane" data-pane="measure" hidden><div class="fc-v3d-sec-head"><span class="fc-seg fc-v3d-measure" role="radiogroup" aria-label="${h('Measure')}">${seg('measure', MEASURES)}</span></div><ul class="fc-v3d-marks" aria-label="${h('Measurements')}"></ul><p class="fc-v3d-hint" data-hint="marks"></p>
<div class="fc-v3d-bond" hidden><div class="fc-v3d-sub">${h('Rotate bond')}<span class="fc-v3d-bond-name" translate="no"></span></div>
<div class="fc-v3d-form"><input type="range" min="-180" max="180" step="1" value="0" data-k="rot" aria-label="${h('Dihedral (degrees)')}"><input class="fc-input" type="number" min="-180" max="180" step="1" value="0" data-k="rot-n" aria-label="${h('Dihedral (degrees)')}">
<label class="fc-check"><input type="checkbox" data-k="rot-other"><span>${h('Move the larger side')}</span></label></div></div></div>
</div>
</aside>
</div>
<footer class="fc-v3d-status" aria-live="polite"></footer>
</section>`;
}

const exportMenu = (): string => `<div class="fc-v3d-menu" role="menu" hidden>
<button type="button" role="menuitem" data-exp="png">${escapeHtml(t('PNG Image'))}</button>
<button type="button" role="menuitem" data-exp="png-clear">${escapeHtml(t('PNG Image, Transparent'))}</button>
<button type="button" role="menuitem" data-exp="png-size">${escapeHtml(t('PNG Image at Any Size...'))}</button>
<button type="button" role="menuitem" data-exp="glb">${escapeHtml(t('glTF Binary (.glb)'))}</button>
</div>`;

export type ExportKind = 'png' | 'png-clear' | 'png-size' | 'glb';

const RESTORE_ICON = '<span class="icon" style="width:14px;height:14px" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg></span>';
const LAYOUT_KEY = 'formchem-3d-layout';

function loadLayout(): { max: boolean; side: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? '{}') as { max?: unknown; side?: unknown };
    return { max: v.max !== false, side: v.side !== false };
  } catch {
    return { max: true, side: true };
  }
}

function saveLayout(v: { max: boolean; side: boolean }): void {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(v)); } catch { return; }
}

export class View3dPanel {
  readonly root: HTMLElement;
  private readonly gl: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly status: HTMLElement;
  private readonly source: HTMLElement;
  private readonly confs: HTMLElement;
  private readonly marksList: HTMLElement;
  private readonly surfaceSel: HTMLSelectElement;
  private readonly methodSel: HTMLSelectElement;
  private readonly legend: HTMLElement;
  private readonly menu: HTMLElement;
  private host: View3dHost | null = null;
  private viewer: Scene3dViewer | null = null;
  private starting: Promise<Scene3dViewer | null> | null = null;
  private client: DocumentClient | null = null;
  private clientOff: (() => void) | null = null;
  private selOff: (() => void) | null = null;
  private object: Id | null = null;
  private fragment: Id | null = null;
  private local: { src: Source3d; name: string; n: number } | null = null;
  private localSeq = 0;
  private loadedKey = '';
  private loadTicket = 0;
  private display: Model3dStyle = 'ballstick';
  private surface: SurfaceChoice = 'none';
  private esp = false;
  private maxed = false;
  private sideOn = true;
  private espRun = 0;
  private espText = '';
  private measureKind: MeasureKind = 'distance';
  private picked: number[] = [];
  private lastPicked: number[] = [];
  private marks = new Map<string, Mark[]>();
  private spinning = false;
  private userMoved = false;
  private writeTimer: number | undefined;
  private writing = false;
  private syncQueued = false;
  private busy = '';
  private engine = '';
  private readonly ids = new WeakMap<Conformer, number>();
  private idSeq = 0;
  readonly reduced = window.matchMedia(REDUCED);
  private readonly table: ConformerTable;
  private readonly energyPane: EnergyPane;
  private readonly surfacePane: SurfacePane;
  private readonly modelPane: ModelPane;
  private tab: Tab = 'confs';
  private preview: Id | null = null;
  private playTimer: number | undefined;
  private constraints: Constraint3d[] = [];
  private terms: EnergyTerms | null = null;
  private job: string | null = null;
  private surfaceRun = 0;
  private hbondsOn = false;
  private labelKind: LabelKind = 'none';
  private crystal: { cells: [number, number, number]; hidden: number[]; answer: CrystalAnswer | null } = { cells: [1, 1, 1], hidden: [], answer: null };
  private variantAsk: { altloc?: string; assembly?: string } = {};
  private variantInfo: VariantAnswer | null = null;
  private site = false;
  private rotateTimer: number | undefined;
  private linkSeen = new Map<Id, string>();
  private linking = false;

  constructor() {
    this.root = el(markup());
    this.gl = q(this.root, '.fc-v3d-gl');
    this.empty = q(this.root, '.fc-v3d-empty');
    this.status = q(this.root, '.fc-v3d-status');
    this.source = q(this.root, '.fc-v3d-source');
    this.table = new ConformerTable({
      select: (id) => { this.stopPlay(); void this.showConformer(id); },
      play: (on) => (on ? this.startPlay() : this.stopPlay()),
      exportChecked: (ids) => void this.exportConformers(ids),
    });
    this.energyPane = new EnergyPane({ compute: () => void this.computeTerms(), removeConstraint: (i) => { this.constraints.splice(i, 1); this.paintEnergy(); } });
    this.surfacePane = new SurfacePane({ measure: (ask) => void this.measureSurface(ask) });
    this.modelPane = new ModelPane({
      frame: (n) => void this.viewer?.setFrame(n),
      altloc: (v) => { this.variantAsk.altloc = v; this.reloadStructure(); },
      assembly: (v) => { this.variantAsk.assembly = v; this.reloadStructure(); },
      site: (on) => this.setSite(on),
      cells: (c) => { this.crystal.cells = c; this.reloadStructure(); },
      part: (n, on) => { this.crystal.hidden = on ? this.crystal.hidden.filter((x) => x !== n) : [...this.crystal.hidden, n]; this.reloadStructure(); },
    });
    const panes = q(this.root, '.fc-v3d-panes');
    panes.prepend(this.table.root);
    panes.append(this.energyPane.root, this.surfacePane.root, this.modelPane.root);
    this.confs = q(this.table.root, '.fc-v3d-confs');
    this.marksList = q(this.root, '[data-pane="measure"] .fc-v3d-marks');
    this.surfaceSel = q<HTMLSelectElement>(this.root, '.fc-v3d-surface');
    this.methodSel = q<HTMLSelectElement>(this.root, '.fc-v3d-method');
    this.legend = q(this.root, '.fc-v3d-legend');
    this.menu = el(exportMenu());
    this.root.appendChild(this.menu);
    overlayRoot().appendChild(this.root);
    this.wire();
    this.setTab('confs');
    this.paintControls();
    const layout = loadLayout();
    this.setMax(layout.max);
    this.setSide(layout.side);
  }

  setTab(tab: Tab): void {
    this.tab = tab;
    for (const b of qa<HTMLButtonElement>(this.root, '[data-tab]')) {
      const on = b.dataset.tab === tab;
      setAttr(b, 'aria-selected', on ? 'true' : 'false');
      setAttr(b, 'tabindex', on ? '0' : '-1');
      setClass(b, 'is-on', on);
    }
    for (const p of qa<HTMLElement>(this.root, '[data-pane]')) setHidden(p, p.dataset.pane !== tab);
    if (tab === 'surface') { void threeApi.solvents().then((s) => this.surfacePane.setSolvents(s)).catch(() => undefined); this.surfacePane.ask(0); }
    if (tab === 'energy') this.paintEnergy();
  }

  get activeTab(): Tab { return this.tab; }

  get isOpen(): boolean { return !this.root.hidden; }
  get boundObject(): Id | null { return this.object; }

  private wire(): void {
    const r = this.root;
    r.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-display],[data-measure],[data-exp],[data-tab],[data-axis]');
      if (!b || (b as HTMLButtonElement).disabled) return;
      if (b.dataset.display) this.setDisplay(b.dataset.display as Model3dStyle);
      else if (b.dataset.measure) this.setMeasure(b.dataset.measure as MeasureKind);
      else if (b.dataset.exp) { this.toggleMenu(false); void this.exportAs(b.dataset.exp as ExportKind); }
      else if (b.dataset.tab) this.setTab(b.dataset.tab as Tab);
      else if (b.dataset.axis) { this.viewer?.alignAxis(b.dataset.axis as Axis3d); this.userMoved = true; this.viewChanged(); }
      else this.act(b.dataset.act ?? '');
    });
    this.surfaceSel.addEventListener('change', () => this.setSurface(this.surfaceSel.value as SurfaceChoice));
    const k = <T extends HTMLElement>(key: string): T => q<T>(this.root, `[data-k="${key}"]`);
    k<HTMLSelectElement>('polymer').addEventListener('change', (e) => this.viewer?.setPolymer((e.target as HTMLSelectElement).value as PolymerRep));
    k<HTMLSelectElement>('colour').addEventListener('change', (e) => void this.setColour((e.target as HTMLSelectElement).value as ColourScheme));
    k<HTMLInputElement>('single').addEventListener('input', (e) => { this.viewer?.setColour('single', (e.target as HTMLInputElement).value); setValue(k<HTMLSelectElement>('colour'), 'single'); });
    k<HTMLSelectElement>('labels').addEventListener('change', (e) => void this.setLabels((e.target as HTMLSelectElement).value as LabelKind));
    k<HTMLInputElement>('link').addEventListener('change', () => this.queueSync());
    const rot = k<HTMLInputElement>('rot'), rotN = k<HTMLInputElement>('rot-n');
    rot.addEventListener('input', () => { rotN.value = rot.value; this.scheduleRotate(Number(rot.value)); });
    rotN.addEventListener('change', () => { const v = Math.max(-180, Math.min(180, Number(rotN.value) || 0)); rot.value = String(v); this.scheduleRotate(v); });
    this.root.addEventListener('keydown', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
      if (!tab || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      e.preventDefault();
      const i = TABS.findIndex((x) => x.key === tab.dataset.tab);
      const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length].key;
      this.setTab(next);
      q<HTMLElement>(this.root, `[data-tab="${next}"]`).focus();
    });
    this.root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (!this.menu.hidden) this.toggleMenu(false);
      else if (this.picked.length) this.pick(-1);
      else if (this.maxed) this.setMax(false);
      else this.close();
    });
    this.gl.addEventListener('pointerdown', () => { this.userMoved = true; });
    this.gl.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });    this.gl.addEventListener('wheel', () => { this.userMoved = true; }, { passive: true });
    this.marksList.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-del]');
      if (b?.dataset.del) this.removeMark(b.dataset.del);
      const hold = (e.target as HTMLElement).closest<HTMLElement>('[data-hold]');
      if (hold?.dataset.hold) this.holdMark(hold.dataset.hold);
    });
    this.dragging();
    const stage = q(this.root, '.fc-v3d-stage');
    const redraw = (): void => { if (this.isOpen && stage.clientWidth > 0 && stage.clientHeight > 0) this.viewer?.resize(); };
    new ResizeObserver(redraw).observe(stage);
    onReturn(redraw);
    const bg = (): void => this.viewer?.setBackground(getComputedStyle(q(this.root, '.fc-v3d-stage')).backgroundColor);
    new MutationObserver(() => requestAnimationFrame(bg)).observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'data-oled'] });
    this.reduced.addEventListener('change', () => { if (this.reduced.matches) this.setSpin(false); this.paintControls(); });
    document.addEventListener('pointerdown', (e) => { if (!this.menu.hidden && !this.menu.contains(e.target as Node) && !(e.target as HTMLElement).closest('[data-act="export"]')) this.toggleMenu(false); });
  }

  private dragging(): void {
    const head = q(this.root, '[data-drag]');
    let start: { x: number; y: number; l: number; t: number } | null = null;
    head.addEventListener('dblclick', (e) => { if (!(e.target as HTMLElement).closest('button')) this.setMax(!this.maxed); });
    head.addEventListener('pointerdown', (e) => {
      if (this.maxed || (e.target as HTMLElement).closest('button')) return;
      const box = this.root.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, l: box.left, t: box.top };
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => {
      if (!start) return;
      const w = this.root.offsetWidth;
      const l = Math.min(window.innerWidth - 80, Math.max(80 - w, start.l + e.clientX - start.x));
      const tp = Math.min(window.innerHeight - 40, Math.max(0, start.t + e.clientY - start.y));
      this.root.style.left = `${Math.round(l)}px`;
      this.root.style.top = `${Math.round(tp)}px`;
      this.root.style.right = 'auto';
    });
    const end = (): void => { start = null; };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
  }

  async open(host: View3dHost, target: View3dTarget = {}): Promise<Scene3dViewer | null> {
    this.host = host;
    this.selOff?.();
    this.selOff = host.onSelection(() => this.followSelection());
    this.bind(host.client(), target.object ?? null, target.fragment ?? (target.object ? null : host.selectedFragment()));
    setHidden(this.root, false);
    const v = await this.start();
    this.queueSync();
    return v;
  }

  close(): void {
    this.flushWrite();
    this.setSpin(false);
    setHidden(this.root, true);
    this.toggleMenu(false);
    this.selOff?.();
    this.selOff = null;
  }

  private start(): Promise<Scene3dViewer | null> {
    if (this.viewer) return Promise.resolve(this.viewer);
    if (!webglAvailable()) {
      this.setEmpty(t('3D needs WebGL, which this window does not offer.'));
      return Promise.resolve(null);
    }
    this.setEmpty(t('Loading the 3D viewer...'));
    this.starting ??= load3dmol().then((lib) => {
      const v = new Scene3dViewer(this.gl, lib, { pick: (i) => this.pick(i), view: () => this.viewChanged() });
      v.setBackground(getComputedStyle(q(this.root, '.fc-v3d-stage')).backgroundColor);
      this.viewer = v;
      return v;
    }).catch((e: unknown) => {
      this.starting = null;
      this.setEmpty(`${t('The 3D viewer could not load')}: ${errText(e)}`);
      return null;
    });
    return this.starting;
  }

  private bind(client: DocumentClient | null, object: Id | null, fragment: Id | null): void {
    if (client !== this.client) {
      this.flushWrite();
      this.clientOff?.();
      this.client = client;
      this.clientOff = client ? client.on((e: DocEvent) => {
        if (e.type !== 'tx' && e.type !== 'reset') return;
        if (!this.fragment && !this.object && !this.local && this.host) this.fragment = this.host.selectedFragment();
        this.queueSync();
      }) : null;
    }
    if (object !== this.object) this.flushWrite();
    if (object !== this.object || fragment !== this.fragment) this.say('');
    this.object = object;
    if (object && client) {
      const o = client.doc.objects[object];
      if (o?.kind === 'model3d') {
        const src = o.source as { fragment?: Id };
        fragment = src.fragment ?? null;
        this.display = o.display ?? this.display;
        this.surface = o.surface?.kind ?? 'none';
        this.esp = o.surface?.color === 'esp';
      }
    }
    this.fragment = fragment;
    this.picked = [];
    this.local = null;
  }

  async showLocal(host: View3dHost, text: string, format: 'pdb' | 'cif' | 'sdf' | 'mol', name: string): Promise<Scene3dViewer | null> {
    const v = await this.open(host, {});
    this.bind(this.client, null, null);
    this.local = { src: { kind: 'structure', text, format }, name, n: ++this.localSeq };
    this.queueSync();
    return v;
  }

  bindTo(target: View3dTarget): void {
    if (!this.host) return;
    this.bind(this.host.client(), target.object ?? null, target.fragment ?? null);
    this.queueSync();
  }

  private followSelection(): void {
    if (!this.isOpen || this.object || this.local || !this.host) return;
    const client = this.host.client();
    const f = this.host.selectedFragment();
    if (client === this.client && (!f || f === this.fragment)) return;
    this.bind(client, null, f ?? (client === this.client ? this.fragment : null));
    this.queueSync();
  }

  private queueSync(): void {
    if (this.syncQueued) return;
    this.syncQueued = true;
    requestAnimationFrame(() => { this.syncQueued = false; void this.sync(); });
  }

  private modelObject(): Model3dObject | null {
    const o = this.object && this.client ? this.client.doc.objects[this.object] : null;
    return o?.kind === 'model3d' ? o : null;
  }

  private frag(): Fragment | null {
    const o = this.fragment && this.client ? this.client.doc.objects[this.fragment] : null;
    return o?.kind === 'fragment' ? o : null;
  }

  private confKey(c: Conformer | null): string {
    if (!c) return 'none';
    let n = this.ids.get(c);
    if (n === undefined) { n = ++this.idSeq; this.ids.set(c, n); }
    return `${c.id}#${n}`;
  }

  private async sync(): Promise<void> {
    if (!this.isOpen) return;
    if (this.object && !this.modelObject()) { this.bind(this.client, null, this.fragment); }
    this.paintControls();
    this.paintConformers();
    const v = this.viewer;
    if (!v || (!this.client && !this.local)) {
      if (!this.client) this.setEmpty(t('Open a drawing and select a structure to see it in 3D.'));
      return;
    }
    if (this.local) {
      const key = `l:${this.local.n}`;
      setText(this.source, this.local.name);
      if (key !== this.loadedKey) {
        v.load(this.local.src, 'cartoon');
        this.loadedKey = key;
        this.setEmpty('');
        this.display = 'cartoon';
        v.setDisplay(this.display);
        this.applyObject(null, true);
        void this.applySurface();
        this.paintMarks();
      }
      return;
    }
    const client = this.client;
    if (!client) return;
    const obj = this.modelObject();
    const media = obj && 'media' in obj.source ? obj.source : null;
    const frag = this.frag();
    const stored = frag ? activeConformer(frag) : null;
    const conf = frag && this.preview ? frag.conformers?.find((c) => c.id === this.preview) ?? stored : stored;
    const variant = media ? `${this.variantAsk.altloc ?? ''}|${this.variantAsk.assembly ?? ''}|${this.crystal.cells.join(',')}|${this.crystal.hidden.join(',')}` : '';
    const key = media ? `m:${media.media}:${variant}` : frag ? `f:${frag.id}:${this.confKey(conf)}` : '';
    setText(this.source, media ? client.doc.media?.[media.media]?.name ?? media.format.toUpperCase() : frag ? frag.name ?? client.derived?.fragments[frag.id]?.formula ?? '' : '');
    if (!key || (frag && !conf)) {
      this.loadedKey = '';
      this.setEmpty(frag ? t('No 3D coordinates yet: Build 3D makes a conformer from the drawing.') : t('Select a structure on the page to see it in 3D.'));
      if (frag && !conf) void this.liveLink(frag);
      return;
    }
    if (frag && conf) this.linkSeen.set(frag.id, this.atomSignature(frag));
    if (key === this.loadedKey) { this.applyObject(obj, false); return; }
    const ticket = ++this.loadTicket;
    let src: Source3d;
    let opts: { frames?: boolean; cell?: boolean } = {};
    try {
      if (media) {
        const loaded = await this.structureSource(client, obj as Model3dObject, media.media, media.format);
        src = loaded.src;
        opts = loaded.opts;
      } else {
        src = await this.molSource(client, frag as Fragment, conf as Conformer);
      }
    } catch (e) {
      if (ticket === this.loadTicket) this.setEmpty(`${t('Could not read the 3D structure')}: ${errText(e)}`);
      return;
    }
    if (ticket !== this.loadTicket || client !== this.client) return;
    const sameFragment = this.loadedKey.startsWith(`f:${frag?.id ?? ''}:`) && !!frag;
    const sameMedia = !!media && this.loadedKey.startsWith(`m:${media.media}:`);
    const cam = sameFragment || sameMedia ? v.camera() : null;
    const keep = this.loadedKey ? v.state() : null;
    v.load(src, this.display, opts);
    if (keep) v.copyState({ ...keep, overrides: [], hidden: null, translucent: null, marks: [], labelValues: null, labelKind: keep.labelKind === 'charge' || keep.labelKind === 'cip' ? 'none' : keep.labelKind });
    this.paintModel();
    this.loadedKey = key;
    this.setEmpty('');
    if (cam) v.setCamera(cam);
    this.applyObject(obj, !cam);
    void this.applySurface();
    this.paintMarks();
    if (this.labelKind === 'charge' || this.labelKind === 'cip') void this.setLabels(this.labelKind);
    if (this.site) this.setSite(true);
    if (this.tab === 'surface') this.surfacePane.ask(0);
  }

  private async structureSource(client: DocumentClient, obj: Model3dObject, media: Id, format: 'pdb' | 'cif' | 'sdf' | 'mol'): Promise<{ src: Source3d; opts: { frames?: boolean; cell?: boolean } }> {
    const raw = await threeApi.mediaText(client.id, media);
    this.crystal.answer = null;
    this.variantInfo = null;
    if (format === 'cif' && /_atom_site[._]fract_x/.test(raw)) {
      const a = await threeApi.crystal(client.id, obj.id, this.crystal.cells, this.crystal.hidden);
      this.crystal.answer = a;
      const group = a.group || t('Unknown space group');
      const cell = a.z !== null ? t(`${group}: ${a.molecules} molecules in the cell (Z = ${a.z}), ${a.operations} symmetry operations`) : t(`${group}: ${a.molecules} molecules in the cell, ${a.operations} symmetry operations`);
      this.modelPane.say([cell, ...a.warnings.map((w) => t(w.text))].join(' · '));
      return { src: { kind: 'structure', text: a.text, format: 'pdb' }, opts: { cell: true } };
    }
    if (format === 'pdb' || format === 'cif') {
      const models = format === 'pdb' ? (raw.match(/^MODEL /gm) ?? []).length : 0;
      if (this.variantAsk.altloc || (this.variantAsk.assembly && this.variantAsk.assembly !== 'asym')) {
        const a = await threeApi.variant(client.id, obj.id, this.variantAsk);
        this.variantInfo = a;
        return { src: { kind: 'structure', text: a.text, format: 'pdb' }, opts: { frames: a.models > 1 } };
      }
      void threeApi.variant(client.id, obj.id).then((a) => { this.variantInfo = a; this.paintModel(); }).catch(() => undefined);
      return { src: { kind: 'structure', text: raw, format }, opts: { frames: models > 1 } };
    }
    return { src: { kind: 'structure', text: raw, format }, opts: {} };
  }

  private reloadStructure(): void {
    this.loadedKey = '';
    this.queueSync();
  }

  private paintModel(): void {
    const v = this.viewer;
    const structure = !!v?.isStructure && !!this.loadedKey;
    const crystal = !!this.crystal.answer && structure;
    const info = this.variantInfo;
    this.modelPane.showCrystal(crystal && this.crystal.answer ? { parts: this.crystal.answer.parts, hidden: this.crystal.hidden, cells: this.crystal.cells } : null);
    this.modelPane.showProtein(structure && !crystal && v ? {
      frames: v.frames, frame: v.frameIndex, altlocs: info?.altlocs ?? [], altloc: this.variantAsk.altloc ?? info?.altloc ?? null,
      assemblies: info?.assemblies ?? [], assembly: this.variantAsk.assembly ?? 'asym', ligand: v.ligands().length > 0, site: this.site,
    } : null);
    if (!structure) this.modelPane.say(this.frag() ? t('Opened PDB, mmCIF and crystal CIF files show their models, alternate locations, assemblies and packing here.') : '');
    if (crystal && this.crystal.answer) v?.setVisibility(null, { resn: ['PRT', ...this.crystal.answer.parts.map((p) => `DS${p}`)] });
  }

  setSite(on: boolean): void {
    this.site = on;
    const v = this.viewer;
    if (!v) return;
    const sel = on ? v.siteSelection() : null;
    v.setOverride(sel ? { key: 'site', atoms: null, sel, display: 'stick' } : null, 'site');
    if (on) {
      v.focusLigand();
      if (!this.hbondsOn) this.setHBonds(true);
      this.modelPane.say(t(`${v.siteResidues().length} residues within 5 Å of ${v.ligands()[0] ?? t('the ligand')}; ${v.hbonds.length} hydrogen bonds drawn (hydrogens must be in the file).`));
    } else this.modelPane.say('');
    this.paintModel();
  }

  setHBonds(on: boolean): number {
    this.hbondsOn = on;
    const n = this.viewer?.setHBonds(on).length ?? 0;
    const b = q<HTMLButtonElement>(this.root, '[data-act="hbonds"]');
    setAttr(b, 'aria-pressed', on ? 'true' : 'false');
    setClass(b, 'is-on', on);
    if (on) this.say(t(`${n} hydrogen bonds: donor to acceptor at most ${HBOND_MAX_DA} Å, D-H...A angle at least ${HBOND_MIN_ANGLE}°`));
    return n;
  }

  async setColour(scheme: ColourScheme): Promise<void> {
    const v = this.viewer;
    if (!v) return;
    if (scheme === 'charge' && !v.isStructure) await this.loadCharges();
    v.setColour(scheme, q<HTMLInputElement>(this.root, '[data-k="single"]').value);
    if (scheme === 'bfactor' && !v.isStructure) this.say(t('B-factors come from PDB and mmCIF files; this structure has none.'));
  }

  private async chargesForAtoms(): Promise<{ values: (number | null)[]; label: string } | null> {
    const v = this.viewer, client = this.client, frag = this.fragment;
    if (!v || !client || !frag || v.isStructure) return null;
    const c = await threeApi.charges(client.id, frag);
    const src = v.source;
    if (src?.kind !== 'mol') return null;
    return {
      values: src.atoms.map((a) => {
        const m = /^(.*):h(\d+)$/.exec(a.id);
        return m ? c.h[m[1]]?.[Number(m[2])] ?? null : c.charges[a.id] ?? null;
      }),
      label: methodLabel(c.method, c.engine),
    };
  }

  private async loadCharges(): Promise<void> {
    try {
      const c = await this.chargesForAtoms();
      if (c) { this.viewer?.setCharges(c.values); this.say(t(`Partial charges: ${c.label}, red negative to blue positive`)); }
    } catch (e) {
      this.say(t(`Partial charges unavailable: ${errText(e)}`));
    }
  }

  async setLabels(kind: LabelKind): Promise<void> {
    this.labelKind = kind;
    setValue(q<HTMLSelectElement>(this.root, '[data-k="labels"]'), kind);
    const v = this.viewer;
    if (!v) return;
    let values: (string | null)[] | null = null;
    try {
      if (kind === 'charge') {
        const c = await this.chargesForAtoms();
        values = c ? c.values.map((x) => (x === null ? null : x.toFixed(2))) : null;
        if (c) this.say(t(`Partial charges: ${c.label}`));
      } else if (kind === 'cip') {
        const cip = this.client && this.fragment ? this.client.derived?.fragments[this.fragment]?.cip ?? {} : {};
        const src = v.source;
        values = src?.kind === 'mol' ? src.atoms.map((a) => cip[a.id] ?? null) : null;
        if (!Object.keys(cip).length) this.say(t('No CIP labels: the structure has no stereocentres, or the engine has not described it yet.'));
      }
    } catch (e) {
      this.say(errText(e));
    }
    v.setLabels(kind, values);
  }

  private async molSource(client: DocumentClient, frag: Fragment, conf: Conformer): Promise<Source3d> {
    try {
      const a = await threeApi.molblock(client.id, frag.id, { conformer: conf.id });
      if (a.text) return { kind: 'mol', text: a.text, atoms: a.atoms };
    } catch (e) {
      if (!missingRoute(e) && !(e instanceof TypeError)) throw e;
    }
    const local = conformerMolblock(frag, conf);
    if (!local) throw new Error(t('This conformer cannot be written as a molfile'));
    return { kind: 'mol', text: local.text, atoms: local.atoms };
  }

  private applyObject(obj: Model3dObject | null, fresh: boolean): void {
    const v = this.viewer;
    if (!v) return;
    if (obj) {
      const mine = this.writeTimer !== undefined || this.writing;
      const d = obj.display ?? (v.isStructure ? 'cartoon' : 'ballstick');
      if (!mine && d !== this.display) { this.display = d; v.setDisplay(d); }
      const s = obj.surface?.kind ?? 'none';
      const esp = obj.surface?.color === 'esp';
      if (!mine && (s !== this.surface || esp !== this.esp)) { this.surface = s; this.esp = esp; void this.applySurface(); }
      if (!this.userMoved && obj.camera) v.setCamera({ matrix: obj.camera.matrix, zoom: obj.camera.zoom ?? v.camera().zoom });
      else if (fresh && obj.focus?.ligand) v.focusLigand(obj.focus.ligand);
      this.marks.set(this.markScope(), (obj.labels ?? []).map((l) => ({ id: l.id, kind: l.kind, atoms: l.atoms, value: l.value ?? 0 })));
      this.paintMarks();
      if (!obj.snapshot && !this.writing) this.scheduleWrite();
    } else if (fresh && v.isStructure) {
      if (this.display !== 'cartoon' && !this.userMoved) { this.display = 'cartoon'; v.setDisplay('cartoon'); }
      v.focusLigand();
    }
    this.paintControls();
  }

  private setEmpty(text: string): void {
    setText(this.empty, text);
    setHidden(this.empty, !text);
    setClass(this.gl, 'is-blank', !!text);
  }

  private paintControls(): void {
    const v = this.viewer;
    const frag = this.frag();
    const loaded = !!this.loadedKey && !!v;
    const structure = !!v?.isStructure && loaded;
    for (const b of qa<HTMLButtonElement>(this.root, '[data-display]')) {
      const on = b.dataset.display === this.display;
      setAttr(b, 'aria-checked', on ? 'true' : 'false');
      setClass(b, 'is-on', on);
      setDisabled(b, !loaded || (b.dataset.display === 'cartoon' && !structure));
    }
    for (const b of qa<HTMLButtonElement>(this.root, '[data-measure]')) {
      const on = b.dataset.measure === this.measureKind;
      setAttr(b, 'aria-checked', on ? 'true' : 'false');
      setClass(b, 'is-on', on);
      setDisabled(b, !loaded);
    }
    if (this.surfaceSel.value !== this.surface) this.surfaceSel.value = this.surface;
    setDisabled(this.surfaceSel, !loaded);
    const espBtn = q<HTMLButtonElement>(this.root, '[data-act="esp"]');
    setAttr(espBtn, 'aria-pressed', this.esp ? 'true' : 'false');
    setClass(espBtn, 'is-on', this.esp);
    setDisabled(espBtn, !loaded || structure || this.surface === 'none');
    const working = !!this.busy;
    const byId = (a: string): HTMLButtonElement => q<HTMLButtonElement>(this.root, `[data-act="${a}"]`);
    setDisabled(byId('build'), working || !frag);
    setDisabled(byId('minimise'), working || !frag);
    setDisabled(this.methodSel, working || !frag);
    setDisabled(byId('conformers'), working || !frag);
    setDisabled(byId('scan'), working || !frag || !loaded);
    setDisabled(byId('rectify'), working || !frag?.conformers?.length);
    setDisabled(byId('hbonds'), !loaded);
    setDisabled(byId('ortho'), !loaded);
    for (const b of qa<HTMLButtonElement>(this.root, '[data-axis]')) setDisabled(b, !loaded);
    for (const key of ['colour', 'labels']) setDisabled(q<HTMLSelectElement>(this.root, `[data-k="${key}"]`), !loaded);
    setDisabled(q<HTMLSelectElement>(this.root, '[data-k="polymer"]'), !structure || this.display !== 'cartoon');
    setDisabled(byId('ligand'), !structure || !v?.ligands().length);
    setDisabled(byId('reset'), !loaded);
    setDisabled(byId('export'), !loaded);
    const spin = byId('spin');
    setDisabled(spin, !loaded || this.reduced.matches);
    setTitle(spin, this.reduced.matches ? t('Spin is off: the system asks for reduced motion') : t('Spin'));
    setAttr(spin, 'aria-pressed', this.spinning ? 'true' : 'false');
    setClass(spin, 'is-on', this.spinning);
  }

  private paintConformers(): void {
    const frag = this.frag();
    const list = frag?.conformers ?? [];
    const active = this.preview ?? (frag ? activeConformer(frag)?.id ?? null : null);
    const d = [...this.currentMarks()].reverse().find((m) => m.kind === 'dihedral' && m.atoms.every((a) => !/^\d+$/.test(a)));
    const v = this.viewer;
    const names = d && v ? d.atoms.map((a) => v.atomName(v.indexOf(a))).join('-') : '';
    const hint = !frag ? (this.modelObject() ? t('A PDB or CIF model has no conformers.') : '') : t('Build 3D or Conformers... fill this list.');
    this.table.update(list, active, d?.atoms ?? null, names, hint);
  }

  private startPlay(): void {
    window.clearInterval(this.playTimer);
    if (this.reduced.matches) { this.table.setPlaying(false); return; }
    this.table.setPlaying(true);
    this.playTimer = window.setInterval(() => {
      const frag = this.frag();
      if (!frag || !this.isOpen) { this.stopPlay(); return; }
      this.preview = this.table.nextAfter(this.preview ?? activeConformer(frag)?.id ?? null);
      this.queueSync();
    }, PLAY_MS);
  }

  private stopPlay(): void {
    window.clearInterval(this.playTimer);
    this.playTimer = undefined;
    this.table.setPlaying(false);
    if (this.preview) { this.preview = null; this.queueSync(); }
  }

  private async exportConformers(ids: Id[]): Promise<void> {
    const client = this.client, frag = this.frag();
    if (!client || !frag || !ids.length) return;
    try {
      const a = await threeApi.file(client.id, frag.id, 'sdf', ids.join(','));
      const { saveFile } = await import('../app/save-file');
      const r = await saveFile({ name: a.filename || 'conformers.sdf', mime: 'chemical/x-mdl-sdfile', data: a.text, kind: 'SD File' });
      if (r.saved) this.say(t(`Exported ${a.count} conformers to ${r.name}`));
    } catch (e) {
      this.say(t(`Export failed: ${errText(e)}`));
    }
  }

  private paintEnergy(): void {
    const v = this.viewer;
    const name = (a: string): string => (v ? v.atomName(v.indexOf(a)) : a);
    this.energyPane.paintConstraints(this.constraints.map((c) => ({ ...c, names: c.atoms.map(name).join('-') })));
    this.energyPane.paintTerms(this.terms, this.constraints.length ? t('Constraints apply to the next Minimise.') : t('Hold a measurement (the pin beside it) to make it a constraint.'));
  }

  async computeTerms(): Promise<EnergyTerms | null> {
    const client = this.client, frag = this.frag();
    if (!client || !frag) return null;
    this.energyPane.busy(true);
    try {
      this.terms = await threeApi.energy(client.id, frag.id, { conformer: this.preview ?? undefined, method: this.method() });
    } catch (e) {
      this.say(t(`Energy terms: ${errText(e)}`));
    } finally {
      this.energyPane.busy(false);
      this.paintEnergy();
    }
    return this.terms;
  }

  private holdMark(id: string): void {
    const m = this.currentMarks().find((x) => x.id === id);
    if (!m || m.atoms.some((a) => /^\d+$/.test(a))) return;
    const value = m.kind === 'distance' ? Math.round(m.value * 1000) / 1000 : Math.round(m.value * 10) / 10;
    this.constraints = [...this.constraints.filter((c) => c.atoms.join() !== m.atoms.join()), { kind: m.kind, atoms: m.atoms, value }];
    this.setTab('energy');
  }

  private async measureSurface(ask: { probe?: number; solvent?: string; resolution: string }): Promise<void> {
    const client = this.client, frag = this.frag();
    const run = ++this.surfaceRun;
    if (!client || !frag || !frag.conformers?.length) { this.surfacePane.paint(null, this.modelObject() ? t('Areas and volumes are computed for structures drawn on the page.') : t('Build 3D first.')); return; }
    this.surfacePane.paint(null, t('Computing...'));
    try {
      const m = await threeApi.surface(client.id, frag.id, { ...ask, conformer: this.preview ?? undefined });
      if (run === this.surfaceRun) this.surfacePane.paint(m, '');
    } catch (e) {
      if (run === this.surfaceRun) this.surfacePane.paint(null, errText(e));
    }
  }

  private bondAtoms(): string[] | null {
    const marks = this.currentMarks();
    const last = marks[marks.length - 1];
    if (!last || last.atoms.some((a) => /^\d+$/.test(a))) return null;
    if (last.kind === 'dihedral' || last.kind === 'distance') return last.atoms;
    return null;
  }

  private paintBond(): void {
    const box = q(this.root, '.fc-v3d-bond');
    const atoms = this.frag() ? this.bondAtoms() : null;
    setHidden(box, !atoms);
    if (!atoms) return;
    const v = this.viewer;
    setText(q(box, '.fc-v3d-bond-name'), atoms.map((a) => (v ? v.atomName(v.indexOf(a)) : a)).join('-'));
    const last = this.currentMarks()[this.currentMarks().length - 1];
    const val = last.kind === 'dihedral' ? Math.round(last.value) : 0;
    setValue(q<HTMLInputElement>(box, '[data-k="rot"]'), String(val));
    setValue(q<HTMLInputElement>(box, '[data-k="rot-n"]'), String(val));
  }

  private scheduleRotate(value: number): void {
    window.clearTimeout(this.rotateTimer);
    this.rotateTimer = window.setTimeout(() => void this.rotateBond(value), ROTATE_DELAY_MS);
  }

  async rotateBond(value: number, atoms = this.bondAtoms()): Promise<boolean> {
    const client = this.client, frag = this.fragment;
    if (!client || !frag || !atoms) return false;
    const other = q<HTMLInputElement>(this.root, '[data-k="rot-other"]').checked;
    const four = atoms.length === 4;
    try {
      const a = await threeApi.rotate(client.id, frag, atoms, four ? { value, side: other ? 'other' : 'smaller', method: this.method() } : { angle: value, side: other ? 'other' : 'smaller', method: this.method() });
      await untilRev(client, a.rev);
      this.say([four ? t(`Dihedral set to ${a.dihedral?.toFixed(1)}°`) : t(`Turned by ${a.turned.toFixed(1)}°`), t(`${a.moved} atoms moved`), a.energy !== null ? `${a.energy.toFixed(2)} kcal/mol` : '', methodLabel(a.method, a.engine)].filter(Boolean).join(' · '));
      this.queueSync();
      return true;
    } catch (e) {
      this.say(errText(e));
      return false;
    }
  }

  private atomSignature(frag: Fragment): string {
    return Object.keys(frag.atoms).length + ':' + Object.keys(frag.bonds).length;
  }

  private async liveLink(frag: Fragment): Promise<void> {
    const on = q<HTMLInputElement>(this.root, '[data-k="link"]').checked;
    if (!on || this.linking || this.busy || !this.linkSeen.has(frag.id)) return;
    const limit = Math.max(LINK_MIN, Math.min(LINK_MAX, Number(q<HTMLInputElement>(this.root, '[data-k="link-limit"]').value) || LINK_DEFAULT));
    const atoms = Object.keys(frag.atoms).length;
    if (atoms > limit) { this.say(t(`Live link paused: ${atoms} atoms is over the limit of ${limit}.`)); return; }
    this.linking = true;
    try {
      const ok = await this.build();
      if (ok) this.say(t('Live link: rebuilt 3D after the 2D edit.'));
    } finally {
      this.linking = false;
    }
  }

  get linked(): boolean { return q<HTMLInputElement>(this.root, '[data-k="link"]').checked; }

  private markScope(): string { return this.object ?? `f:${this.fragment ?? ''}`; }

  private currentMarks(): Mark[] { return this.marks.get(this.markScope()) ?? []; }

  private paintMarks(): void {
    const v = this.viewer;
    const marks = this.currentMarks();
    const all = v ? v.atoms() : [];
    const usable = v ? marks.map((m) => ({ m, idx: m.atoms.map((a) => v.indexOf(a)) })).filter((x) => x.idx.every((i) => i >= 0)) : [];
    for (const u of usable) {
      const live = measure(u.idx.map((i) => all[i]));
      if (live) u.m.value = Math.round(live.value * 1000) / 1000;
    }
    v?.setMarks(usable.map(({ m, idx }): Mark3d => ({ id: m.id, atoms: idx, text: formatMeasure(m.kind, m.value) })));
    const update = (n: HTMLElement, { m, idx }: { m: Mark; idx: number[] }): void => {
      setText(q(n, '.fc-v3d-mark-atoms'), idx.map((i) => v?.atomName(i) ?? '?').join('-'));
      setText(q(n, '.fc-v3d-mark-v'), formatMeasure(m.kind, m.value));
    };
    patchList(this.marksList, usable, {
      key: ({ m }) => m.id,
      create: (item) => {
        const n = el(`<li><span class="fc-v3d-mark-atoms" translate="no"></span><b class="fc-v3d-mark-v" translate="no"></b><button class="fc-icon-btn is-xs" type="button" data-hold="${escapeHtml(item.m.id)}" title="${escapeHtml(t('Hold at this value when minimising'))}" aria-label="${escapeHtml(t('Hold at this value when minimising'))}">${icon('pin', 12)}</button><button class="fc-icon-btn is-xs" type="button" data-del="${escapeHtml(item.m.id)}" title="${escapeHtml(t('Remove'))}" aria-label="${escapeHtml(t('Remove'))}">${icon('close', 12)}</button></li>`);
        update(n, item);
        return n;
      },
      update,
    });
    const need = MEASURE_ATOMS[this.measureKind];
    const hint = this.picked.length
      ? t(`Picked ${this.picked.length} / ${need}: ${this.picked.map((i) => v?.atomName(i) ?? '?').join('-')}`)
      : t(`Click ${need} atoms to measure`);
    setText(q(this.root, '[data-hint="marks"]'), hint);
    this.paintBond();
    this.paintConformers();
  }

  private act(a: string): void {
    switch (a) {
      case 'close': this.close(); break;
      case 'build': void this.build(); break;
      case 'minimise': void this.minimise(); break;
      case 'conformers': void this.conformers(); break;
      case 'scan': this.scan(); break;
      case 'ligand': this.viewer?.focusLigand(); this.userMoved = true; this.viewChanged(); break;
      case 'reset': this.viewer?.reset(); this.userMoved = true; this.viewChanged(); break;
      case 'spin': this.setSpin(!this.spinning); break;
      case 'esp': this.setEsp(!this.esp); break;
      case 'export': this.toggleMenu(this.menu.hidden !== false); break;
      case 'hbonds': this.setHBonds(!this.hbondsOn); break;
      case 'cancel': void this.cancelJob(); break;
      case 'rectify': void this.rectify(); break;
      case 'ortho': this.setOrtho(!this.viewer?.orthographic); break;
      case 'max': this.setMax(!this.maxed); break;
      case 'side': this.setSide(!this.sideOn); break;
      case 'zoom-in': this.viewer?.zoomBy(1.25); this.userMoved = true; this.viewChanged(); break;
      case 'zoom-out': this.viewer?.zoomBy(0.8); this.userMoved = true; this.viewChanged(); break;
    }
  }

  setMax(on: boolean): void {
    this.maxed = on;
    setClass(this.root, 'is-max', on);
    const b = q<HTMLButtonElement>(this.root, '[data-act="max"]');
    setAttr(b, 'aria-pressed', on ? 'true' : 'false');
    setTitle(b, on ? t('Back to a floating window') : t('Fill the window'));
    setAttr(b, 'aria-label', on ? t('Back to a floating window') : t('Fill the window'));
    if (b.dataset.icon !== (on ? 'restore' : 'max')) { b.dataset.icon = on ? 'restore' : 'max'; b.innerHTML = on ? RESTORE_ICON : icon('maximize', 14); }
    saveLayout({ max: this.maxed, side: this.sideOn });
  }

  setSide(on: boolean): void {
    this.sideOn = on;
    setClass(this.root, 'is-noside', !on);
    const b = q<HTMLButtonElement>(this.root, '[data-act="side"]');
    setAttr(b, 'aria-pressed', on ? 'true' : 'false');
    setTitle(b, on ? t('Hide the 3D tools') : t('Show the 3D tools'));
    setAttr(b, 'aria-label', on ? t('Hide the 3D tools') : t('Show the 3D tools'));
    if (b.dataset.icon !== (on ? 'hide' : 'show')) { b.dataset.icon = on ? 'hide' : 'show'; b.innerHTML = icon(on ? 'collapseRight' : 'collapseLeft', 14); }
    saveLayout({ max: this.maxed, side: this.sideOn });
  }

  setOrtho(on: boolean): void {
    this.viewer?.setProjection(on);
    const b = q<HTMLButtonElement>(this.root, '[data-act="ortho"]');
    setAttr(b, 'aria-pressed', on ? 'true' : 'false');
    setClass(b, 'is-on', on);
    setTitle(b, on ? t('Orthographic projection (on)') : t('Orthographic projection'));
  }

  async cancelJob(): Promise<void> {
    if (!this.job) return;
    try {
      await threeApi.cancel(this.job);
      this.say(t('Cancelling: the conformers made so far are kept.'));
    } catch (e) {
      this.say(errText(e));
    }
  }

  async rectify(): Promise<boolean> {
    const a = await this.engineRun('Repair Hydrogens', (c, f) => threeApi.rectify(c.id, f, { conformer: this.preview ?? undefined, method: this.method() }), (a) => {
      this.engine = a.engine || this.engine;
      return [t(`Hydrogens ${a.before} → ${a.after}, heavy-atom RMSD ${a.rmsd.toFixed(3)} Å`), methodLabel(a.method, a.engine), ...a.warnings.map((w) => t(w.text))].filter(Boolean).join(' · ');
    });
    return !!a;
  }

  private toggleMenu(on: boolean): void {
    if (on) {
      const b = q(this.root, '[data-act="export"]').getBoundingClientRect();
      const r = this.root.getBoundingClientRect();
      this.menu.style.left = `${Math.round(b.right - r.left - 200)}px`;
      this.menu.style.top = `${Math.round(b.bottom - r.top + 4)}px`;
    }
    setHidden(this.menu, !on);
  }

  setDisplay(d: Model3dStyle): void {
    if (d === this.display) return;
    this.display = d;
    this.viewer?.setDisplay(d);
    this.paintControls();
    this.scheduleWrite();
  }

  setSurface(s: SurfaceChoice): void {
    if (s === this.surface) return;
    this.surface = s;
    this.paintControls();
    void this.applySurface();
    this.scheduleWrite();
  }

  setEsp(on: boolean): void {
    if (on === this.esp) return;
    this.esp = on;
    if (on && this.surface === 'none') this.surface = 'vdw';
    this.paintControls();
    void this.applySurface();
    this.scheduleWrite();
  }

  setMeasure(k: MeasureKind): void {
    this.measureKind = k;
    this.picked = this.picked.slice(-MEASURE_ATOMS[k]).slice(0, MEASURE_ATOMS[k] - 1);
    this.viewer?.setPicked(this.picked);
    this.paintControls();
    this.paintMarks();
  }

  setSpin(on: boolean): void {
    const next = on && !this.reduced.matches && !!this.loadedKey;
    if (next === this.spinning) return;
    this.spinning = next;
    this.viewer?.setSpin(next);
    this.paintControls();
    if (!next) this.viewChanged();
  }

  private async applySurface(): Promise<void> {
    const v = this.viewer;
    if (!v) return;
    const run = ++this.espRun;
    const kind = this.surface;
    if (kind === 'none') { setHidden(this.legend, true); await v.setSurface(null); return; }
    let charges: (number | null)[] | null = null;
    if (this.esp && !v.isStructure && this.client && this.fragment) {
      try {
        const c = await threeApi.charges(this.client.id, this.fragment);
        if (run !== this.espRun) return;
        const src = v.source;
        charges = src?.kind === 'mol' ? src.atoms.map((a) => {
          const m = /^(.*):h(\d+)$/.exec(a.id);
          return m ? c.h[m[1]]?.[Number(m[2])] ?? null : c.charges[a.id] ?? null;
        }) : null;
        const lo = Math.min(...(charges ?? []).map((x) => x ?? 0)), hi = Math.max(...(charges ?? []).map((x) => x ?? 0));
        this.espText = t(`ESP (${c.label}): ${methodLabel(c.method, c.engine)}, red ${lo.toFixed(2)} e to blue +${hi.toFixed(2)} e`);
      } catch (e) {
        if (run !== this.espRun) return;
        this.say(t(`Partial charges unavailable: ${errText(e)}`));
      }
    }
    setText(q(this.legend, '.fc-v3d-legend-text'), charges ? this.espText : '');
    setHidden(this.legend, !charges);
    const spec: Surface3d = { kind, color: charges ? 'esp' : 'uniform', opacity: SURFACE_OPACITY };
    await v.setSurface(spec, charges);
  }

  private pick(index: number): void {
    const v = this.viewer;
    if (!v) return;
    if (index < 0) { this.picked = []; v.setPicked([]); this.paintMarks(); return; }
    const need = MEASURE_ATOMS[this.measureKind];
    const at = this.picked.indexOf(index);
    if (at >= 0) this.picked.splice(at, 1);
    else this.picked.push(index);
    if (this.picked.length >= need) {
      const idx = this.picked.slice(0, need);
      const atoms = v.atoms();
      const m = measure(idx.map((i) => atoms[i]));
      if (m) {
        const mark: Mark = { id: newId('k'), kind: m.kind, atoms: idx.map((i) => v.atomId(i)), value: Math.round(m.value * 1000) / 1000 };
        this.marks.set(this.markScope(), [...this.currentMarks(), mark]);
        const names = idx.map((i) => v.atomName(i)).join('-'), shown = formatMeasure(m.kind, m.value);
        this.say(m.kind === 'distance' ? t(`Distance ${names}: ${shown}`) : m.kind === 'angle' ? t(`Angle ${names}: ${shown}`) : t(`Dihedral ${names}: ${shown}`));
        this.scheduleWrite();
      }
      this.lastPicked = idx;
      this.picked = [];
    }
    v.setPicked(this.picked);
    this.paintMarks();
  }

  private removeMark(id: string): void {
    this.marks.set(this.markScope(), this.currentMarks().filter((m) => m.id !== id));
    this.paintMarks();
    this.scheduleWrite();
  }

  measureAtoms(kind: MeasureKind, atoms: string[]): Mark | null {
    const v = this.viewer;
    if (!v) return null;
    const idx = atoms.map((a) => v.indexOf(a));
    if (idx.some((i) => i < 0) || idx.length !== MEASURE_ATOMS[kind]) return null;
    const m = measure(idx.map((i) => v.atoms()[i]));
    if (!m) return null;
    const mark: Mark = { id: newId('k'), kind: m.kind, atoms, value: Math.round(m.value * 1000) / 1000 };
    this.marks.set(this.markScope(), [...this.currentMarks(), mark]);
    this.paintMarks();
    this.scheduleWrite();
    return mark;
  }

  marksNow(): { kind: MeasureKind; atoms: string[]; value: number }[] {
    return this.currentMarks().map((m) => ({ kind: m.kind, atoms: m.atoms, value: m.value }));
  }

  private say(text: string): void { setText(this.status, text); }

  private async engineRun<T>(label: string, fn: (client: DocumentClient, frag: Id) => Promise<T & { rev: number }>, done: (a: T) => string): Promise<T | null> {
    const client = this.client, frag = this.fragment;
    if (!client || !frag || this.busy) return null;
    this.busy = label;
    this.paintControls();
    this.say(`${t(label)}...`);
    try {
      const a = await fn(client, frag);
      await untilRev(client, a.rev);
      this.say(done(a));
      this.queueSync();
      return a;
    } catch (e) {
      this.say(`${t(label)}: ${missingRoute(e) ? t('the engine has no 3D routes yet') : errText(e)}`);
      return null;
    } finally {
      this.busy = '';
      this.paintControls();
    }
  }

  private method(): ForceField { return this.methodSel.value as ForceField; }

  async build(): Promise<boolean> {
    const a = await this.engineRun('Build 3D', (c, f) => threeApi.build(c.id, f, { minimise: true, method: this.method() }), (a) => {
      this.engine = a.engine || this.engine;
      const e = a.conformer?.energy;
      return [t(`Built: ${methodLabel(a.method, a.engine)}`), e !== null && e !== undefined ? `${e.toFixed(2)} kcal/mol` : '', ...a.warnings.map((w) => t(w.text))].filter(Boolean).join(' · ');
    });
    return !!a;
  }

  async minimise(extra: { only?: string[]; constraints?: Constraint3d[]; max_iters?: number; gradient?: number } = {}): Promise<boolean> {
    const only = extra.only ?? (this.energyPane.selOnly.checked && this.fragment ? this.host?.selectedAtoms?.(this.fragment) ?? [] : undefined);
    if (only && !only.length) { this.say(t('Select the atoms to minimise in the drawing, or untick "Only the atoms selected in 2D".')); return false; }
    const constraints = extra.constraints ?? (this.constraints.length ? this.constraints : undefined);
    const settings = { ...this.energyPane.settings(), ...(extra.max_iters ? { max_iters: extra.max_iters } : {}), ...(extra.gradient ? { gradient: extra.gradient } : {}) };
    const a = await this.engineRun('Minimise', (c, f) => threeApi.minimise(c.id, f, { method: this.method(), only, constraints, ...settings, conformer: this.preview ?? undefined }), (a) => {
      this.engine = a.engine || this.engine;
      const r = a.report;
      if (a.terms) this.terms = a.terms;
      if (a.constraints.length) this.constraints = a.constraints.map(({ kind, atoms, value, measured }) => ({ kind, atoms, value, measured }));
      this.paintEnergy();
      const e = r && r.before !== null && r.after !== null ? `${r.before.toFixed(2)} → ${r.after.toFixed(2)} kcal/mol` : '';
      const held = a.constraints.map((c) => `${c.kind} ${c.measured}`).join(', ');
      return [t(`Minimised: ${methodLabel(r?.method ?? this.method(), a.engine)}`), e, r?.converged === false ? t('not converged') : '', held ? t(`held ${held}`) : '', ...a.warnings.map((w) => t(w.text))].filter(Boolean).join(' · ');
    });
    return !!a;
  }

  async conformers(opts?: { n: number; window: number; method: ForceField; seed?: number; threads?: number }): Promise<boolean> {
    if (!this.fragment) return false;
    const ask = opts ?? await askConformers(this.method());
    if (!ask) return false;
    const job = newId('j');
    this.job = job;
    const cancel = q<HTMLButtonElement>(this.root, '[data-act="cancel"]');
    setDisabled(cancel, false);
    try {
      const a = await this.engineRun('Conformers', (c, f) => threeApi.conformers(c.id, f, { n: ask.n, window: ask.window, method: ask.method, seed: ask.seed, threads: ask.threads, job }), (a) => {
        this.engine = a.engine || this.engine;
        const kept = a.embedded !== null ? t(`${a.conformers.length} conformers kept of ${a.embedded}`) : t(`${a.conformers.length} conformers kept`);
        return [kept, methodLabel(a.method, a.engine), ...a.warnings.map((w) => t(w.text))].filter(Boolean).join(' · ');
      });
      return !!a;
    } finally {
      if (this.job === job) this.job = null;
      setDisabled(cancel, true);
    }
  }

  scanAtoms(): string[] | null {
    const v = this.viewer;
    if (!v) return null;
    if (this.picked.length === 4) return this.picked.map((i) => v.atomId(i));
    if (this.lastPicked.length === 4) return this.lastPicked.map((i) => v.atomId(i));
    const d = [...this.currentMarks()].reverse().find((m) => m.kind === 'dihedral');
    return d ? d.atoms : null;
  }

  scan(): void {
    const v = this.viewer, client = this.client, frag = this.fragment;
    if (!v || !client || !frag) return;
    const atoms = this.scanAtoms();
    if (!atoms) {
      this.setMeasure('dihedral');
      this.say(t('Pick four bonded atoms in a row (a dihedral), then Scan.'));
      return;
    }
    const names = atoms.map((a) => v.atomName(v.indexOf(a))).join('-');
    openScan({
      atoms: t(`Dihedral ${names}`),
      method: this.method(),
      run: async (ask, signal) => {
        const a = await threeApi.scan(client.id, frag, atoms, { start: ask.start, end: ask.end, step: ask.step, method: ask.method, store: ask.store, relaxed: ask.relaxed }, signal);
        if (a.changed) await untilRev(client, a.rev);
        this.engine = a.engine || this.engine;
        return a;
      },
      show: (i: number, a: ScanAnswer) => {
        const f = this.frag();
        const c = a.changed ? f?.conformers?.[i] : undefined;
        if (c) void this.showConformer(c.id);
        else this.say(t('Tick Keep each point as a conformer to view the geometries.'));
      },
    });
  }

  async showConformer(id: Id): Promise<void> {
    const client = this.client, frag = this.frag();
    if (!client || !frag || frag.conformer === id || (!frag.conformer && frag.conformers?.[0]?.id === id)) return;
    try {
      const a = await threeApi.active(client.id, frag.id, id);
      await untilRev(client, a.rev);
    } catch (e) {
      if (!missingRoute(e)) { this.say(errText(e)); return; }
      client.commit(t('Show conformer'), [{ op: 'set', path: ['objects', frag.id, 'conformer'], value: id }]);
    }
    this.queueSync();
  }

  png(transparent: boolean): string | null {
    return this.viewer && this.loadedKey ? this.viewer.png(transparent) : null;
  }

  async pngAt(ask: RenderAsk): Promise<{ blob: Blob; width: number; height: number } | null> {
    const v = this.viewer;
    if (!v || !this.loadedKey) return null;
    const { renderPng } = await import('./view3d-render');
    return renderPng(v, ask);
  }

  get ready(): boolean { return !!this.viewer && !!this.loadedKey; }

  async waitReady(ms = 8000): Promise<boolean> {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      if (this.ready && !this.busy) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    return this.ready;
  }

  hbondCount(): number { return this.viewer?.hbonds.length ?? 0; }

  scene(): ReturnType<Scene3dViewer['scene']> | null {
    return this.viewer && this.loadedKey ? this.viewer.scene() : null;
  }

  title(): string {
    const name = this.source.textContent ?? '';
    return name.replace(/\.(pdb|ent|cif|mmcif|sdf|mol)$/i, '') || this.client?.doc.title || 'Molecule';
  }

  exporter: ((kind: ExportKind) => Promise<void>) | null = null;

  private async exportAs(kind: ExportKind): Promise<void> {
    if (this.exporter) await this.exporter(kind);
  }

  private viewChanged(): void {
    if (!this.userMoved || this.spinning) return;
    this.scheduleWrite();
  }

  private scheduleWrite(): void {
    if (!this.object) return;
    window.clearTimeout(this.writeTimer);
    this.writeTimer = window.setTimeout(() => { this.writeTimer = undefined; void this.writeBack(); }, WRITE_DELAY_MS);
  }

  private flushWrite(): void {
    if (this.writeTimer === undefined) return;
    window.clearTimeout(this.writeTimer);
    this.writeTimer = undefined;
    void this.writeBack();
  }

  private async writeBack(): Promise<void> {
    const v = this.viewer, client = this.client, oid = this.object;
    const obj = this.modelObject();
    if (!v || !client || !oid || !obj || !this.loadedKey || this.writing) return;
    this.writing = true;
    try {
      const blob = await trimmedPng(v.png(true));
      const sent = await uploadMedia(client.id, new File([blob], `${oid}-snapshot.png`, { type: 'image/png' }));
      if (this.client !== client || this.object !== oid) return;
      await preload(signedUrl(`/api/documents/${encodeURIComponent(client.id)}/media/${encodeURIComponent(sent.id)}`));
      const now = this.modelObject();
      if (!now) return;
      client.commit(t('Update 3D view'), model3dViewOps(client.doc, now, {
        snapshot: { id: sent.id, media: sent.media },
        camera: v.camera(),
        display: this.display,
        surface: this.surface === 'none' ? undefined : { kind: this.surface, color: this.esp ? 'esp' : 'uniform', opacity: SURFACE_OPACITY },
        labels: this.currentMarks().map((m): Model3dLabel => ({ id: m.id, kind: m.kind, atoms: m.atoms, value: m.value })),
      }), { coalesce: `model3d-view:${oid}` });
    } catch (e) {
      this.say(`${t('Could not update the page snapshot')}: ${errText(e)}`);
    } finally {
      this.writing = false;
      this.userMoved = false;
    }
  }
}

async function trimmedPng(uri: string, pad = 0.06): Promise<Blob> {
  const img = new Image();
  img.src = uri;
  await img.decode();
  const w = img.naturalWidth, h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return (await fetch(uri)).blob();
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] < 8) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return (await fetch(uri)).blob();
  const p = Math.round(Math.max(x1 - x0, y1 - y0) * pad);
  const cx = Math.max(0, x0 - p), cy = Math.max(0, y0 - p);
  const cw = Math.min(w, x1 + p + 1) - cx, ch = Math.min(h, y1 + p + 1) - cy;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  out.getContext('2d')?.drawImage(c, cx, cy, cw, ch, 0, 0, cw, ch);
  return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'));
}

function preload(url: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => { void img.decode?.().catch(() => undefined).then(() => resolve()); };
    img.onerror = () => resolve();
    img.src = url;
  });
}

export interface ViewState {
  snapshot: { id: Id; media: { name: string; mime: string; bytes: number; w?: number; h?: number; sha256?: string } };
  camera: Camera3d;
  display: Model3dStyle;
  surface: Model3dObject['surface'];
  labels: Model3dLabel[];
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function mediaInUse(doc: FormChemDocument, media: Id, except: Id): boolean {
  for (const o of Object.values(doc.objects)) {
    if (o.id === except) continue;
    if ((o.kind === 'image' && o.media === media) || (o.kind === 'model3d' && (o.snapshot === media || ('media' in o.source && o.source.media === media)))) return true;
  }
  return false;
}

export function model3dViewOps(doc: FormChemDocument, obj: Model3dObject, s: ViewState): Op[] {
  const ops: Op[] = [];
  const path = (k: string): (string)[] => ['objects', obj.id, k];
  if (!doc.media) ops.push({ op: 'set', path: ['media'], value: {} });
  ops.push({ op: 'set', path: ['media', s.snapshot.id], value: s.snapshot.media });
  ops.push({ op: 'set', path: path('snapshot'), value: s.snapshot.id });
  const old = obj.snapshot;
  if (old && old !== s.snapshot.id && doc.media?.[old] && !mediaInUse(doc, old, obj.id)) ops.push({ op: 'set', path: ['media', old] });
  if (!same(obj.camera, s.camera)) ops.push({ op: 'set', path: path('camera'), value: s.camera });
  if (obj.display !== s.display) ops.push({ op: 'set', path: path('display'), value: s.display });
  if (!same(obj.surface, s.surface)) ops.push(s.surface ? { op: 'set', path: path('surface'), value: s.surface } : { op: 'set', path: path('surface') });
  const labels = s.labels.length ? s.labels : undefined;
  if (!same(obj.labels, labels)) ops.push(labels ? { op: 'set', path: path('labels'), value: labels } : { op: 'set', path: path('labels') });
  return ops;
}

let panel: View3dPanel | null = null;

export function view3dPanel(): View3dPanel {
  panel ??= new View3dPanel();
  return panel;
}

export const isView3dOpen = (): boolean => !!panel?.isOpen;
