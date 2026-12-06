import '../styles/reference.css';
import { commands, type CommandDef } from '../commands/registry';
import { t } from '../i18n';
import { get } from '../io/api';
import { el, escapeHtml, overlayRoot, q, qa, setAttr, setClass, setHidden, setStyleVar, setText, setValue } from './dom';
import { icon } from './icons';
import { ELEMENTS, ELEMENT_SOURCE, ISOTOPE_SOURCE, RADII_SOURCE, WEIGHT_INTERVALS, WEIGHT_SOURCE, type ElementInfo } from './periodic-table-data';

interface Isotope { mass_number: number; mass: number; abundance: number }
interface EngineElement { z: number; weight: number; covalent: number; vdw: number; isotopes: Isotope[] }
type ColourBy = 'block' | 'phase' | 'en' | 'weight' | 'covalent';

const ORGANIC = new Set(['B', 'C', 'N', 'O', 'P', 'S', 'F', 'Cl', 'Br', 'I']);
const BLOCK_HUE: Record<string, number> = {
  Nonmetal: 145, 'Noble gas': 275, 'Alkali metal': 15, 'Alkaline earth metal': 35, Metalloid: 175, Halogen: 195,
  'Post-transition metal': 230, 'Transition metal': 210, Lanthanide: 320, Actinide: 345,
};
const PHASE_HUE: Record<string, number> = { Gas: 200, Liquid: 30, Solid: 220, 'Expected solid': 260 };
const COLOUR_BY: { key: ColourBy; label: string }[] = [
  { key: 'block', label: 'Element family' },
  { key: 'phase', label: 'State at 25 °C' },
  { key: 'en', label: 'Electronegativity (Pauling)' },
  { key: 'weight', label: 'Atomic weight' },
  { key: 'covalent', label: 'Covalent radius' },
];
const h = (s: string): string => escapeHtml(t(s));

export function insertSmiles(symbol: string): string {
  return ORGANIC.has(symbol) ? symbol : `[${symbol}]`;
}

export function weightText(e: ElementInfo, engine?: EngineElement): string {
  const iv = WEIGHT_INTERVALS[e.symbol];
  if (iv) return `[${iv[0]}, ${iv[1]}]`;
  return engine ? String(engine.weight) : '';
}

function markup(): string {
  const cells = ELEMENTS.map((e) => `<button type="button" class="fc-pt-cell" data-z="${e.z}" style="grid-row:${e.row};grid-column:${e.col}" aria-label="${escapeHtml(t(e.name))}"><span class="fc-pt-z" translate="no">${e.z}</span><b translate="no">${e.symbol}</b></button>`).join('');
  return `<section class="fc-pt" role="dialog" aria-label="${h('Periodic Table')}" hidden>
<header class="fc-pt-head" data-drag>${icon('periodicTable', 16)}<span class="fc-pt-title">${h('Periodic Table')}</span>
<input class="fc-input fc-pt-search" type="search" placeholder="${h('Find by name or symbol')}" aria-label="${h('Find by name or symbol')}">
<select class="fc-input fc-pt-colour" aria-label="${h('Colour by')}">${COLOUR_BY.map((c) => `<option value="${c.key}">${h(c.label)}</option>`).join('')}</select>
<button class="fc-icon-btn is-sm" type="button" data-act="about" aria-pressed="false" title="${h('About the data')}" aria-label="${h('About the data')}">${icon('info', 14)}</button>
<button class="fc-icon-btn is-sm" type="button" data-act="close" title="${h('Close')}" aria-label="${h('Close')}">${icon('close', 14)}</button></header>
<div class="fc-pt-body"><div class="fc-pt-grid" role="grid">${cells}</div>
<aside class="fc-pt-detail" aria-live="polite">
<div class="fc-pt-big"><span class="fc-pt-big-sym" translate="no"></span><span class="fc-pt-big-name"></span></div>
<dl class="fc-pt-props">
<dt>${h('Atomic number')}</dt><dd data-f="z"></dd><dt>${h('Atomic weight')}</dt><dd data-f="weight"></dd>
<dt>${h('Group, period')}</dt><dd data-f="place"></dd><dt>${h('Family')}</dt><dd data-f="block"></dd>
<dt>${h('Electron configuration')}</dt><dd data-f="config" translate="no"></dd><dt>${h('Electronegativity (Pauling)')}</dt><dd data-f="en"></dd>
<dt>${h('Oxidation states')}</dt><dd data-f="ox" translate="no"></dd><dt>${h('State at 25 °C')}</dt><dd data-f="phase"></dd>
<dt>${h('Covalent radius')}</dt><dd data-f="rcov"></dd><dt>${h('Van der Waals radius')}</dt><dd data-f="rvdw"></dd></dl>
<div class="fc-pt-sub">${h('Natural isotopes')}</div><ul class="fc-pt-iso"></ul>
<button class="fc-btn fc-btn-sm" type="button" data-act="insert">${icon('plus', 14)}<span>${h('Insert in Drawing')}</span></button></aside>
<div class="fc-pt-about" hidden><div class="fc-pt-sub">${h('Sources and versions')}</div><ul class="fc-pt-sources"></ul></div></div>
</section>`;
}

