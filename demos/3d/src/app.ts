import { conformerMolblock } from '../../../frontend/src/chem/conformer-mol';
import { fragmentCounts, hillRuns, quickFormula } from '../../../frontend/src/chem/formula';
import { formatMeasure, measure, MEASURE_ATOMS, type MeasureKind } from '../../../frontend/src/chem/geom3d';
import { averageMass } from '../../../frontend/src/chem/stoich';
import type { Fragment, Model3dStyle } from '../../../frontend/src/engine/model';
import { t } from '../../../frontend/src/i18n';
import { escapeHtml, q, qa, setAttr, setClass, setDisabled, setHidden, setHtml, setText, setTitle, setValue } from '../../../frontend/src/ui/dom';
import { icon } from '../../../frontend/src/ui/icons';
import { SETTINGS_EVENT } from '../../../frontend/src/ui/themes';
import { load3dmol, webglAvailable } from '../../../frontend/src/ui/view3d-lib';
import { Scene3dViewer, type Mark3d, type Surface3d } from '../../../frontend/src/ui/view3d-viewer';
import { toast } from '../../../frontend/src/ui/toast';
import { mountDemoChrome } from '../../shared/chrome';
import baked from './structures.json';

interface Row { id: string; energy: number; relative: number; population: number }
interface Baked { name: string; note: string; smiles: string; fragment: Fragment; table: Row[]; method: string; engine: string }
interface Mark { id: number; kind: MeasureKind; atoms: number[]; value: number }

const DATA = baked as unknown as { baked_with: string; structures: Baked[] };
const REDUCED = '(prefers-reduced-motion: reduce)';
const SURFACE_OPACITY = 0.72;
const STYLES: Array<[Model3dStyle, string]> = [['ballstick', 'Ball and stick'], ['stick', 'Stick'], ['wire', 'Wire'], ['spacefill', 'Spacefill']];
const SURFACES: Array<[Surface3d['kind'] | 'none', string]> = [['none', 'None'], ['vdw', 'VDW'], ['sas', 'SAS'], ['ses', 'SES']];
const KINDS: Array<[MeasureKind, string]> = [['distance', 'Distance'], ['angle', 'Angle'], ['dihedral', 'Dihedral']];
const MAX_MARKS = 12;

const formulaHtml = (frag: Fragment): string =>
  hillRuns(fragmentCounts(frag)).map((r) => (r.sub ? `<sub>${escapeHtml(r.t)}</sub>` : r.sup ? `<sup>${escapeHtml(r.t)}</sup>` : escapeHtml(r.t))).join('');

const seg = (attr: string, items: Array<[string, string]>, two = false): string =>
  `<div class="fc-d3-seg${two ? ' is-two' : ''}" role="group">${items.map(([id, label]) => `<button type="button" data-${attr}="${id}" aria-pressed="false">${escapeHtml(t(label))}</button>`).join('')}</div>`;

function structureCard(s: Baked, i: number): string {
  return `<button class="fc-d3-card" type="button" data-pick="${i}" aria-pressed="false">
<span class="fc-d3-card-name">${escapeHtml(t(s.name))}</span>
<span class="fc-d3-card-note">${escapeHtml(t(s.note))}</span>
<span class="fc-d3-card-formula" translate="no">${formulaHtml(s.fragment)}</span>
</button>`;
}

const markRow = (slot: number): string => `<li class="fc-d3-mark" data-slot="${slot}" hidden><span class="fc-d3-mark-text" translate="no"></span><button class="fc-icon-btn is-sm" type="button" data-unmark="${slot}" aria-label="${escapeHtml(t('Remove this measurement'))}" title="${escapeHtml(t('Remove this measurement'))}">${icon('close', 12)}</button></li>`;

