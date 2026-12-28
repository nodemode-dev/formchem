import type { CanvasView } from '../canvas/view';
import { atomsByFragment } from '../canvas/selection';
import { onPendingElement, setHoverPanels, type PendingReading } from '../canvas/tools/hotkeys';
import { commands, type CommandDef } from '../commands/registry';
import { analysisApi } from '../engine/analysis-api';
import type { DocumentClient } from '../engine/client-api';
import { ELEMENTS, type Atom, type Fragment, type Id, type LabelSide, type Radical, type ShowCarbon } from '../engine/model';
import { atomPath, sameValue, type Op } from '../engine/ops';
import { t } from '../i18n';
import { askAbbreviation } from './abbreviation-dialog';
import { openBondProperties } from './bond-properties';
import { Dialog } from './dialogs';
import { el, overlayRoot, q, setHidden, setText } from './dom';
import { openElementPicker } from './periodic-grid';
import { toast } from './toast';

export interface AtomTarget { client: DocumentClient; frag: Id; atom: Id }

const RADICALS: readonly [Radical, string][] = [['none', 'None'], ['doublet', 'Doublet (one dot)'], ['singlet', 'Singlet (two dots)'], ['triplet', 'Triplet (two dots)']];
const SIDES: readonly [LabelSide, string][] = [['auto', 'Automatic'], ['left', 'Left'], ['right', 'Right'], ['centre', 'Centre'], ['above', 'Above'], ['below', 'Below']];
const CARBONS: readonly [ShowCarbon, string][] = [['auto', 'Implicit carbon rules'], ['always', 'Always draw C']];

const options = (rows: readonly [string, string][]): string => rows.map(([v]) => `<option value="${v}"></option>`).join('');

function intOrNull(raw: string, lo: number, hi: number): number | null | 'bad' {
  const s = raw.trim();
  if (!s) return null;
  if (!/^[+-]?\d+$/.test(s)) return 'bad';
  const n = parseInt(s, 10);
  return n >= lo && n <= hi ? n : 'bad';
}

function setOrDrop(fid: Id, aid: Id, key: keyof Atom, before: unknown, after: unknown, ops: Op[]): void {
  if (sameValue(before, after)) return;
  ops.push(after === undefined ? { op: 'set', path: atomPath(fid, aid, key) } : { op: 'set', path: atomPath(fid, aid, key), value: after });
}

class AtomPropertiesDialog extends Dialog {
  private readonly element = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" autocomplete="off" translate="no" maxlength="3">');
  private readonly label = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" autocomplete="off" translate="no" maxlength="40">');
  private readonly charge = el<HTMLInputElement>('<input class="fc-input" type="number" min="-15" max="15" step="1" inputmode="numeric">');
  private readonly isotope = el<HTMLInputElement>('<input class="fc-input" type="number" min="1" max="300" step="1" inputmode="numeric">');
  private readonly radical = el<HTMLSelectElement>(`<select class="fc-input">${options(RADICALS)}</select>`);
  private readonly hydrogens = el<HTMLInputElement>('<input class="fc-input" type="number" min="0" max="12" step="1" inputmode="numeric">');
  private readonly lonePairs = el<HTMLInputElement>('<input class="fc-input" type="number" min="0" max="4" step="1" inputmode="numeric">');
  private readonly map = el<HTMLInputElement>('<input class="fc-input" type="number" min="1" step="1" inputmode="numeric">');
  private readonly number = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" autocomplete="off" maxlength="8">');
  private readonly showNumber = el<HTMLInputElement>('<input type="checkbox">');
  private readonly chargeAngle = el<HTMLInputElement>('<input class="fc-input" type="number" min="0" max="359" step="15" inputmode="numeric">');
  private readonly side = el<HTMLSelectElement>(`<select class="fc-input">${options(SIDES)}</select>`);
  private readonly carbon = el<HTMLSelectElement>(`<select class="fc-input">${options(CARBONS)}</select>`);
  private readonly ignore = el<HTMLInputElement>('<input type="checkbox">');
  private readonly error = el('<p class="fc-note fc-abbr-hint" role="alert" hidden></p>');
  private target: AtomTarget | null = null;

