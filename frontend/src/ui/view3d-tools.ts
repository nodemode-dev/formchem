import { dihedral, type P3 } from '../chem/geom3d';
import type { Conformer, Id } from '../engine/model';
import type { Constraint3d, EnergyTerms, Solvent, SurfaceMetrics } from '../engine/three-api';
import { t } from '../i18n';
import { el, escapeHtml, patchList, q, qa, setAttr, setChecked, setClass, setDisabled, setHidden, setText, setTitle, setValue } from './dom';
import { icon } from './icons';

export const KCAL_K = 0.0019872041;
export const KJ_PER_KCAL = 4.184;
export const DEFAULT_T = 298.15;
const h = (s: string): string => escapeHtml(t(s));

export type EnergyUnit = 'kcal' | 'kj';

export function pointOf(conf: Conformer, label: string): P3 | null {
  const m = /^(.*):([hx])(\d+)$/.exec(label);
  const raw = m ? (m[2] === 'h' ? conf.h : (conf as unknown as { expanded?: Record<string, number[][]> }).expanded)?.[m[1]]?.[Number(m[3])] : conf.coords[label];
  return Array.isArray(raw) && raw.length === 3 ? { x: raw[0], y: raw[1], z: raw[2] } : null;
}

export function boltzmann(energies: number[], temperature: number): number[] {
  if (!energies.length) return [];
  const low = Math.min(...energies);
  const kt = KCAL_K * temperature;
  const w = energies.map((e) => Math.exp(-(e - low) / kt));
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / sum);
}

export interface ConformerHost {
  select(id: Id): void;
  play(on: boolean): void;
  exportChecked(ids: Id[]): void;
}

interface ConfRow { c: Conformer; i: number; rel: number | null; pop: number | null; dih: number | null; rmsd: number | null }

export class ConformerTable {
  readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly tempIn: HTMLInputElement;
  private readonly dihHead: HTMLElement;
  private unit: EnergyUnit = 'kcal';
  private temperature = DEFAULT_T;
  private checked = new Set<Id>();
  private playing = false;
  private last: { list: Conformer[]; active: Id | null; dih: string[] | null; names: string } = { list: [], active: null, dih: null, names: '' };

