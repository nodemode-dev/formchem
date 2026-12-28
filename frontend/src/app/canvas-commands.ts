import { darkPageOn, initDarkPage, onDarkPage, setDarkPage, toggleDarkPage } from '../canvas/dark-page';
import { fragmentsTouched, isEmpty, makeSelection } from '../canvas/selection';
import { align, distribute, flipHorizontal, flipVertical, rotate90, rotateBy, type AlignHow } from '../canvas/tools';
import { atomsOfSelection, commitDraft, draftFor } from '../canvas/tools/common';
import { deleteSelection } from '../canvas/tools/edit';
import { mode, onModes, toggleMode } from '../canvas/tools/modes';
import { joinAtoms, joinPair, schemeSelection } from '../canvas/tools/select';
import { selectionKey } from '../canvas/types';
import { askRotate, ANGLE_LIMIT } from '../ui/rotate-dialog';
import { fuseRing, RING_SPECS } from '../canvas/tools/build';
import { attachAtAtom, fuseOnBond, placeTemplate, type ArmedTemplate } from '../canvas/tools/template';
import { TEMPLATE_TOOL_EVENT } from '../ui/template-dialog';
import type { Rulers } from '../canvas/rulers';
import { placeImage } from '../canvas/tools/image';
import { scaleBy, scaleTargets, targetsBondLength, SCALE_STEP } from '../canvas/tools/scale';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import type { Fragment, Id, Point } from '../engine/model';
import { atomPath, bondPath, objectPath, type Op } from '../engine/ops';
import { t } from '../i18n';
import { get, post } from '../io/api';
import { setAnalysisOpen } from '../ui/analysis-panel';
import type { FindBar } from '../ui/find-bar';
import { pref, setPref } from '../ui/prefs/store';
import { askScale, PERCENT_MAX, PERCENT_MIN } from '../ui/scale-dialog';
import { flashHint, setHint } from '../ui/status';
import { toast } from '../ui/toast';
import { extractClip, pastePlan } from './clip-data';
import { commandStateChanged } from './commands-shell';

export interface CanvasCommandDeps {
  view: CanvasView;
  homeOpen(): boolean;
  find?: FindBar;
  rulers?: Rulers;
}

function rulerCommands(rulers: Rulers): CommandDef[] {
  return [
    { id: 'show-rulers', label: () => t('Show Rulers'), group: 'View', icon: 'ruler', description: 'Shows or hides rulers along the top and left canvas edges, in the drawing units (click the corner to switch units). Drag from a ruler to place a guide; drag a guide back onto a ruler to remove it. The choice is remembered.', checked: () => rulers.shown(), run: () => rulers.toggle() },
    { id: 'clear-guides', label: () => t('Clear Guides'), group: 'View', icon: 'guides', description: 'Removes every ruler guide from the active drawing in this window. Guides are never saved in the document.', when: 'Drag a guide out of a ruler first', enabled: () => rulers.guideCount() > 0, run: () => rulers.clearGuides() },
  ];
}

function darkPageCommand(): CommandDef {
  return {
    id: 'dark-page', label: () => t('Dark Page'), group: 'View', icon: 'moon',
    description: 'Shows the drawing page dark with light bonds and labels, keeping element colours recognisable and pictures close to their real colours. It only changes how the page looks on screen in this window and the others on this device; exports, printing and copies keep the real colours. On by default; the choice is remembered.',
    params: { on: { type: 'boolean', description: 'Turn the dark page on or off instead of toggling' } },
    checked: darkPageOn,
    run: (p) => ({ on: typeof p?.on === 'boolean' ? setDarkPage(p.on) : toggleDarkPage() }),
  };
}

function findCommands(bar: FindBar, open: () => boolean): CommandDef[] {
  const NEED_DRAWING = 'Open or create a drawing first';
  const NEED_QUERY = 'Open the find bar and type what to find first';
  return [
    { id: 'find', label: () => t('Find...'), group: 'Edit', keys: ['Mod+F'], icon: 'find', description: 'Opens the find bar over the canvas. It finds text, captions, table cells, atom labels and abbreviations, element symbols, formulas such as C2H6O and SMILES in the active drawing; Enter or F3 goes to the next match and selects it.', when: NEED_DRAWING, enabled: open, run: () => bar.open() },
    { id: 'find-next', label: () => t('Find Next'), group: 'Edit', keys: ['F3'], description: 'Selects the next find match and pans to it when it is off screen.', when: NEED_QUERY, enabled: () => open() && (!bar.isOpen() || bar.count() > 0), run: () => bar.next() },
    { id: 'find-previous', label: () => t('Find Previous'), group: 'Edit', keys: ['Shift+F3'], description: 'Selects the previous find match and pans to it when it is off screen.', when: NEED_QUERY, enabled: () => open() && (!bar.isOpen() || bar.count() > 0), run: () => bar.previous() },
    { id: 'replace', label: () => t('Replace...'), group: 'Edit', keys: ['Alt+Mod+F'], icon: 'replace', mutates: true, description: 'Opens the find bar with its Replace row. Replace changes the current text match; Replace All changes every text match in one undo step.', when: NEED_DRAWING, enabled: open, run: () => bar.open(true) },
  ];
}