  constructor() {
    super(t('Atom Properties'), 440);
    const pick = el<HTMLButtonElement>('<button class="fc-btn fc-btn-ghost" type="button"></button>');
    setText(pick, t('Periodic Table...'));
    const elementRow = el('<span style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px"></span>');
    elementRow.append(this.element, pick);
    this.field(t('Element'), elementRow);
    this.field(t('Label'), this.label);
    this.field(t('Charge'), this.charge);
    this.field(t('Isotope (mass number)'), this.isotope);
    this.field(t('Radical'), this.radical);
    this.field(t('Hydrogen count'), this.hydrogens);
    this.field(t('Lone pairs'), this.lonePairs);
    this.field(t('Charge position (degrees)'), this.chargeAngle);
    this.field(t('Map number'), this.map);
    this.field(t('Atom number'), this.number);
    this.body.appendChild(this.check(this.showNumber, t('Show the atom number')));
    this.field(t('Label side'), this.side);
    this.field(t('Carbon label'), this.carbon);
    this.body.appendChild(this.check(this.ignore, t('Ignore valence warnings on this atom')));
    this.body.appendChild(this.error);
    RADICALS.forEach(([, label], i) => setText(this.radical.options[i], t(label)));
    SIDES.forEach(([, label], i) => setText(this.side.options[i], t(label)));
    CARBONS.forEach(([, label], i) => setText(this.carbon.options[i], t(label)));
    this.isotope.placeholder = t('natural');
    this.hydrogens.placeholder = t('from valence');
    this.chargeAngle.placeholder = t('automatic');
    this.map.placeholder = t('none');
    pick.addEventListener('click', () => {
      const r = pick.getBoundingClientRect();
      openElementPicker(r.left, r.bottom + 4, (symbol) => { this.element.value = symbol; this.element.focus(); });
    });
    this.body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); this.apply(); } });
    this.button(t('Cancel'), 'ghost', () => this.close());
    this.button(t('Apply'), 'primary', () => this.apply());
  }

  private check(input: HTMLInputElement, text: string): HTMLElement {
    const row = el('<label class="fc-check"><span></span></label>');
    row.prepend(input);
    setText(q(row, 'span'), text);
    return row;
  }

  show(target: AtomTarget): boolean {
    const f = target.client.doc.objects[target.frag] as Fragment | undefined;
    const a = f?.kind === 'fragment' ? f.atoms[target.atom] : undefined;
    if (!f || !a) return false;
    this.target = target;
    this.element.value = a.element === 'R#' ? `R${a.rgroup ?? ''}` : a.element;
    this.element.disabled = a.element === 'R#';
    this.label.value = a.label ?? '';
    this.charge.value = String(a.charge ?? 0);
    this.isotope.value = a.isotope !== undefined ? String(a.isotope) : '';
    this.radical.value = a.radical ?? 'none';
    this.hydrogens.value = a.hydrogens !== undefined ? String(a.hydrogens) : '';
    this.lonePairs.value = String(a.lone_pairs ?? 0);
    this.chargeAngle.value = a.charge_angle !== undefined ? String(Math.round(a.charge_angle)) : '';
    this.map.value = a.map !== undefined ? String(a.map) : '';
    this.number.value = a.number ?? String(Object.keys(f.atoms).indexOf(target.atom) + 1);
    this.showNumber.checked = !!a.show_number;
    this.side.value = a.label_side ?? 'auto';
    this.carbon.value = a.show_carbon ?? 'auto';
    this.ignore.checked = !!a.ignore_warnings;
    setHidden(this.error, true);
    this.open(this.element.disabled ? this.charge : this.element);
    this.element.select();
    return true;
  }

  private fail(text: string): void {
    setText(this.error, text);
    setHidden(this.error, false);
  }

  private apply(): void {
    const tg = this.target;
    const f = tg?.client.doc.objects[tg.frag] as Fragment | undefined;
    const a = tg && f?.kind === 'fragment' ? f.atoms[tg.atom] : undefined;
    if (!tg || !f || !a) { this.close(); return; }
    const sym = this.element.value.trim();
    const element = this.element.disabled ? a.element : sym === '*' ? '*' : ELEMENTS.find((s) => s.toLowerCase() === sym.toLowerCase());
    if (!element) { this.fail(t(`${sym} is not an element symbol.`)); return; }
    const charge = intOrNull(this.charge.value, -15, 15);
    const isotope = intOrNull(this.isotope.value, 1, 300);
    const hydrogens = intOrNull(this.hydrogens.value, 0, 12);
    const pairs = intOrNull(this.lonePairs.value, 0, 4);
    const map = intOrNull(this.map.value, 1, Number.MAX_SAFE_INTEGER);
    const angle = intOrNull(this.chargeAngle.value, -360, 360);
    if (charge === 'bad') { this.fail(t('The charge is a whole number from -15 to 15.')); return; }
    if (isotope === 'bad') { this.fail(t('The isotope is a mass number from 1 to 300, or empty for natural abundance.')); return; }
    if (hydrogens === 'bad') { this.fail(t('The hydrogen count is 0 to 12, or empty to follow the valence model.')); return; }
    if (pairs === 'bad') { this.fail(t('An atom shows 0 to 4 lone pairs.')); return; }
    if (map === 'bad') { this.fail(t('The map number is a whole number from 1, or empty.')); return; }
    if (angle === 'bad') { this.fail(t('The charge position is an angle in degrees, or empty to place it automatically.')); return; }
    const num = this.number.value.trim();
    if (num.length > 8) { this.fail(t('The atom number is at most 8 characters.')); return; }
    const ops: Op[] = [];
    const set = (key: keyof Atom, after: unknown): void => setOrDrop(tg.frag, tg.atom, key, a[key], after, ops);
    const label = this.label.value.trim();
    set('element', element);
    set('label', label && !(element !== a.element && label === (a.label ?? '')) ? label : undefined);
    set('charge', charge || undefined);
    set('isotope', isotope ?? undefined);
    set('radical', this.radical.value === 'none' ? undefined : this.radical.value);
    set('hydrogens', hydrogens ?? undefined);
    set('lone_pairs', pairs || undefined);
    set('charge_angle', angle === null ? undefined : ((angle % 360) + 360) % 360);
    set('map', map ?? undefined);
    set('number', num || undefined);
    set('show_number', this.showNumber.checked || undefined);
    set('label_side', this.side.value === 'auto' ? undefined : this.side.value);
    set('show_carbon', this.carbon.value === 'auto' ? undefined : this.carbon.value);
    set('ignore_warnings', this.ignore.checked || undefined);
    this.close();
    if (ops.length) tg.client.commit(t('Atom Properties'), ops);
  }
}