  constructor(private readonly host: ConformerHost) {
    this.root = el(`<div class="fc-v3d-pane" data-pane="confs">
<div class="fc-v3d-pane-bar"><span class="fc-seg" role="radiogroup" aria-label="${h('Energy unit')}"><button type="button" role="radio" data-unit="kcal">kcal/mol</button><button type="button" role="radio" data-unit="kj">kJ/mol</button></span>
<label class="fc-v3d-mini" title="${h('Temperature for the Boltzmann populations')}"><input class="fc-input" type="number" min="1" max="2000" step="1" value="${DEFAULT_T}" aria-label="${h('Temperature (K)')}">K</label>
<button class="fc-icon-btn is-xs" type="button" data-act="play" aria-pressed="false" title="${h('Play through the conformers')}" aria-label="${h('Play through the conformers')}">${icon('play', 12)}</button>
<button class="fc-icon-btn is-xs" type="button" data-act="export-checked" title="${h('Export the ticked conformers as an SD file')}" aria-label="${h('Export the ticked conformers as an SD file')}">${icon('download', 12)}</button></div>
<div class="fc-v3d-thead" aria-hidden="true"><span></span><span>#</span><span>ΔE</span><span>RMSD</span><span class="fc-v3d-dih-head">φ</span><span>%</span></div>
<ol class="fc-v3d-confs fc-v3d-ctable" aria-label="${h('Conformers')}"></ol><p class="fc-v3d-hint" data-hint="confs"></p></div>`);
    this.list = q(this.root, 'ol');
    this.hint = q(this.root, '[data-hint="confs"]');
    this.tempIn = q<HTMLInputElement>(this.root, 'input[type="number"]');
    this.dihHead = q(this.root, '.fc-v3d-dih-head');
    this.root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const unit = target.closest<HTMLElement>('[data-unit]');
      if (unit) { this.unit = unit.dataset.unit === 'kj' ? 'kj' : 'kcal'; this.repaint(); return; }
      const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'play') { this.setPlaying(!this.playing); this.host.play(this.playing); return; }
      if (act === 'export-checked') { this.host.exportChecked(this.last.list.filter((c) => this.checked.has(c.id)).map((c) => c.id)); return; }
      if (target.closest('input[type="checkbox"]')) return;
      const row = target.closest<HTMLElement>('li[data-key]');
      if (row?.dataset.key) this.host.select(row.dataset.key);
    });
    this.list.addEventListener('change', (e) => {
      const box = e.target as HTMLInputElement;
      const id = box.closest<HTMLElement>('li[data-key]')?.dataset.key;
      if (!id) return;
      if (box.checked) this.checked.add(id); else this.checked.delete(id);
      this.paintChrome();
    });
    this.list.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = (e.target as HTMLElement).closest<HTMLElement>('li[data-key]');
      if (row?.dataset.key && e.target === row) { e.preventDefault(); this.host.select(row.dataset.key); }
    });
    this.tempIn.addEventListener('change', () => {
      const v = Number(this.tempIn.value);
      this.temperature = Number.isFinite(v) && v > 0 ? Math.min(2000, v) : DEFAULT_T;
      this.repaint();
    });
  }

  get isPlaying(): boolean { return this.playing; }

  setPlaying(on: boolean): void {
    this.playing = on;
    const b = q<HTMLButtonElement>(this.root, '[data-act="play"]');
    setAttr(b, 'aria-pressed', on ? 'true' : 'false');
    setClass(b, 'is-on', on);
  }

  update(list: Conformer[], active: Id | null, dih: string[] | null, dihNames: string, emptyHint: string): void {
    this.last = { list, active, dih, names: dihNames };
    for (const id of [...this.checked]) if (!list.some((c) => c.id === id)) this.checked.delete(id);
    this.repaint(emptyHint);
  }

  private rows(): ConfRow[] {
    const { list, dih } = this.last;
    const energies = list.map((c) => c.energy);
    const all = energies.every((e): e is number => typeof e === 'number');
    const low = all ? Math.min(...(energies as number[])) : NaN;
    const pops = all ? boltzmann(energies as number[], this.temperature) : [];
    const lowest = all ? list[(energies as number[]).indexOf(low)] : list[0];
    return list.map((c, i) => {
      let d: number | null = null;
      if (dih) {
        const pts = dih.map((a) => pointOf(c, a));
        if (pts.every((p): p is P3 => !!p)) d = dihedral(pts[0], pts[1], pts[2], pts[3]);
      }
      return { c, i, rel: all ? (c.energy as number) - low : null, pop: all ? pops[i] : null, dih: d, rmsd: lowest ? heavyRmsd(c, lowest) : null };
    });
  }

  private repaint(emptyHint = ''): void {
    const k = this.unit === 'kj' ? KJ_PER_KCAL : 1;
    const update = (n: HTMLElement, r: ConfRow): void => {
      setText(q(n, '.fc-v3d-conf-n'), String(r.i + 1));
      setText(q(n, '.fc-v3d-conf-e'), r.rel === null ? '' : (r.rel * k).toFixed(2));
      setText(q(n, '.fc-v3d-conf-r'), r.rmsd === null ? '' : r.rmsd.toFixed(2));
      setText(q(n, '.fc-v3d-conf-d'), r.dih === null ? '' : r.dih.toFixed(0));
      setText(q(n, '.fc-v3d-conf-p'), r.pop === null ? '' : (r.pop * 100).toFixed(1));
      setChecked(q<HTMLInputElement>(n, 'input'), this.checked.has(r.c.id));
      const e = r.c.energy;
      setTitle(n, e === undefined ? r.c.method ?? '' : `${(e * k).toFixed(3)} ${this.unit === 'kj' ? 'kJ/mol' : 'kcal/mol'}, ${r.c.method ?? ''}${r.c.converged === false ? `, ${t('not converged')}` : ''}`);
      setClass(n, 'is-active', r.c.id === this.last.active);
      setAttr(n, 'aria-current', r.c.id === this.last.active ? 'true' : null);
    };
    patchList(this.list, this.rows(), {
      key: (r) => r.c.id,
      create: (r) => {
        const n = el(`<li tabindex="0"><input type="checkbox" aria-label="${h('Include in export')}"><span class="fc-v3d-conf-n" translate="no"></span><span class="fc-v3d-conf-e" translate="no"></span><span class="fc-v3d-conf-r" translate="no"></span><span class="fc-v3d-conf-d" translate="no"></span><span class="fc-v3d-conf-p" translate="no"></span></li>`);
        update(n, r);
        return n;
      },
      update,
    });
    for (const b of qa<HTMLButtonElement>(this.root, '[data-unit]')) {
      const on = b.dataset.unit === this.unit;
      setAttr(b, 'aria-checked', on ? 'true' : 'false');
      setClass(b, 'is-on', on);
    }
    setValue(this.tempIn, String(this.temperature));
    setTitle(this.dihHead, this.last.dih ? t(`Dihedral ${this.last.names} in degrees`) : t('Measure a dihedral to fill this column'));
    const n = this.last.list.length;
    setText(this.hint, n ? t(`ΔE in ${this.unit === 'kj' ? 'kJ/mol' : 'kcal/mol'} from the lowest; RMSD in Å to the lowest (heavy atoms, no alignment beyond centring); populations by Boltzmann at ${this.temperature} K.`) : emptyHint);
    this.paintChrome();
  }

  private paintChrome(): void {
    const n = this.last.list.length;
    setDisabled(q<HTMLButtonElement>(this.root, '[data-act="play"]'), n < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setDisabled(q<HTMLButtonElement>(this.root, '[data-act="export-checked"]'), !this.checked.size);
  }

  nextAfter(id: Id | null): Id | null {
    const list = this.last.list;
    if (!list.length) return null;
    const i = list.findIndex((c) => c.id === id);
    return list[(i + 1) % list.length].id;
  }
}