const BOND_MIN = 1;
const BOND_MAX = 500;

function scaleCommands(view: CanvasView, open: () => boolean): CommandDef[] {
  const NEED_STRUCTURE = 'Draw or select a structure first';
  const targets = () => (view.client ? scaleTargets(view.doc, view.selection(), view.context.page()) : []);
  const can = (): boolean => open() && targets().length > 0;
  const apply = (how: { k?: number; bondLength?: number }, labels: boolean): string => {
    const r = scaleBy(view.context, how, { labels }, t('Scale'));
    if (!r) return t('Nothing changed.');
    const pct = Math.round(r.k * 1000) / 10;
    const text = r.bondLength === null ? `${t('Scaled to')} ${pct}%` : `${t('Scaled to')} ${pct}%, ${t('bond length')} ${r.bondLength.toFixed(1)} pt`;
    flashHint(text);
    return text;
  };
  const numberParam = (v: unknown, name: string, min: number, max: number): number | undefined => {
    if (v === undefined || v === null) return undefined;
    const n = typeof v === 'number' ? v : Number.parseFloat(String(v));
    if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${name} must be a number from ${min} to ${max}`);
    return n;
  };
  const scaleRun = async (p?: Record<string, unknown>): Promise<string | null> => {
    const percent = numberParam(p?.percent, 'percent', PERCENT_MIN, PERCENT_MAX);
    const bondLength = numberParam(p?.bond_length, 'bond_length', BOND_MIN, BOND_MAX);
    const labels = typeof p?.labels === 'boolean' ? p.labels : pref('scaleLabels');
    if (percent !== undefined && bondLength !== undefined) throw new Error('give percent or bond_length, not both');
    if (percent !== undefined) return apply({ k: percent / 100 }, labels);
    if (bondLength !== undefined) return apply({ bondLength }, labels);
    const list = targets();
    const answer = await askScale({ bondLength: targetsBondLength(view.doc, list), labels, page: view.selection().atoms.size + view.selection().bonds.size + view.selection().objects.size === 0 });
    if (!answer) return null;
    if (answer.labels !== pref('scaleLabels')) void setPref('scaleLabels', answer.labels).catch(() => undefined);
    view.focus();
    return apply(answer.bondLength !== undefined ? { bondLength: answer.bondLength } : { k: (answer.percent ?? 100) / 100 }, answer.labels);
  };
  return [
    {
      id: 'scale-selection', label: () => t('Scale...'), group: 'Arrange', icon: 'scale', mutates: true,
      description: 'Makes the selected structures (with any arrows, shapes and text selected with them) larger or smaller on the sheet, or every structure on the page when nothing is selected, as one undo step. Give percent (100 keeps the size) or bond_length, the target median bond length in points; without either it asks the person. labels says whether line widths, atom labels and text scale too (default: the Scale labels and text with structures preference). Zoom only changes the view; this changes the drawing.',
      params: {
        percent: { type: 'number', min: PERCENT_MIN, max: PERCENT_MAX, description: 'New size as a percent of the current size, such as 150', example: '150' },
        bond_length: { type: 'number', min: BOND_MIN, max: BOND_MAX, description: 'Target median bond length in points, such as 20', example: '20' },
        labels: { type: 'boolean', description: 'Scale line widths, labels and text too; leave out to follow the preference' },
      },
      when: NEED_STRUCTURE, enabled: can, run: (p) => scaleRun(p),
    },
    { id: 'scale-up', label: () => t('Scale Up 10%'), group: 'Arrange', keys: ['Alt+Mod+='], icon: 'scaleUp', mutates: true, description: 'Makes the selected structures, or every structure on the page when nothing is selected, 10 percent larger on the sheet as one undo step. Not zoom.', when: NEED_STRUCTURE, enabled: can, run: () => apply({ k: SCALE_STEP }, pref('scaleLabels')) },
    { id: 'scale-down', label: () => t('Scale Down 10%'), group: 'Arrange', keys: ['Alt+Mod+-'], icon: 'scaleDown', mutates: true, description: 'Makes the selected structures, or every structure on the page when nothing is selected, smaller on the sheet by the inverse of Scale Up, so the two cancel exactly, as one undo step. Not zoom.', when: NEED_STRUCTURE, enabled: can, run: () => apply({ k: 1 / SCALE_STEP }, pref('scaleLabels')) },
    { id: 'scale-labels', label: () => t('Scale Labels and Text with Structures'), group: 'Arrange', description: 'When on, scaling a structure also scales its line widths, atom labels and any selected text; when off they keep the drawing style. The choice is remembered.', checked: () => pref('scaleLabels'), run: () => setPref('scaleLabels', !pref('scaleLabels')) },
  ];
}

function stereoBondsIn(view: CanvasView): number {
  let n = 0;
  for (const [fid, atoms] of atomsOfSelection(view.doc, view.selection())) {
    const f = view.doc.objects[fid];
    if (f?.kind !== 'fragment') continue;
    for (const b of Object.values(f.bonds)) if ((b.stereo === 'wedge' || b.stereo === 'hash' || b.stereo === 'hollow') && atoms.has(b.a) && atoms.has(b.b)) n++;
  }
  return n;
}

function flipWith(view: CanvasView, axis: 'h' | 'v'): string {
  const keep = mode('flipKeepsWedges');
  const wedges = stereoBondsIn(view);
  const done = axis === 'h' ? flipHorizontal(view.context, { keepWedges: keep }) : flipVertical(view.context, { keepWedges: keep });
  if (!done) return t('Nothing changed.');
  let text: string;
  if (!wedges) text = axis === 'h' ? t('Flipped horizontally.') : t('Flipped vertically.');
  else if (keep) text = axis === 'h' ? t(`Flipped horizontally with wedges kept (stereo bonds: ${wedges}), so the stereocentres are now the mirror image.`) : t(`Flipped vertically with wedges kept (stereo bonds: ${wedges}), so the stereocentres are now the mirror image.`);
  else text = axis === 'h' ? t(`Flipped horizontally with wedges inverted (stereo bonds: ${wedges}), so the configuration is unchanged.`) : t(`Flipped vertically with wedges inverted (stereo bonds: ${wedges}), so the configuration is unchanged.`);
  flashHint(text, 4000);
  return text;
}

function joinSelected(view: CanvasView): string {
  const pair = joinPair(view.selection());
  if (!pair) throw new Error('select one atom in each of two structures first');
  const d = draftFor(view.context, [pair[0].frag]);
  if (!joinAtoms(d, pair[0], pair[1]) || !commitDraft(view.context, t('Join Atoms'), d)) return t('Nothing changed.');
  const fid = d.fragOfAtom(pair[0].atom) ?? pair[0].frag;
  view.setSelection(makeSelection([selectionKey(fid, pair[0].atom)]));
  return t('Joined the two structures at the selected atoms.');
}

function schemeOfSelection(view: CanvasView): ReturnType<typeof schemeSelection> {
  const page = view.page();
  if (!page) return null;
  const sel = view.selection();
  const ids = new Set<Id>([...sel.objects, ...fragmentsTouched(sel)]);
  for (const id of ids) {
    const s = schemeSelection(view.doc, page.id, id);
    if (s) return s;
  }
  return null;
}

function integralTarget(view: CanvasView): Id | null {
  const sel = view.selection();
  if (sel.objects.size !== 1 || sel.atoms.size || sel.bonds.size) return null;
  const id = [...sel.objects][0];
  return view.doc.objects[id]?.kind === 'group' ? id : null;
}

function transformCommands(view: CanvasView, open: () => boolean, selected: () => boolean): CommandDef[] {
  const NEED_SELECTION = 'Select something on the canvas first';
  const NEED_PAIR = 'Select one atom in each of two structures first';
  const NEED_GROUP = 'Select one group first';
  return [
    { id: 'rotate-90-left', label: () => t('Rotate 90 Degrees Counter-clockwise'), group: 'Arrange', icon: 'rotate', mutates: true, description: 'Turns the selection a quarter turn counter-clockwise about its centre as one undo step. Labels stay upright.', when: NEED_SELECTION, enabled: selected, run: () => { rotate90(view.context, 'left'); } },
    {
      id: 'rotate-by-angle', label: () => t('Rotate by Angle...'), group: 'Arrange', icon: 'rotate', mutates: true,
      description: 'Turns the selection about its centre by an exact angle as one undo step; positive degrees turn counter-clockwise, negative clockwise. Without degrees it asks the person. Labels stay upright.',
      params: { degrees: { type: 'number', min: -ANGLE_LIMIT, max: ANGLE_LIMIT, description: 'Angle in degrees, positive counter-clockwise, such as 30 or -45', example: '30' } },
      when: NEED_SELECTION, enabled: selected,
      run: async (p) => {
        let deg = typeof p?.degrees === 'number' ? p.degrees : p?.degrees !== undefined ? Number.parseFloat(String(p.degrees)) : NaN;
        if (p?.degrees !== undefined && (!Number.isFinite(deg) || Math.abs(deg) > ANGLE_LIMIT)) throw new Error(`degrees must be a number from ${-ANGLE_LIMIT} to ${ANGLE_LIMIT}`);
        if (p?.degrees === undefined) {
          const a = await askRotate();
          if (!a) return null;
          deg = a.degrees;
          view.focus();
        }
        if (!rotateBy(view.context, deg)) return t('Nothing changed.');
        const text = t(`Rotated by ${Math.round(deg * 10) / 10} degrees.`);
        flashHint(text);
        return text;
      },
    },
    {
      id: 'select-scheme', label: () => t('Select Reaction Scheme'), group: 'Edit', description: 'Selects every structure, arrow and condition text of the reaction scheme that holds the selection, the same as a triple-click on one of its parts.',
      when: 'Select part of a reaction scheme first', enabled: () => selected() && !!schemeOfSelection(view),
      run: () => { const s = schemeOfSelection(view); if (s) view.setSelection(s); },
    },
    { id: 'flip-keeps-wedges', label: () => t('Flip Keeps Wedges'), group: 'Structure', description: 'When on, Flip Horizontal and Flip Vertical keep wedge and hash bonds as drawn, so stereocentres become their mirror image; when off (the default) wedges are inverted so the configuration is kept. The choice is remembered.', checked: () => mode('flipKeepsWedges'), run: () => toggleMode('flipKeepsWedges') },
    { id: 'fixed-bond-length', label: () => t('Fixed Bond Length'), group: 'Structure', description: 'When on (the default), every new bond is drawn at the drawing style bond length; when off, dragging with a bond tool sets the length. The choice is remembered.', checked: () => mode('fixedLength'), run: () => toggleMode('fixedLength') },
    { id: 'join-atoms', label: () => t('Join Atoms'), group: 'Structure', keys: ['Shift+Mod+J'], icon: 'link', mutates: true, description: 'Joins two structures: with one atom selected in each, the second structure moves so the two atoms coincide, the atoms merge into one, and both structures keep their own shape. One undo step.', when: NEED_PAIR, enabled: () => open() && !!joinPair(view.selection()), run: () => joinSelected(view) },
    {
      id: 'group-integral', label: () => t('Integral Group'), group: 'Arrange', description: 'Marks the selected group as integral: its members can no longer be picked one by one (no drill-down) until the mark is cleared. Moving, rotating and scaling still act on the whole group.',
      when: NEED_GROUP, enabled: () => open() && !!integralTarget(view),
      checked: () => { const g = integralTarget(view); const o = g ? view.doc.objects[g] : undefined; return o?.kind === 'group' && !!o.integral; },
      mutates: true,
      run: () => {
        const g = integralTarget(view);
        const o = g ? view.doc.objects[g] : undefined;
        if (!g || o?.kind !== 'group' || !view.client) return;
        const op: Op = o.integral ? { op: 'set', path: objectPath(g, 'integral') } : { op: 'set', path: objectPath(g, 'integral'), value: true };
        view.client.commit(o.integral ? t('Clear Integral Group') : t('Make Integral Group'), [op]);
      },
    },
  ];
}

function findBond(view: CanvasView, ref: string): { frag: Id; bond: Id } | null {
  const [a, b] = ref.includes('/') ? ref.split('/') : [null, ref];
  for (const o of Object.values(view.doc.objects)) if (o.kind === 'fragment' && (!a || o.id === a) && o.bonds[b]) return { frag: o.id, bond: b };
  return null;
}

function findAtom(view: CanvasView, ref: string): { frag: Id; atom: Id } | null {
  const [a, b] = ref.includes('/') ? ref.split('/') : [null, ref];
  for (const o of Object.values(view.doc.objects)) if (o.kind === 'fragment' && (!a || o.id === a) && o.atoms[b]) return { frag: o.id, atom: b };
  return null;
}

function newAtomIds(before: Record<Id, unknown>, view: CanvasView): Id[] {
  const out: Id[] = [];
  for (const o of Object.values(view.doc.objects)) if (o.kind === 'fragment') for (const id of Object.keys(o.atoms)) if (!before[id]) out.push(id);
  return out;
}

function atomIndex(view: CanvasView): Record<Id, true> {
  const out: Record<Id, true> = {};
  for (const o of Object.values(view.doc.objects)) if (o.kind === 'fragment') for (const id of Object.keys(o.atoms)) out[id] = true;
  return out;
}

const TEMPLATE_ITEM_URL = (id: string, length: number): string => `/api/templates/${encodeURIComponent(id)}?bond_length=${length}`;

function gestureCommands(view: CanvasView, open: () => boolean): { defs: CommandDef[]; off: () => void } {
  let previous = 'bond-single';
  let current = view.activeTool();
  const offTool = view.on('tool', () => {
    const now = view.activeTool();
    if (now !== current && current !== 'select' && current !== 'lasso') previous = current;
    current = now;
  });
  const hoverText = (): string => {
    const h = view.hover();
    if (h.kind === 'atom') return t('Keys now act on the hovered atom; move off it to switch tools with a key.');
    if (h.kind === 'bond') return t('Keys now act on the hovered bond; move off it to switch tools with a key.');
    return '';
  };
  let shown = '';
  const offHover = view.on('hover', () => {
    const text = hoverText();
    if (text === shown) return;
    shown = text;
    setHint(text);
  });
  const arm = (): void => { if (open()) { view.setTool('template'); view.focus(); } };
  document.addEventListener(TEMPLATE_TOOL_EVENT, arm);
  const NEED_DRAWING = 'Open or create a drawing first';
  const defs: CommandDef[] = [
    { id: 'toggle-select-tool', label: () => t('Switch Between Selection and Last Tool'), group: 'Tools', keys: ['Alt+Mod+Tab'], description: 'Switches to the selection tool, or back to the drawing tool used before it.', when: NEED_DRAWING, enabled: open, run: () => { view.setTool(view.activeTool() === 'select' || view.activeTool() === 'lasso' ? previous : 'select'); view.focus(); } },
    { id: 'smart-guides', label: () => t('Smart Guides'), group: 'View', description: 'When on (the default), dragging arrows, text, shapes and other non-chemical objects snaps their edges and centres to other objects within 4 screen pixels and shows a dashed guide. Hold Alt to drag freely. The choice is remembered.', checked: () => mode('smartGuides'), run: () => toggleMode('smartGuides') },
    {
      id: 'fuse-ring', label: () => t('Fuse Ring onto Bond'), group: 'Structure', mutates: true,
      description: 'Fuses a ring onto an existing bond, on the side with fewer atoms nearby, as one undo step. bond is a bond id (or fragment/bond); size is 3 to 8; benzene makes an aromatic six-membered ring with alternating double bonds. Returns the new atom ids.',
      params: {
        bond: { type: 'string', description: 'Bond id, or fragment id/bond id', example: 'b1a2b3c4' },
        size: { type: 'number', min: 3, max: 8, description: 'Ring size from 3 to 8', example: '6' },
        benzene: { type: 'boolean', description: 'Fuse a benzene ring (size 6 with alternating double bonds)' },
      },
      when: NEED_DRAWING, enabled: open,
      run: (p) => {
        const ref = typeof p?.bond === 'string' ? findBond(view, p.bond) : null;
        if (!ref) throw new Error('bond must name a bond in the active drawing');
        const benzene = p?.benzene === true;
        const size = benzene ? 6 : Number(p?.size ?? 6);
        if (!Number.isInteger(size) || size < 3 || size > 8) throw new Error('size must be a whole number from 3 to 8');
        const before = atomIndex(view);
        const d = draftFor(view.context, [ref.frag]);
        fuseRing(d, ref.frag, ref.bond, benzene ? RING_SPECS.benzene : RING_SPECS[`ring${size}`], view.style());
        if (!commitDraft(view.context, t('Fuse ring'), d)) return t('Nothing changed.');
        return `Fused a ${benzene ? 'benzene' : `${size}-membered`} ring; new atoms ${newAtomIds(before, view).join(', ')}`;
      },
    },
    {
      id: 'attach-template', label: () => t('Attach Template'), group: 'Structure', mutates: true,
      description: 'Puts a template from GET /api/templates into the active drawing as one undo step: on atom it merges the template\'s attachment atom (its * atom, or its least connected atom) into that atom; on bond it fuses the template\'s first ring bond onto that bond; otherwise it places it centred at x, y (points). Scaled to the drawing bond length. Returns the new atom ids.',
      params: {
        id: { type: 'string', description: 'Template id, such as benzene or pyridine', example: 'pyridine' },
        atom: { type: 'string', description: 'Atom id (or fragment/atom) to attach at' },
        bond: { type: 'string', description: 'Bond id (or fragment/bond) to fuse onto' },
        x: { type: 'number', description: 'Page x in points when neither atom nor bond is given' },
        y: { type: 'number', description: 'Page y in points when neither atom nor bond is given' },
      },
      when: NEED_DRAWING, enabled: open,
      run: async (p) => {
        if (typeof p?.id !== 'string' || !p.id) throw new Error('id must be a template id');
        const style = view.style();
        const found = await get<ArmedTemplate & { error?: string }>(TEMPLATE_ITEM_URL(p.id, style.bond_length));
        if (!Array.isArray(found.objects) || !found.objects.length) throw new Error('the template is empty');
        const tpl: ArmedTemplate = { id: found.id, name: found.name, objects: found.objects, order: found.order };
        const before = atomIndex(view);
        let d;
        if (typeof p.atom === 'string') {
          const at = findAtom(view, p.atom);
          if (!at) throw new Error('atom must name an atom in the active drawing');
          d = draftFor(view.context, [at.frag]);
          attachAtAtom(d, tpl, at, style);
        } else if (typeof p.bond === 'string') {
          const b = findBond(view, p.bond);
          if (!b) throw new Error('bond must name a bond in the active drawing');
          d = draftFor(view.context, [b.frag]);
          fuseOnBond(d, tpl, b.frag, b.bond, style);
        } else {
          d = draftFor(view.context);
          const page = view.page();
          const size = page && page.size !== 'auto' ? page.size : { w: 612, h: 792 };
          placeTemplate(d, tpl, [typeof p.x === 'number' ? p.x : size.w / 2, typeof p.y === 'number' ? p.y : size.h / 2]);
        }
        if (!commitDraft(view.context, `${t('Attach Template')}: ${tpl.name}`, d)) return t('Nothing changed.');
        return `Attached ${tpl.name}; new atoms ${newAtomIds(before, view).join(', ')}`;
      },
    },
  ];
  return { defs, off: () => { offTool(); offHover(); document.removeEventListener(TEMPLATE_TOOL_EVENT, arm); } };
}

interface LayoutAnswer { coords?: Record<Id, [number, number]>; stereo?: Record<Id, string>; warnings?: { text?: string }[] }

const LAYOUT_URL = '/api/chem/layout';
const DUPLICATE_OFFSET = 10;

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

function pageFragments(view: CanvasView): Fragment[] {
  const page = view.page();
  if (!page) return [];
  const out: Fragment[] = [];
  for (const id of page.order) {
    const o = view.doc.objects[id];
    if (o?.kind === 'fragment' && Object.keys(o.atoms).length) out.push(o);
  }
  return out;
}

function selectedFragments(view: CanvasView): Fragment[] {
  const sel = view.selection();
  if (isEmpty(sel)) return pageFragments(view);
  const ids = new Set<Id>([...fragmentsTouched(sel), ...sel.objects]);
  const out: Fragment[] = [];
  for (const id of ids) {
    const o = view.doc.objects[id];
    if (o?.kind === 'fragment' && Object.keys(o.atoms).length) out.push(o);
  }
  return out;
}

async function relayout(view: CanvasView, clean: boolean): Promise<void> {
  const client = view.client;
  if (!client) return;
  const doc = client.doc;
  const targets = new Map<Id, Id[] | null>();
  if (clean && !isEmpty(view.selection())) {
    for (const [fid, atoms] of atomsOfSelection(doc, view.selection())) targets.set(fid, [...atoms]);
  } else {
    for (const f of selectedFragments(view)) targets.set(f.id, null);
  }
  if (!targets.size) return;
  const bond_length = view.style().bond_length;
  const asked = new Map<Id, Fragment>();
  const ops: Op[] = [];
  const notes: string[] = [];
  try {
    for (const [fid, ids] of targets) {
      const frag = doc.objects[fid];
      if (frag?.kind !== 'fragment') continue;
      asked.set(fid, frag);
      const body: Record<string, unknown> = { fragment: frag, bond_length, clean, expansions: doc.expansions };
      if (ids) body.ids = ids;
      const res = await post<LayoutAnswer>(LAYOUT_URL, body);
      for (const [aid, xy] of Object.entries(res.coords ?? {})) {
        const atom = frag.atoms[aid];
        if (!atom || !Array.isArray(xy)) continue;
        if (Math.abs(atom.x - xy[0]) > 1e-3) ops.push({ op: 'set', path: atomPath(fid, aid, 'x'), value: xy[0] });
        if (Math.abs(atom.y - xy[1]) > 1e-3) ops.push({ op: 'set', path: atomPath(fid, aid, 'y'), value: xy[1] });
      }
      for (const [bid, stereo] of Object.entries(res.stereo ?? {})) {
        if (frag.bonds[bid]) ops.push({ op: 'set', path: bondPath(fid, bid, 'stereo'), value: stereo });
      }
      for (const w of res.warnings ?? []) if (w?.text) notes.push(w.text);
    }
  } catch (e) {
    toast(`${clean ? t('Could not clean up the structure') : t('Could not lay out the structure')}: ${errText(e)}`, 'error');
    return;
  }
  if (view.client !== client || [...asked].some(([fid, f]) => client.doc.objects[fid] !== f)) {
    toast(t('The drawing changed while the engine worked; try again.'), 'error');
    return;
  }
  const before = overlapCount([...asked.values()], bond_length);
  if (ops.length) client.commit(clean ? t('Clean Up Structure') : t('Lay Out Structure'), ops);
  if (notes.length) toast(notes[0]);
  const now = [...asked.keys()].map((id) => client.doc.objects[id]).filter((o): o is Fragment => o?.kind === 'fragment');
  const after = overlapCount(now, bond_length);
  const close = Math.max(0, after.close - before.close);
  const cross = Math.max(0, after.cross - before.cross);
  if (close || cross) toast(t(`Layout check: ${close} pairs of atoms closer than 0.3 bond lengths and ${cross} new bond crossings.`), 'error');
  else flashHint(t('Layout check: no overlapping atoms and no new bond crossings.'));
}

const OVERLAP_FRACTION = 0.3;

function segmentsCross(p1: Point, p2: Point, q1: Point, q2: Point): boolean {
  const d = (a: Point, b: Point, c: Point): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = d(q1, q2, p1), d2 = d(q1, q2, p2), d3 = d(p1, p2, q1), d4 = d(p1, p2, q2);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}

export function overlapCount(frags: Fragment[], bondLength: number): { close: number; cross: number } {
  let close = 0;
  let cross = 0;
  const lim = bondLength * OVERLAP_FRACTION;
  for (const f of frags) {
    const atoms = Object.values(f.atoms);
    for (let i = 0; i < atoms.length; i++) for (let j = i + 1; j < atoms.length; j++) if (Math.hypot(atoms[i].x - atoms[j].x, atoms[i].y - atoms[j].y) < lim) close++;
    const bonds = Object.values(f.bonds);
    const at = (id: Id): Point => [f.atoms[id]?.x ?? 0, f.atoms[id]?.y ?? 0];
    for (let i = 0; i < bonds.length; i++) {
      for (let j = i + 1; j < bonds.length; j++) {
        const a = bonds[i], b = bonds[j];
        if (a.a === b.a || a.a === b.b || a.b === b.a || a.b === b.b) continue;
        if (segmentsCross(at(a.a), at(a.b), at(b.a), at(b.b))) cross++;
      }
    }
  }
  return { close, cross };
}

function visibleCentre(view: CanvasView): Point {
  const r = view.root.getBoundingClientRect();
  return view.toDoc(r.left + r.width / 2, r.top + r.height / 2);
}

function duplicate(view: CanvasView): void {
  const client = view.client;
  const page = view.page();
  const sel = view.selection();
  if (!client || !page || isEmpty(sel)) return;
  const clip = extractClip(client.doc, page, sel);
  const plan = clip ? pastePlan(client.doc, page.id, clip, { at: null, offset: [DUPLICATE_OFFSET, DUPLICATE_OFFSET] }) : null;
  if (plan && client.commit(t('Duplicate'), plan.ops)) view.setSelection(makeSelection(plan.atoms, plan.bonds, plan.objects));
}

function remove(view: CanvasView): void {
  const ctx = view.context;
  const sel = view.selection();
  if (isEmpty(sel)) return;
  const d = draftFor(ctx);
  deleteSelection(d, sel);
  if (commitDraft(ctx, t('Delete'), d)) view.clearSelection();
}

export function registerCanvasCommands(deps: CanvasCommandDeps): () => void {
  const { view } = deps;
  const open = (): boolean => !!view.client && !deps.homeOpen();
  const selected = (): boolean => open() && !isEmpty(view.selection());
  const NEED_DRAWING = 'Open or create a drawing first';
  const NEED_SELECTION = 'Select something on the canvas first';
  const ctx = (): typeof view.context => view.context;
  const alignCmd = (id: string, label: string, icon: string, how: AlignHow): CommandDef => ({
    id, label: () => t(label), group: 'Arrange', icon, mutates: true, when: NEED_SELECTION, enabled: selected, run: () => { align(ctx(), how); },
  });
  const tool = (id: string, label: string, icon: string, toolId: string, group: string): CommandDef => ({
    id, label: () => t(label), group, icon, when: NEED_DRAWING, enabled: open, run: () => { view.setTool(toolId); view.focus(); },
  });

  const defs: CommandDef[] = [
    { id: 'zoom-in', label: () => t('Zoom In'), group: 'View', keys: ['Mod+='], icon: 'zoomIn', when: NEED_DRAWING, enabled: open, run: () => view.zoomIn() },
    { id: 'zoom-out', label: () => t('Zoom Out'), group: 'View', keys: ['Mod+-'], icon: 'zoomOut', when: NEED_DRAWING, enabled: open, run: () => view.zoomOut() },
    { id: 'zoom-fit', label: () => t('Zoom to Fit'), group: 'View', keys: ['Mod+0'], icon: 'fitView', when: NEED_DRAWING, enabled: open, run: () => view.zoomFit() },
    { id: 'zoom-100', label: () => t('Actual Size'), group: 'View', keys: ['Mod+1'], when: NEED_DRAWING, enabled: open, run: () => view.zoom100() },
    { id: 'duplicate', label: () => t('Duplicate'), group: 'Edit', keys: ['Mod+D'], icon: 'duplicate', mutates: true, when: NEED_SELECTION, enabled: selected, run: () => duplicate(view) },
    { id: 'delete', label: () => t('Delete'), group: 'Edit', keys: ['Delete', 'Backspace'], icon: 'delete', mutates: true, when: NEED_SELECTION, enabled: selected, run: () => remove(view) },
    { id: 'flip-horizontal', label: () => t('Flip Horizontal'), group: 'Structure', icon: 'flipH', mutates: true, description: 'Mirrors the selection left to right about its centre. Wedges are inverted so the configuration is kept, unless Flip Keeps Wedges is on; the status bar says which happened.', when: NEED_SELECTION, enabled: selected, run: () => flipWith(view, 'h') },
    { id: 'flip-vertical', label: () => t('Flip Vertical'), group: 'Structure', icon: 'flipV', mutates: true, description: 'Mirrors the selection top to bottom about its centre. Wedges are inverted so the configuration is kept, unless Flip Keeps Wedges is on; the status bar says which happened.', when: NEED_SELECTION, enabled: selected, run: () => flipWith(view, 'v') },
    { id: 'rotate-90', label: () => t('Rotate 90 Degrees Clockwise'), group: 'Arrange', icon: 'rotate', mutates: true, description: 'Turns the selection a quarter turn clockwise about its centre as one undo step. Labels stay upright.', when: NEED_SELECTION, enabled: selected, run: () => { rotate90(ctx(), 'right'); } },
    alignCmd('align-left', 'Align Left', 'alignLeftEdge', 'left'),
    alignCmd('align-center', 'Align Centre', 'alignHcenterEdge', 'centre'),
    alignCmd('align-right', 'Align Right', 'alignRightEdge', 'right'),
    alignCmd('align-top', 'Align Top', 'alignTopEdge', 'top'),
    alignCmd('align-middle', 'Align Middle', 'alignVcenterEdge', 'middle'),
    alignCmd('align-bottom', 'Align Bottom', 'alignBottomEdge', 'bottom'),
    { id: 'distribute-h', label: () => t('Distribute Horizontally'), group: 'Arrange', icon: 'distributeH', mutates: true, when: NEED_SELECTION, enabled: selected, run: () => { distribute(ctx(), 'h'); } },
    { id: 'distribute-v', label: () => t('Distribute Vertically'), group: 'Arrange', icon: 'distributeV', mutates: true, when: NEED_SELECTION, enabled: selected, run: () => { distribute(ctx(), 'v'); } },
    { id: 'clean-structure', label: () => t('Clean Up Structure'), group: 'Structure', keys: ['Shift+Mod+K'], icon: 'magic', mutates: true, description: 'Tidies bond lengths and angles of the selection (or every structure on the page) in one undo step, keeping its place and stereochemistry.', when: NEED_DRAWING, enabled: open, run: () => relayout(view, true) },
    { id: 'layout-structure', label: () => t('Lay Out Structure'), group: 'Structure', icon: 'layout', mutates: true, description: 'Computes fresh 2D coordinates for the selected structures (or every structure on the page) in one undo step.', when: NEED_DRAWING, enabled: open, run: () => relayout(view, false) },
    { id: 'show-analysis', label: () => t('Show Analysis'), group: 'Analysis', icon: 'panelProps', run: () => setAnalysisOpen(true) },
    { id: 'insert-text', label: () => t('Text'), group: 'Insert', icon: 'textBox', when: NEED_DRAWING, enabled: open, run: () => { view.setTool('text'); view.focus(); } },
    tool('insert-arrow', 'Arrow', 'arrow', 'arrow-forward', 'Insert'),
    tool('insert-shape', 'Shape', 'shapes', 'shape-rect', 'Insert'),
    tool('insert-table', 'Table', 'table', 'table', 'Insert'),
    { id: 'insert-image', label: () => t('Image...'), group: 'Insert', icon: 'image', mutates: true, description: 'Asks the person for a PNG, JPEG, GIF, WebP or SVG picture and places it in the middle of the visible page as one undo step.', when: NEED_DRAWING, enabled: open, run: () => { void placeImage(view.context, visibleCentre(view), null); } },
    tool('add-reaction-arrow', 'Add Reaction Arrow', 'arrow', 'arrow-forward', 'Reaction'),
    ...transformCommands(view, open, selected),
    ...scaleCommands(view, open),
    ...(deps.find ? findCommands(deps.find, open) : []),
    ...(deps.rulers ? rulerCommands(deps.rulers) : []),
    darkPageCommand(),
  ];
  initDarkPage(view.root);
  const offDark = onDarkPage(() => commandStateChanged());
  const offModes = onModes(() => commandStateChanged());
  const gestures = gestureCommands(view, open);
  const off = commands.register(...defs, ...gestures.defs);
  return () => { offDark(); offModes(); gestures.off(); off(); };
}