let atomDialog: AtomPropertiesDialog | null = null;

export function openAtomProperties(target: AtomTarget): boolean {
  atomDialog ??= new AtomPropertiesDialog();
  return atomDialog.show(target);
}

class PendingTip {
  private readonly root = el('<div class="fc-popover" role="status" aria-live="polite" hidden style="pointer-events:none;padding:4px 8px;font-size:var(--fc-12);max-width:320px"></div>');
  private timer = 0;
  private x = 0;
  private y = 0;

  constructor() {
    overlayRoot().appendChild(this.root);
    document.addEventListener('pointermove', (e) => { this.x = e.clientX; this.y = e.clientY; }, { passive: true });
  }

  show(p: PendingReading | null): void {
    window.clearTimeout(this.timer);
    if (!p || !p.pairs.length) { setHidden(this.root, true); return; }
    const pairs = p.pairs.join(' ');
    setText(this.root, t(`${p.now} now; a second letter within 0.6 s makes ${pairs}`));
    this.root.style.left = `${Math.round(Math.min(this.x + 14, window.innerWidth - 330))}px`;
    this.root.style.top = `${Math.round(this.y + 18)}px`;
    setHidden(this.root, false);
    this.timer = window.setTimeout(() => setHidden(this.root, true), Math.max(0, p.until - Date.now()));
  }
}