function heavyRmsd(a: Conformer, b: Conformer): number | null {
  if (a === b) return 0;
  const keys = Object.keys(a.coords).filter((k) => k in b.coords);
  if (!keys.length) return null;
  const ca = centre(keys.map((k) => a.coords[k])), cb = centre(keys.map((k) => b.coords[k]));
  let s = 0;
  for (const k of keys) {
    const p = a.coords[k], r = b.coords[k];
    s += (p[0] - ca[0] - r[0] + cb[0]) ** 2 + (p[1] - ca[1] - r[1] + cb[1]) ** 2 + (p[2] - ca[2] - r[2] + cb[2]) ** 2;
  }
  return Math.sqrt(s / keys.length);
}

function centre(pts: number[][]): number[] {
  const n = pts.length;
  return [0, 1, 2].map((i) => pts.reduce((a, p) => a + p[i], 0) / n);
}

export interface EnergyHost {
  compute(): void;
  removeConstraint(i: number): void;
}

export class EnergyPane {
  readonly root: HTMLElement;
  readonly iters: HTMLInputElement;
  readonly gradient: HTMLInputElement;
  readonly selOnly: HTMLInputElement;
  private readonly cons: HTMLElement;
  private readonly terms: HTMLElement;
  private readonly foot: HTMLElement;