export class PeriodicTableWindow {
  readonly root: HTMLElement;
  private engine = new Map<number, EngineElement>();
  private engineName = '';
  private loading: Promise<void> | null = null;
  private shown = 6;
  private colour: ColourBy = 'block';

  constructor() {
    this.root = el(markup());
    overlayRoot().appendChild(this.root);
    const grid = q(this.root, '.fc-pt-grid');
    grid.addEventListener('pointerover', (e) => { const z = this.cellZ(e.target); if (z) this.show(z); });
    grid.addEventListener('focusin', (e) => { const z = this.cellZ(e.target); if (z) this.show(z); });
    grid.addEventListener('click', (e) => { const z = this.cellZ(e.target); if (z) { this.show(z); if (e.detail >= 2) void this.insert(); } });
    grid.addEventListener('keydown', (e) => this.arrow(e));
    this.root.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'close') this.close();
      else if (act === 'insert') void this.insert();
      else if (act === 'about') this.toggleAbout();
    });
    this.root.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); } });
    q<HTMLInputElement>(this.root, '.fc-pt-search').addEventListener('input', (e) => this.search((e.target as HTMLInputElement).value));
    q<HTMLSelectElement>(this.root, '.fc-pt-colour').addEventListener('change', (e) => { this.colour = (e.target as HTMLSelectElement).value as ColourBy; this.paintColours(); });
    this.drag();
    this.paintColours();
    this.paintAbout();
  }

  get isOpen(): boolean { return !this.root.hidden; }

  open(focus?: string): void {
    setHidden(this.root, false);
    this.loading ??= this.load();
    const found = focus ? ELEMENTS.find((e) => e.symbol.toLowerCase() === focus.toLowerCase()) : null;
    this.show(found?.z ?? this.shown);
    q<HTMLElement>(this.root, `[data-z="${this.shown}"]`).focus();
  }

  close(): void { setHidden(this.root, true); }

  private async load(): Promise<void> {
    try {
      const r = await get<{ elements: EngineElement[]; engine: string }>('/api/elements');
      for (const e of r.elements) this.engine.set(e.z, e);
      this.engineName = r.engine;
      this.show(this.shown);
      this.paintColours();
      this.paintAbout();
    } catch {
      this.loading = null;
    }
  }

  private cellZ(target: EventTarget | null): number {
    const b = (target as HTMLElement | null)?.closest<HTMLElement>('[data-z]');
    return b ? Number(b.dataset.z) : 0;
  }

  private arrow(e: KeyboardEvent): void {
    const moves: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    if (e.key === 'Enter') { e.preventDefault(); void this.insert(); return; }
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    const cur = ELEMENTS[this.shown - 1];
    let best: ElementInfo | null = null, bestD = Infinity;
    for (const x of ELEMENTS) {
      const dr = x.row - cur.row, dc = x.col - cur.col;
      if (m[0] && Math.sign(dr) !== m[0]) continue;
      if (m[1] && (Math.sign(dc) !== m[1] || dr !== 0)) continue;
      const d = Math.abs(dr) * 10 + Math.abs(dc);
      if (d < bestD) { bestD = d; best = x; }
    }
    if (best) { this.show(best.z); q<HTMLElement>(this.root, `[data-z="${best.z}"]`).focus(); }
  }

  private search(text: string): void {
    const s = text.trim().toLowerCase();
    for (const b of qa<HTMLElement>(this.root, '[data-z]')) {
      const e = ELEMENTS[Number(b.dataset.z) - 1];
      setClass(b, 'is-dim', !!s && !e.symbol.toLowerCase().startsWith(s) && !e.name.toLowerCase().includes(s));
    }
    const hit = s ? ELEMENTS.find((e) => e.symbol.toLowerCase() === s) ?? ELEMENTS.find((e) => e.name.toLowerCase().startsWith(s)) : null;
    if (hit) this.show(hit.z);
  }

  show(z: number): void {
    const e = ELEMENTS[z - 1];
    if (!e) return;
    const prev = this.shown;
    this.shown = z;
    setClass(q(this.root, `[data-z="${prev}"]`), 'is-on', false);
    setClass(q(this.root, `[data-z="${z}"]`), 'is-on', true);
    const x = this.engine.get(z);
    const f = (k: string, v: string): void => setText(q(this.root, `[data-f="${k}"]`), v);
    setText(q(this.root, '.fc-pt-big-sym'), e.symbol);
    setText(q(this.root, '.fc-pt-big-name'), t(e.name));
    f('z', String(e.z));
    f('weight', weightText(e, x));
    f('place', e.group ? t(`group ${e.group}, period ${e.period}`) : t(`period ${e.period}, f-block`));
    f('block', t(e.block));
    f('config', e.config);
    f('en', e.en === null ? t('no value') : e.en.toFixed(2));
    f('ox', e.oxidation || t('none listed'));
    f('phase', t(e.phase));
    f('rcov', x ? `${x.covalent.toFixed(2)} Å` : '');
    f('rvdw', x ? `${x.vdw.toFixed(2)} Å` : '');
    const iso = q(this.root, '.fc-pt-iso');
    const list = x?.isotopes ?? [];
    iso.replaceChildren(...(list.length ? list : [null]).map((i) => {
      const li = document.createElement('li');
      li.textContent = i ? t(`${i.mass_number}${e.symbol}: ${i.mass.toFixed(6)} u, ${i.abundance}%`) : x ? t('No stable or long-lived natural isotope.') : '';
      return li;
    }));
  }

  private paintColours(): void {
    const values = ELEMENTS.map((e) => {
      const x = this.engine.get(e.z);
      return this.colour === 'en' ? e.en : this.colour === 'weight' ? x?.weight ?? null : this.colour === 'covalent' ? x?.covalent ?? null : null;
    });
    const nums = values.filter((v): v is number => v !== null);
    const lo = Math.min(...nums), hi = Math.max(...nums);
    for (const b of qa<HTMLElement>(this.root, '[data-z]')) {
      const i = Number(b.dataset.z) - 1, e = ELEMENTS[i];
      let hue = 220, light = 40;
      if (this.colour === 'block') hue = BLOCK_HUE[e.block] ?? 220;
      else if (this.colour === 'phase') hue = PHASE_HUE[e.phase] ?? 220;
      else {
        const v = values[i];
        hue = 240;
        light = v === null || !nums.length ? 22 : 22 + 40 * ((v - lo) / Math.max(1e-9, hi - lo));
      }
      setStyleVar(b, '--pt-hue', String(hue));
      setStyleVar(b, '--pt-light', `${Math.round(light)}%`);
    }
  }

  private paintAbout(): void {
    const items = [
      t(`${ELEMENT_SOURCE.name}, retrieved ${ELEMENT_SOURCE.retrieved}: ${ELEMENT_SOURCE.fields}. ${ELEMENT_SOURCE.url}`),
      `${t(WEIGHT_SOURCE.name)} (${WEIGHT_SOURCE.year}); ${t(WEIGHT_SOURCE.fallback)}.`,
      `${t(ISOTOPE_SOURCE)}${this.engineName ? `: ${this.engineName}` : ''}.`,
      `${t(RADII_SOURCE)}${this.engineName ? `: ${this.engineName}` : ''}.`,
    ];
    q(this.root, '.fc-pt-sources').replaceChildren(...items.map((s) => { const li = document.createElement('li'); li.textContent = s; return li; }));
  }

  private toggleAbout(): void {
    const about = q(this.root, '.fc-pt-about');
    const on = about.hidden;
    setHidden(about, !on);
    setAttr(q(this.root, '[data-act="about"]'), 'aria-pressed', on ? 'true' : 'false');
  }

  async insert(): Promise<unknown> {
    const e = ELEMENTS[this.shown - 1];
    const out = await commands.call('insert-smiles', { smiles: insertSmiles(e.symbol) });
    return out.ran ? e.symbol : null;
  }

  private drag(): void {
    const head = q(this.root, '[data-drag]');
    let start: { x: number; y: number; l: number; t: number } | null = null;
    head.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button,input,select')) return;
      const box = this.root.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, l: box.left, t: box.top };
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => {
      if (!start) return;
      this.root.style.left = `${Math.round(Math.max(0, Math.min(window.innerWidth - 80, start.l + e.clientX - start.x)))}px`;
      this.root.style.top = `${Math.round(Math.max(0, Math.min(window.innerHeight - 40, start.t + e.clientY - start.y)))}px`;
    });
    const end = (): void => { start = null; };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
  }

  setColourBy(c: ColourBy): void {
    this.colour = c;
    setValue(q<HTMLSelectElement>(this.root, '.fc-pt-colour'), c);
    this.paintColours();
  }
}

let win: PeriodicTableWindow | null = null;

export function periodicTableWindow(): PeriodicTableWindow {
  win ??= new PeriodicTableWindow();
  return win;
}

export function registerPeriodicTable(): () => void {
  const def: CommandDef = {
    id: 'periodic-table', label: () => t('Periodic Table'), group: 'View', icon: 'periodicTable',
    description: 'Opens the periodic table window: element properties (atomic weight with IUPAC intervals, electron configuration, Pauling electronegativity, oxidation states, radii, state at 25 °C, natural isotopes with abundances), colouring by property, search, and insertion of the element in the drawing; the About panel names every source and version. With symbol it shows that element.',
    params: { symbol: { type: 'string', description: 'Element symbol to show', example: 'C' } },
    checked: () => !!win?.isOpen,
    run: (params) => {
      const w = periodicTableWindow();
      if (w.isOpen && !params?.symbol) { w.close(); return null; }
      w.open(typeof params?.symbol === 'string' ? params.symbol : undefined);
      return null;
    },
  };
  return commands.register(def);
}