let tip: PendingTip | null = null;

export function mountPendingElementTip(): () => void {
  tip ??= new PendingTip();
  const t0 = tip;
  return onPendingElement((p) => t0.show(p));
}

export interface AtomPropertyDeps { view: CanvasView; homeOpen(): boolean }

function oneSelectedAtom(view: CanvasView): { frag: Id; atom: Id } | null {
  const by = atomsByFragment(view.selection());
  if (by.size !== 1) return null;
  const [[frag, atoms]] = [...by];
  return atoms.length === 1 ? { frag, atom: atoms[0] } : null;
}

function toggleNumbers(view: CanvasView): void {
  const c = view.client;
  if (!c) return;
  const ops: Op[] = [];
  const by = atomsByFragment(view.selection());
  const all = [...by].flatMap(([fid, atoms]) => atoms.map((aid) => [fid, aid] as const));
  const shown = all.length > 0 && all.every(([fid, aid]) => (c.doc.objects[fid] as Fragment | undefined)?.atoms?.[aid]?.show_number);
  for (const [fid, atoms] of by) {
    const f = c.doc.objects[fid];
    if (f?.kind !== 'fragment') continue;
    const order = Object.keys(f.atoms);
    for (const aid of atoms) {
      const a = f.atoms[aid];
      if (!a) continue;
      if (shown) setOrDrop(fid, aid, 'show_number', a.show_number, undefined, ops);
      else {
        setOrDrop(fid, aid, 'show_number', a.show_number, true, ops);
        if (a.number === undefined) ops.push({ op: 'set', path: atomPath(fid, aid, 'number'), value: String(order.indexOf(aid) + 1) });
      }
    }
  }
  if (ops.length) c.commit(shown ? t('Hide Atom Numbers') : t('Show Atom Numbers'), ops);
}