  constructor(private readonly host: EnergyHost) {
    this.root = el(`<div class="fc-v3d-pane" data-pane="energy" hidden>
<div class="fc-v3d-form"><label><span>${h('Max steps')}</span><input class="fc-input" type="number" min="1" max="100000" step="100" value="2000" data-k="iters"></label>
<label><span>${h('RMS gradient')}</span><input class="fc-input" type="number" min="0.000001" max="10" step="0.001" value="0.01" data-k="gradient"></label>
<label class="fc-check"><input type="checkbox" data-k="sel"><span>${h('Only the atoms selected in 2D (the rest held fixed)')}</span></label></div>
<div class="fc-v3d-sub">${h('Constraints')}</div><ul class="fc-v3d-marks fc-v3d-cons" aria-label="${h('Constraints')}"></ul>
<div class="fc-v3d-sub">${h('Energy terms')}<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="terms">${h('Compute')}</button></div>
<ul class="fc-v3d-marks fc-v3d-terms" aria-label="${h('Energy terms')}"></ul><p class="fc-v3d-hint" data-hint="terms"></p></div>`);
    this.iters = q<HTMLInputElement>(this.root, '[data-k="iters"]');
    this.gradient = q<HTMLInputElement>(this.root, '[data-k="gradient"]');
    this.selOnly = q<HTMLInputElement>(this.root, '[data-k="sel"]');
    this.cons = q(this.root, '.fc-v3d-cons');
    this.terms = q(this.root, '.fc-v3d-terms');
    this.foot = q(this.root, '[data-hint="terms"]');
    this.root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-act="terms"]')) this.host.compute();
      const del = target.closest<HTMLElement>('[data-del]');
      if (del) this.host.removeConstraint(Number(del.dataset.del));
    });
  }

  settings(): { max_iters: number; gradient: number } {
    const it = Number(this.iters.value), g = Number(this.gradient.value);
    return { max_iters: Number.isFinite(it) && it >= 1 ? Math.min(100000, Math.round(it)) : 2000, gradient: Number.isFinite(g) && g > 0 ? Math.min(10, g) : 0.01 };
  }

  paintConstraints(list: (Constraint3d & { names: string })[]): void {
    patchList(this.cons, list.map((c, i) => ({ c, i })), {
      key: ({ c, i }) => `${i}:${c.kind}:${c.atoms.join(',')}:${c.value}`,
      create: ({ c, i }) => {
        const unit = c.kind === 'distance' ? ' Å' : '°';
        const n = el(`<li><span class="fc-v3d-mark-atoms" translate="no"></span><b class="fc-v3d-mark-v" translate="no"></b><button class="fc-icon-btn is-xs" type="button" data-del="${i}" title="${h('Remove')}" aria-label="${h('Remove')}">${icon('close', 12)}</button></li>`);
        setText(q(n, '.fc-v3d-mark-atoms'), c.names);
        setText(q(n, '.fc-v3d-mark-v'), `${c.value}${unit}${c.measured !== undefined ? ` (${c.measured})` : ''}`);
        return n;
      },
      update: () => undefined,
    });
  }

  paintTerms(terms: EnergyTerms | null, note: string): void {
    const rows = terms ? [...terms.terms.map((x) => ({ key: x.key, label: t(x.label), v: x.energy })), ...(terms.total !== null ? [{ key: 'total', label: t('Total'), v: terms.total }] : [])] : [];
    patchList(this.terms, rows, {
      key: (r) => r.key,
      create: (r) => {
        const n = el('<li><span class="fc-v3d-mark-atoms"></span><b class="fc-v3d-mark-v" translate="no"></b><span></span></li>');
        setText(q(n, '.fc-v3d-mark-atoms'), r.label);
        setText(q(n, '.fc-v3d-mark-v'), r.v.toFixed(4));
        return n;
      },
      update: (n, r) => { setText(q(n, '.fc-v3d-mark-atoms'), r.label); setText(q(n, '.fc-v3d-mark-v'), r.v.toFixed(4)); },
    });
    const sum = terms?.sum;
    setText(this.foot, terms ? [t(`kcal/mol, ${terms.method}, ${terms.engine}`), sum !== null && sum !== undefined ? t(`terms sum to ${sum.toFixed(4)}`) : '', terms.note ? t(terms.note) : '', note].filter(Boolean).join(' · ') : note);
  }

  busy(on: boolean): void { setDisabled(q<HTMLButtonElement>(this.root, '[data-act="terms"]'), on); }
}

export interface SurfaceHost { measure(ask: { probe?: number; solvent?: string; resolution: string }): void }

export class SurfacePane {
  readonly root: HTMLElement;
  private readonly solvent: HTMLSelectElement;
  private readonly probe: HTMLInputElement;
  private readonly table: HTMLElement;
  private readonly foot: HTMLElement;
  private resolution = 'medium';
  private timer: number | undefined;

