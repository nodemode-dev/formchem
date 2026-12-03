import { darkPageOn, initDarkPage, onDarkPage, setDarkPage, toggleDarkPage } from '../canvas/dark-page';
import { fragmentsTouched, isEmpty, makeSelection } from '../canvas/selection';
import { align, distribute, flipHorizontal, flipVertical, rotate90, type AlignHow } from '../canvas/tools';
import { atomsOfSelection, commitDraft, draftFor } from '../canvas/tools/common';
import { deleteSelection } from '../canvas/tools/edit';
import type { Rulers } from '../canvas/rulers';
import { placeImage } from '../canvas/tools/image';
import { scaleBy, scaleTargets, targetsBondLength, SCALE_STEP } from '../canvas/tools/scale';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import type { Fragment, Id, Point } from '../engine/model';
import { atomPath, bondPath, type Op } from '../engine/ops';
import { t } from '../i18n';
import { post } from '../io/api';
import { setAnalysisOpen } from '../ui/analysis-panel';
import type { FindBar } from '../ui/find-bar';
import { pref, setPref } from '../ui/prefs/store';
import { askScale, PERCENT_MAX, PERCENT_MIN } from '../ui/scale-dialog';
import { flashHint } from '../ui/status';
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
  if (ops.length) client.commit(clean ? t('Clean Up Structure') : t('Lay Out Structure'), ops);
  if (notes.length) toast(notes[0]);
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
    { id: 'flip-horizontal', label: () => t('Flip Horizontal'), group: 'Structure', icon: 'flipH', mutates: true, when: NEED_SELECTION, enabled: selected, run: () => { flipHorizontal(ctx()); } },
    { id: 'flip-vertical', label: () => t('Flip Vertical'), group: 'Structure', icon: 'flipV', mutates: true, when: NEED_SELECTION, enabled: selected, run: () => { flipVertical(ctx()); } },
    { id: 'rotate-90', label: () => t('Rotate 90 Degrees'), group: 'Arrange', icon: 'rotate', mutates: true, when: NEED_SELECTION, enabled: selected, run: () => { rotate90(ctx(), 'right'); } },
    alignCmd('align-left', 'Align Left', 'alignLeftEdge', 'left'),
    alignCmd('align-center', 'Align Centre', 'alignHcenterEdge', 'centre'),
    alignCmd('align-right', 'Align Right', 'alignRightEdge', 'right'),
    alignCmd('align-top', 'Align Top', 'alignTopEdge', 'top'),
    alignCmd('align-middle', 'Align Middle', 'alignVcenterEdge', 'middle'),
    alignCmd('align-bottom', 'Align Bottom', 'alignBottomEdge', 'bottom'),
    { id: 'distribute-h', label: () => t('Distribute Horizontally'), group: 'Arrange', icon: 'distributeH', mutates: true, when: NEED_SELECTION, enabled: selected, run: () => { distribute(ctx(), 'h'); } },
    { id: 'distribute-v', label: () => t('Distribute Vertically'), group: 'Arrange', icon: 'distributeV', mutates: true, when: NEED_SELECTION, enabled: selected, run: () => { distribute(ctx(), 'v'); } },
    { id: 'clean-structure', label: () => t('Clean Up Structure'), group: 'Structure', icon: 'magic', mutates: true, description: 'Tidies bond lengths and angles of the selection (or every structure on the page) in one undo step, keeping its place and stereochemistry.', when: NEED_DRAWING, enabled: open, run: () => relayout(view, true) },
    { id: 'layout-structure', label: () => t('Lay Out Structure'), group: 'Structure', icon: 'layout', mutates: true, description: 'Computes fresh 2D coordinates for the selected structures (or every structure on the page) in one undo step.', when: NEED_DRAWING, enabled: open, run: () => relayout(view, false) },
    { id: 'show-analysis', label: () => t('Show Analysis'), group: 'Analysis', icon: 'panelProps', run: () => setAnalysisOpen(true) },
    { id: 'insert-text', label: () => t('Text'), group: 'Insert', icon: 'textBox', when: NEED_DRAWING, enabled: open, run: () => { view.setTool('text'); view.focus(); } },
    tool('insert-arrow', 'Arrow', 'arrow', 'arrow-forward', 'Insert'),
    tool('insert-shape', 'Shape', 'shapes', 'shape-rect', 'Insert'),
    tool('insert-table', 'Table', 'table', 'table', 'Insert'),
    { id: 'insert-image', label: () => t('Image...'), group: 'Insert', icon: 'image', mutates: true, description: 'Asks the person for a PNG, JPEG, GIF, WebP or SVG picture and places it in the middle of the visible page as one undo step.', when: NEED_DRAWING, enabled: open, run: () => { void placeImage(view.context, visibleCentre(view), null); } },
    tool('add-reaction-arrow', 'Add Reaction Arrow', 'arrow', 'arrow-forward', 'Reaction'),
    ...scaleCommands(view, open),
    ...(deps.find ? findCommands(deps.find, open) : []),
    ...(deps.rulers ? rulerCommands(deps.rulers) : []),
    darkPageCommand(),
  ];
  initDarkPage(view.root);
  const offDark = onDarkPage(() => commandStateChanged());
  const off = commands.register(...defs);
  return () => { offDark(); off(); };
}