export function registerAtomPropertyCommands(d: AtomPropertyDeps): () => void {
  const { view } = d;
  const open = (): boolean => !!view.client && !d.homeOpen();
  const offPanels = setHoverPanels({
    atom: (ctx, at) => { openAtomProperties({ client: ctx.client, frag: at.frag, atom: at.atom }); },
    bond: (ctx, frag, bond) => { openBondProperties({ client: ctx.client, frag, bond }); },
    abbreviation: async (ctx, at) => {
      const f = ctx.client.doc.objects[at.frag] as Fragment | undefined;
      const atom = f?.kind === 'fragment' ? f.atoms[at.atom] : undefined;
      const label = await askAbbreviation({ title: t('Abbreviation for this Atom'), okLabel: t('Set Label'), initial: atom?.label ?? '', hint: t('Pick a library abbreviation or type a label; it replaces the atom label.') });
      if (!label) return null;
      const library = await analysisApi.abbreviations().catch(() => []);
      return { label, group: library.some((a) => a.label === label) };
    },
  });
  const offTip = mountPendingElementTip();
  const defs: CommandDef[] = [
    {
      id: 'atom-properties', label: () => t('Atom Properties...'), group: 'Structure', icon: 'atomLabel', mutates: true,
      description: 'Opens the atom properties panel for the one selected atom (or the hovered atom with the / key): element, label, charge, isotope, radical, hydrogen count, lone pairs, charge position, map and atom number, label side and ignore warnings.',
      when: 'Select one atom first', enabled: () => open() && !!oneSelectedAtom(view),
      run: () => {
        const one = oneSelectedAtom(view);
        if (!one || !view.client) { toast(t('Select one atom, or hover an atom and press /.')); return; }
        openAtomProperties({ client: view.client, ...one });
      },
    },
    {
      id: 'toggle-atom-numbers', label: () => t('Show Atom Numbers'), group: 'Structure', icon: 'atomLabel', mutates: true,
      description: 'Shows or hides the atom number of each selected atom (the apostrophe key does the same for the hovered atom).',
      when: 'Select one or more atoms first', enabled: () => open() && atomsByFragment(view.selection()).size > 0,
      run: () => toggleNumbers(view),
    },
    {
      id: 'periodic-table-tool', label: () => t('Periodic Table...'), group: 'Structure', icon: 'periodicTable', keys: ['Shift+Mod+E'],
      description: 'Opens the periodic table: the element picked becomes the atom tool (clicks on atoms set it, clicks on empty space add it) and is applied to selected atoms. Up to eight recent elements sit in the top row.',
      when: 'Open or create a drawing first', enabled: open,
      run: () => {
        const r = view.root.getBoundingClientRect();
        openElementPicker(r.left + 24, r.top + 24, (symbol) => applyElement(view, symbol));
      },
    },
    {
      id: 'toggle-circled-charges', label: () => t('Circled Charges'), group: 'Structure', icon: 'plus', mutates: true,
      description: 'Draws every charge sign of the drawing inside a circle, or plain again (the drawing style value charge_circle, off by default).',
      when: 'Open or create a drawing first', enabled: open, checked: () => !!view.client?.doc.style.charge_circle,
      run: () => styleFlip(view, 'charge_circle'),
    },
    {
      id: 'toggle-lone-pair-bars', label: () => t('Lone Pairs as Bars'), group: 'Structure', icon: 'minus', mutates: true,
      description: 'Draws lone pairs as short bars instead of pairs of dots, or as dots again (the drawing style value lone_pair).',
      when: 'Open or create a drawing first', enabled: open, checked: () => view.client?.doc.style.lone_pair === 'bar',
      run: () => styleFlip(view, 'lone_pair'),
    },
  ];
  const off = commands.register(...defs);
  return () => { off(); offPanels(); offTip(); };
}

function styleFlip(view: CanvasView, key: 'charge_circle' | 'lone_pair'): void {
  const c = view.client;
  if (!c) return;
  const style = c.doc.style;
  const old = style[key];
  const value = key === 'charge_circle' ? !style.charge_circle : style.lone_pair === 'bar' ? 'dots' : 'bar';
  const label = key === 'charge_circle' ? (value ? t('Circle Charges') : t('Plain Charges')) : value === 'bar' ? t('Lone Pairs as Bars') : t('Lone Pairs as Dots');
  c.commit(label, [{ op: 'set', path: ['style', key], value, ...(old === undefined ? {} : { old }) }]);
}

function applyElement(view: CanvasView, symbol: string): void {
  const c = view.client;
  if (!c) return;
  const ops: Op[] = [];
  for (const [fid, atoms] of atomsByFragment(view.selection())) {
    const f = c.doc.objects[fid];
    if (f?.kind !== 'fragment') continue;
    for (const aid of atoms) {
      const a = f.atoms[aid];
      if (!a || a.element === 'R#') continue;
      setOrDrop(fid, aid, 'element', a.element, symbol, ops);
      setOrDrop(fid, aid, 'label', a.label, undefined, ops);
      setOrDrop(fid, aid, 'hydrogens', a.hydrogens, undefined, ops);
      setOrDrop(fid, aid, 'isotope', a.isotope, undefined, ops);
    }
  }
  if (ops.length) c.commit(t('Set Element'), ops);
  if (view.toolDef('element')) view.setTool('element');
  view.focus();
}

export const atomPropertyCommandIds = (): string[] => ['atom-properties', 'toggle-atom-numbers', 'periodic-table-tool', 'toggle-circled-charges', 'toggle-lone-pair-bars'];