  constructor(private readonly host: SurfaceHost) {
    this.root = el(`<div class="fc-v3d-pane" data-pane="surface" hidden>
<div class="fc-v3d-form"><label><span>${h('Solvent')}</span><select class="fc-input" data-k="solvent"><option value="">${h('Custom probe')}</option></select></label>
<label><span>${h('Probe (Å)')}</span><input class="fc-input" type="number" min="0" max="5" step="0.1" value="1.4" data-k="probe"></label>
<span class="fc-seg" role="radiogroup" aria-label="${h('Resolution')}"><button type="button" role="radio" data-res="low">${h('Low')}</button><button type="button" role="radio" data-res="medium">${h('Medium')}</button><button type="button" role="radio" data-res="high">${h('High')}</button></span></div>
<div class="fc-v3d-thead fc-v3d-stable" aria-hidden="true"><span></span><span>Å²</span><span>Å³</span></div>
<ul class="fc-v3d-marks fc-v3d-surf" aria-label="${h('Surface area and volume')}">
<li data-row="vdw"><span>${h('Van der Waals')}</span><b data-v="area" translate="no"></b><b data-v="volume" translate="no"></b></li>
<li data-row="sas"><span>${h('Solvent accessible')}</span><b data-v="area" translate="no"></b><b data-v="volume" translate="no"></b></li>
<li data-row="ses"><span>${h('Solvent excluded')}</span><b data-v="area" translate="no"></b><b data-v="volume" translate="no"></b></li></ul>
<p class="fc-v3d-hint" data-hint="surf"></p></div>`);
    this.solvent = q<HTMLSelectElement>(this.root, '[data-k="solvent"]');
    this.probe = q<HTMLInputElement>(this.root, '[data-k="probe"]');
    this.table = q(this.root, '.fc-v3d-surf');
    this.foot = q(this.root, '[data-hint="surf"]');
    this.solvent.addEventListener('change', () => {
      const o = this.solvent.selectedOptions[0];
      if (o?.dataset.probe) this.probe.value = o.dataset.probe;
      this.ask(0);
    });
    this.probe.addEventListener('input', () => { if (this.solvent.value) this.solvent.value = ''; this.ask(400); });
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-res]');
      if (b?.dataset.res) { this.resolution = b.dataset.res; this.paintRes(); this.ask(0); }
    });
    this.paintRes();
  }

  setSolvents(list: Solvent[]): void {
    if (this.solvent.options.length > 1) return;
    for (const s of list) {
      const o = document.createElement('option');
      o.value = s.key;
      o.dataset.probe = String(s.probe);
      o.textContent = `${t(s.name)} (${s.probe.toFixed(2)} Å)`;
      this.solvent.appendChild(o);
    }
  }

  private paintRes(): void {
    for (const b of qa<HTMLButtonElement>(this.root, '[data-res]')) {
      const on = b.dataset.res === this.resolution;
      setAttr(b, 'aria-checked', on ? 'true' : 'false');
      setClass(b, 'is-on', on);
    }
  }

  ask(delay: number): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      const p = Number(this.probe.value);
      this.host.measure({ resolution: this.resolution, ...(this.solvent.value ? { solvent: this.solvent.value } : { probe: Number.isFinite(p) ? Math.min(5, Math.max(0, p)) : 1.4 }) });
    }, delay);
  }

  paint(m: SurfaceMetrics | null, note: string): void {
    for (const key of ['vdw', 'sas', 'ses'] as const) {
      const row = q(this.table, `[data-row="${key}"]`);
      setText(q(row, '[data-v="area"]'), m ? m[key].area.toFixed(1) : '');
      setText(q(row, '[data-v="volume"]'), m ? m[key].volume.toFixed(1) : '');
    }
    const probe = !m ? '' : m.resolution === 'low' ? t(`Probe ${m.probe} Å, low resolution`) : m.resolution === 'high' ? t(`Probe ${m.probe} Å, high resolution`) : t(`Probe ${m.probe} Å, medium resolution`);
    setText(this.foot, m ? [probe, t('areas by Shrake-Rupley dots (SES area from grid faces), volumes from grid points'), m.radii, m.engine, note].filter(Boolean).join(' · ') : note);
  }
}

export interface ModelHost {
  frame(n: number): void;
  altloc(v: string): void;
  assembly(v: string): void;
  site(on: boolean): void;
  cells(c: [number, number, number]): void;
  part(n: number, on: boolean): void;
}

export class ModelPane {
  readonly root: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly altSel: HTMLSelectElement;
  private readonly asmSel: HTMLSelectElement;
  private readonly parts: HTMLElement;
  private readonly foot: HTMLElement;