export function startDemo(): void {
  const chrome = mountDemoChrome({
    title: t('3D demo'),
    workspace: `<nav class="fc-d3-list" aria-label="${escapeHtml(t('Structures'))}">${DATA.structures.map(structureCard).join('')}</nav>
<div class="fc-d3-stage"><div class="fc-d3-gl"></div><p class="fc-d3-empty">${escapeHtml(t('Loading the 3D viewer...'))}</p><p class="fc-d3-status" aria-live="polite"></p></div>
<aside class="fc-d3-side fc-ap" aria-label="${escapeHtml(t('3D controls'))}">
<div class="fc-ap-head"><span class="fc-ap-title">${escapeHtml(t('3D View'))}</span></div>
<div class="fc-ap-body">
<h3 class="fc-d3-h">${escapeHtml(t('Style'))}</h3>${seg('style', STYLES, true)}
<h3 class="fc-d3-h">${escapeHtml(t('Surface'))}</h3>${seg('surface', SURFACES)}
<p class="fc-demo-method">${escapeHtml(t('Surfaces are drawn in one colour here. Colouring by electrostatic potential needs partial charges from the engine.'))}</p>
<h3 class="fc-d3-h">${escapeHtml(t('Conformer'))}</h3>
<select class="fc-d3-conf" aria-label="${escapeHtml(t('Conformer'))}"></select>
<h3 class="fc-d3-h">${escapeHtml(t('Measure'))}</h3>${seg('kind', KINDS)}
<p class="fc-d3-pick">${escapeHtml(t('Click atoms in the viewer to measure.'))}</p>
<ul class="fc-d3-marks">${Array.from({ length: MAX_MARKS }, (_, i) => markRow(i)).join('')}</ul>
<button class="fc-btn fc-btn-sm fc-btn-ghost fc-d3-clear" type="button" disabled>${escapeHtml(t('Clear measurements'))}</button>
<dl class="fc-ap-rows fc-d3-info">
<div class="fc-ap-row"><dt>${escapeHtml(t('Formula'))}</dt><dd class="fc-ap-val" data-info="formula" translate="no"></dd></div>
<div class="fc-ap-row"><dt>${escapeHtml(t('Average mass'))}</dt><dd class="fc-ap-val" data-info="mass" translate="no"></dd></div>
<div class="fc-ap-row"><dt>${escapeHtml(t('Energy'))}</dt><dd class="fc-ap-val" data-info="energy" translate="no"></dd></div>
<div class="fc-ap-row"><dt>${escapeHtml(t('Population'))}</dt><dd class="fc-ap-val" data-info="population" translate="no"></dd></div>
</dl>
<p class="fc-demo-method" data-info="method"></p>
</div>
</aside>`,
    tools: [
      { id: 'spin', icon: 'rotate', label: t('Spin'), run: () => setSpin(!spinning) },
      { id: 'reset', icon: 'fitView', label: t('Reset the view'), run: () => { viewer?.reset(); } },
      { id: 'png', icon: 'fileImage', label: t('Save the view as PNG'), text: 'PNG', run: () => snapshot() },
    ],
  });
  const ws = chrome.workspace;
  setClass(ws, 'fc-d3', true);
  const gl = q(ws, '.fc-d3-gl');
  const empty = q(ws, '.fc-d3-empty');
  const status = q(ws, '.fc-d3-status');
  const conf = q<HTMLSelectElement>(ws, '.fc-d3-conf');
  const clear = q<HTMLButtonElement>(ws, '.fc-d3-clear');
  const spinBtn = chrome.button('spin');
  const reduced = window.matchMedia(REDUCED);

  let viewer: Scene3dViewer | null = null;
  let current = 0;
  let style: Model3dStyle = 'ballstick';
  let surface: Surface3d['kind'] | 'none' = 'none';
  let kind: MeasureKind = 'distance';
  let picked: number[] = [];
  let spinning = false;
  let nextMark = 1;
  const confOf = DATA.structures.map((s) => s.table[0]?.id ?? '');
  const marksOf: Mark[][] = DATA.structures.map(() => []);

  const say = (text: string): void => setText(status, text);

  function syncSeg(attr: string, value: string): void {
    for (const b of qa<HTMLButtonElement>(ws, `[data-${attr}]`)) {
      const on = b.dataset[attr] === value;
      setClass(b, 'is-on', on);
      setAttr(b, 'aria-pressed', on ? 'true' : 'false');
    }
  }

  function syncSpin(): void {
    setClass(spinBtn, 'is-on', spinning);
    setAttr(spinBtn, 'aria-pressed', spinning ? 'true' : 'false');
    setDisabled(spinBtn, !viewer || reduced.matches);
    setTitle(spinBtn, reduced.matches ? t('Spin is off: the system asks for reduced motion') : t('Spin'));
  }

  function setSpin(on: boolean): void {
    spinning = on && !reduced.matches && !!viewer;
    viewer?.setSpin(spinning);
    syncSpin();
  }

  function paintMarks(): void {
    const list = marksOf[current];
    qa<HTMLElement>(ws, '.fc-d3-mark').forEach((li, i) => {
      const m = list[i];
      setHidden(li, !m);
      setText(q(li, '.fc-d3-mark-text'), m ? `${t(m.kind === 'distance' ? 'Distance' : m.kind === 'angle' ? 'Angle' : 'Dihedral')} ${m.atoms.map((a) => viewer?.atomName(a) ?? '').join('-')}: ${formatMeasure(m.kind, m.value)}` : '');
    });
    setDisabled(clear, list.length === 0);
    const marks: Mark3d[] = list.map((m) => ({ id: String(m.id), atoms: m.atoms, text: formatMeasure(m.kind, m.value) }));
    viewer?.setMarks(marks);
  }

  function pick(index: number): void {
    const v = viewer;
    if (!v) return;
    const at = picked.indexOf(index);
    if (at >= 0) picked.splice(at, 1);
    else picked.push(index);
    const need = MEASURE_ATOMS[kind];
    if (picked.length >= need) {
      const idx = picked.slice(0, need);
      const m = measure(idx.map((i) => v.atoms()[i]));
      if (m) {
        const list = marksOf[current];
        if (list.length >= MAX_MARKS) list.shift();
        list.push({ id: nextMark++, kind: m.kind, atoms: idx, value: m.value });
        const names = idx.map((i) => v.atomName(i)).join('-'), shown = formatMeasure(m.kind, m.value);
        say(m.kind === 'distance' ? t(`Distance ${names}: ${shown}`) : m.kind === 'angle' ? t(`Angle ${names}: ${shown}`) : t(`Dihedral ${names}: ${shown}`));
      }
      picked = [];
    } else {
      say(t(`Picked ${picked.length} of ${need} atoms.`));
    }
    v.setPicked(picked);
    paintMarks();
  }

  async function paintSurface(): Promise<void> {
    if (!viewer) return;
    await viewer.setSurface(surface === 'none' ? null : { kind: surface, color: 'uniform', opacity: SURFACE_OPACITY });
  }

  function info(): void {
    const s = DATA.structures[current];
    const row = s.table.find((r) => r.id === confOf[current]) ?? s.table[0];
    const counts = fragmentCounts(s.fragment);
    const mass = averageMass(counts.counts);
    setHtml(q(ws, '[data-info="formula"]'), formulaHtml(s.fragment), quickFormula(s.fragment));
    setText(q(ws, '[data-info="mass"]'), mass === null ? '–' : `${mass.toFixed(2)} g/mol`);
    setText(q(ws, '[data-info="energy"]'), row ? `${row.energy.toFixed(2)} kcal/mol (+${row.relative.toFixed(2)})` : '–');
    setText(q(ws, '[data-info="population"]'), row ? `${(row.population * 100).toFixed(1)} % at 298 K` : '–');
    setText(q(ws, '[data-info="method"]'), t(`Conformers from the engine's 3D services at build time: ${s.method} (${s.engine}), ${DATA.baked_with}. Formula and mass from the window's chem/formula.ts and chem/stoich.ts.`));
    setHtml(conf, s.table.map((r, i) => `<option value="${escapeHtml(r.id)}">${escapeHtml(t(`Conformer ${i + 1}: +${r.relative.toFixed(2)} kcal/mol`))}</option>`).join(''), `${current}:${s.table.map((r) => r.id).join(',')}`);
    setValue(conf, confOf[current]);
    setDisabled(conf, s.table.length < 2);
    qa<HTMLButtonElement>(ws, '[data-pick]').forEach((b, i) => {
      setClass(b, 'is-on', i === current);
      setAttr(b, 'aria-pressed', i === current ? 'true' : 'false');
    });
  }

  function load(): void {
    const v = viewer;
    const s = DATA.structures[current];
    const c = s.fragment.conformers?.find((x) => x.id === confOf[current]);
    info();
    if (!v || !c) return;
    const block = conformerMolblock(s.fragment, c);
    if (!block) return;
    picked = [];
    v.load({ kind: 'mol', text: block.text, atoms: block.atoms }, style);
    paintMarks();
    void paintSurface();
    if (spinning) v.setSpin(true);
    say(t(`${s.name}: ${block.atoms.length} atoms.`));
  }

  function snapshot(): void {
    const v = viewer;
    if (!v) return;
    const a = document.createElement('a');
    a.href = v.png(false);
    a.download = `formchem-demo-${DATA.structures[current].name.toLowerCase()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast(t('Saved the view as PNG.'));
  }

  ws.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('button') : null;
    if (!b || b.disabled) return;
    if (b.dataset.pick !== undefined) { current = Number(b.dataset.pick); load(); return; }
    if (b.dataset.style) { style = b.dataset.style as Model3dStyle; syncSeg('style', style); viewer?.setDisplay(style); return; }
    if (b.dataset.surface) { surface = b.dataset.surface as Surface3d['kind'] | 'none'; syncSeg('surface', surface); void paintSurface(); return; }
    if (b.dataset.kind) { kind = b.dataset.kind as MeasureKind; syncSeg('kind', kind); picked = []; viewer?.setPicked([]); say(t(`Pick ${MEASURE_ATOMS[kind]} atoms.`)); return; }
    if (b.dataset.unmark !== undefined) { marksOf[current].splice(Number(b.dataset.unmark), 1); paintMarks(); return; }
    if (b === clear) { marksOf[current] = []; picked = []; viewer?.setPicked([]); paintMarks(); }
  });
  conf.addEventListener('change', () => { confOf[current] = conf.value; marksOf[current] = []; load(); });
  reduced.addEventListener('change', () => { if (reduced.matches) setSpin(false); syncSpin(); });

  syncSeg('style', style);
  syncSeg('surface', surface);
  syncSeg('kind', kind);
  info();
  syncSpin();
  chrome.setHint(t('Drag to rotate, scroll to zoom. Pick a structure on the left; click atoms to measure distances, angles and dihedrals.'));

  if (!webglAvailable()) {
    setText(empty, t('This browser has WebGL turned off, so the 3D viewer cannot start.'));
    chrome.reveal();
    return;
  }
  load3dmol().then((lib) => {
    const v = new Scene3dViewer(gl, lib, { pick: (i) => pick(i), view: () => undefined });
    viewer = v;
    v.setBackground(getComputedStyle(gl).backgroundColor);
    load();
    setHidden(empty, true);
    syncSpin();
    chrome.reveal();
    new ResizeObserver(() => v.resize()).observe(gl);
    document.addEventListener(SETTINGS_EVENT, () => v.setBackground(getComputedStyle(gl).backgroundColor));
  }).catch((e: unknown) => {
    setText(empty, t(`The 3D viewer could not start: ${e instanceof Error ? e.message : String(e)}`));
    chrome.reveal();
  });
}