  constructor(private readonly host: ModelHost) {
    this.root = el(`<div class="fc-v3d-pane" data-pane="model" hidden>
<div class="fc-v3d-form" data-group="protein"><label data-row="frames"><span>${h('Model')}</span><input type="range" min="1" max="1" step="1" value="1" aria-label="${h('Model')}"><b class="fc-v3d-frame-n" translate="no"></b></label>
<label data-row="altloc"><span>${h('Alternate location')}</span><select class="fc-input"></select></label>
<label data-row="assembly"><span>${h('Assembly')}</span><select class="fc-input"></select></label>
<label class="fc-check" data-row="site"><input type="checkbox"><span>${h('Binding site: residues within 5 Å of the ligand as sticks, with hydrogen bonds')}</span></label></div>
<div class="fc-v3d-form" data-group="crystal"><label><span>${h('Cells a, b, c')}</span><span class="fc-v3d-cells"><input class="fc-input" type="number" min="1" max="4" value="1" data-c="0" aria-label="a"><input class="fc-input" type="number" min="1" max="4" value="1" data-c="1" aria-label="b"><input class="fc-input" type="number" min="1" max="4" value="1" data-c="2" aria-label="c"></span></label>
<div class="fc-v3d-parts"></div></div>
<p class="fc-v3d-hint" data-hint="model"></p></div>`);
    this.slider = q<HTMLInputElement>(this.root, 'input[type="range"]');
    this.altSel = q<HTMLSelectElement>(this.root, '[data-row="altloc"] select');
    this.asmSel = q<HTMLSelectElement>(this.root, '[data-row="assembly"] select');
    this.parts = q(this.root, '.fc-v3d-parts');
    this.foot = q(this.root, '[data-hint="model"]');
    this.slider.addEventListener('input', () => { setText(q(this.root, '.fc-v3d-frame-n'), `${this.slider.value} / ${this.slider.max}`); this.host.frame(Number(this.slider.value) - 1); });
    this.altSel.addEventListener('change', () => this.host.altloc(this.altSel.value));
    this.asmSel.addEventListener('change', () => this.host.assembly(this.asmSel.value));
    q<HTMLInputElement>(this.root, '[data-row="site"] input').addEventListener('change', (e) => this.host.site((e.target as HTMLInputElement).checked));
    for (const c of qa<HTMLInputElement>(this.root, '[data-c]')) {
      c.addEventListener('change', () => {
        const v = qa<HTMLInputElement>(this.root, '[data-c]').map((x) => Math.min(4, Math.max(1, Math.round(Number(x.value) || 1))));
        this.host.cells([v[0], v[1], v[2]]);
      });
    }
    this.parts.addEventListener('change', (e) => {
      const box = e.target as HTMLInputElement;
      if (box.dataset.part) this.host.part(Number(box.dataset.part), box.checked);
    });
  }

  private options(sel: HTMLSelectElement, items: { value: string; label: string }[], value: string): void {
    const key = items.map((i) => `${i.value}=${i.label}`).join('|');
    if (sel.dataset.key !== key) {
      sel.dataset.key = key;
      sel.replaceChildren(...items.map((i) => { const o = document.createElement('option'); o.value = i.value; o.textContent = i.label; return o; }));
    }
    setValue(sel, value);
  }

  showProtein(p: { frames: number; frame: number; altlocs: string[]; altloc: string | null; assemblies: { id: string; chains: string[]; copies: number }[]; assembly: string; ligand: boolean; site: boolean } | null): void {
    const g = q(this.root, '[data-group="protein"]');
    setHidden(g, !p);
    if (!p) return;
    setHidden(q(this.root, '[data-row="frames"]'), p.frames < 2);
    this.slider.max = String(Math.max(1, p.frames));
    setValue(this.slider, String(p.frame + 1));
    setText(q(this.root, '.fc-v3d-frame-n'), `${p.frame + 1} / ${p.frames}`);
    setHidden(q(this.root, '[data-row="altloc"]'), !p.altlocs.length);
    this.options(this.altSel, p.altlocs.map((a) => ({ value: a, label: a })), p.altloc ?? '');
    setHidden(q(this.root, '[data-row="assembly"]'), !p.assemblies.length);
    this.options(this.asmSel, [{ value: 'asym', label: t('Asymmetric unit') }, ...p.assemblies.map((a) => ({ value: a.id, label: t(`Assembly ${a.id}: ${a.copies} copies of ${a.chains.join(', ')}`) }))], p.assembly);
    setHidden(q(this.root, '[data-row="site"]'), !p.ligand);
    setChecked(q<HTMLInputElement>(this.root, '[data-row="site"] input'), p.site);
  }

  showCrystal(c: { parts: number[]; hidden: number[]; cells: number[] } | null): void {
    const g = q(this.root, '[data-group="crystal"]');
    setHidden(g, !c);
    if (!c) return;
    qa<HTMLInputElement>(this.root, '[data-c]').forEach((x, i) => setValue(x, String(c.cells[i] ?? 1)));
    patchList(this.parts, c.parts, {
      key: (p) => String(p),
      create: (p) => {
        const n = el(`<label class="fc-check"><input type="checkbox" data-part="${p}"><span></span></label>`);
        setText(q(n, 'span'), t(`Disorder part ${p}`));
        setChecked(q<HTMLInputElement>(n, 'input'), !c.hidden.includes(p));
        return n;
      },
      update: (n, p) => setChecked(q<HTMLInputElement>(n, 'input'), !c.hidden.includes(p)),
    });
  }

  say(text: string): void { setText(this.foot, text); }
}
