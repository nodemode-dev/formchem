import { makeSelection, fragmentsTouched, isEmpty } from '../canvas/selection';
import { align, distribute, flipHorizontal, flipVertical, rotate90, type AlignHow } from '../canvas/tools';
import { atomsOfSelection, commitDraft, draftFor } from '../canvas/tools/common';
import { deleteSelection } from '../canvas/tools/edit';
import type { Rulers } from '../canvas/rulers';
import { placeImage } from '../canvas/tools/image';
import { duplicateSelection } from '../canvas/tools/select';
import { translateSelection } from '../canvas/tools/transform';
import { selectionKey } from '../canvas/types';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import type { DerivedFragment, Fragment, Id, Point } from '../engine/model';
import { atomPath, bondPath, type Op } from '../engine/ops';
import { t } from '../i18n';
import { post } from '../io/api';
import { setAnalysisOpen } from '../ui/analysis-panel';
import { Dialog } from '../ui/dialogs';
import type { FindBar } from '../ui/find-bar';
import { el, setText } from '../ui/dom';
import { toast } from '../ui/toast';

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

interface LayoutAnswer { coords?: Record<Id, [number, number]>; stereo?: Record<Id, string>; warnings?: { text?: string }[] }

const LAYOUT_URL = '/api/chem/layout';
const DUPLICATE_OFFSET = 10;

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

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

function problemRows(view: CanvasView): Array<{ text: string; frag: Id; atoms: Id[]; bonds: Id[] }> | null {
  const client = view.client;
  if (!client) return [];
  const derived = client.derived && client.derived.rev === client.rev ? client.derived : null;
  const frags = selectedFragments(view);
  if (frags.some((f) => !derived?.fragments[f.id])) return null;
  const rows: Array<{ text: string; frag: Id; atoms: Id[]; bonds: Id[] }> = [];
  for (const f of frags) {
    const d: DerivedFragment = derived!.fragments[f.id];
    for (const e of d.valence_errors ?? []) {
      const a = f.atoms[e.atom];
      if (!a || a.ignore_warnings) continue;
      const allowed = e.allowed.length ? e.allowed.join(', ') : '-';
      rows.push({ text: `${a.label ?? a.element}: ${t('valence')} ${e.valence}, ${t('allowed')} ${allowed}`, frag: f.id, atoms: [e.atom], bonds: [] });
    }
    for (const w of d.warnings ?? []) rows.push({ text: w.text, frag: f.id, atoms: w.atoms ?? [], bonds: w.bonds ?? [] });
  }
  return rows;
}

let checkDialog: Dialog | null = null;

function checkStructure(view: CanvasView): void {
  const rows = problemRows(view);
  const dlg = (checkDialog ??= new Dialog(t('Check Structure'), 480));
  dlg.body.replaceChildren();
  dlg.foot.replaceChildren();
  const list = el('<div class="fc-check-list"></div>');
  if (rows === null) {
    list.appendChild(el(`<p class="fc-note"></p>`));
    setText(list.firstElementChild, t('The engine has not finished checking this drawing. Try again in a moment.'));
  } else if (!rows.length) {
    list.appendChild(el(`<p class="fc-note"></p>`));
    setText(list.firstElementChild, t('No problems found.'));
  }
  for (const r of rows ?? []) {
    const row = el('<div class="fc-check-row"><span class="fc-check-text"></span></div>');
    setText(row.firstElementChild, r.text);
    if (r.atoms.length || r.bonds.length) {
      const link = el<HTMLButtonElement>('<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button"></button>');
      setText(link, r.atoms.length === 1 && !r.bonds.length ? t('Select atom') : t('Select'));
      link.addEventListener('click', () => {
        view.setSelection(makeSelection(r.atoms.map((a) => selectionKey(r.frag, a)), r.bonds.map((b) => selectionKey(r.frag, b))));
        dlg.close();
        view.focus();
      });
      row.appendChild(link);
    }
    list.appendChild(row);
  }
  dlg.body.appendChild(list);
  dlg.button(t('Close'), 'primary', () => dlg.close());
  dlg.open();
}

function visibleCentre(view: CanvasView): Point {
  const r = view.root.getBoundingClientRect();
  return view.toDoc(r.left + r.width / 2, r.top + r.height / 2);
}

function duplicate(view: CanvasView): void {
  const ctx = view.context;
  const sel = view.selection();
  if (isEmpty(sel)) return;
  const d = draftFor(ctx);
  const next = duplicateSelection(d, sel);
  translateSelection(d, next, DUPLICATE_OFFSET, DUPLICATE_OFFSET);
  if (commitDraft(ctx, t('Duplicate'), d)) view.setSelection(next);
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
    { id: 'check-structure', label: () => t('Check Structure'), group: 'Structure', icon: 'approve', description: 'Lists valence errors and chemistry warnings for the selection, with links that select the atoms.', when: NEED_DRAWING, enabled: open, run: () => checkStructure(view) },
    { id: 'show-analysis', label: () => t('Show Analysis'), group: 'Analysis', icon: 'panelProps', run: () => setAnalysisOpen(true) },
    { id: 'insert-text', label: () => t('Text'), group: 'Insert', icon: 'textBox', when: NEED_DRAWING, enabled: open, run: () => { view.setTool('text'); view.focus(); } },
    tool('insert-arrow', 'Arrow', 'arrow', 'arrow-forward', 'Insert'),
    tool('insert-shape', 'Shape', 'shapes', 'shape-rect', 'Insert'),
    tool('insert-table', 'Table', 'table', 'table', 'Insert'),
    { id: 'insert-image', label: () => t('Image...'), group: 'Insert', icon: 'image', mutates: true, description: 'Asks the person for a PNG, JPEG, GIF, WebP or SVG picture and places it in the middle of the visible page as one undo step.', when: NEED_DRAWING, enabled: open, run: () => { void placeImage(view.context, visibleCentre(view), null); } },
    tool('add-reaction-arrow', 'Add Reaction Arrow', 'arrow', 'arrow-forward', 'Reaction'),
    ...(deps.find ? findCommands(deps.find, open) : []),
    ...(deps.rulers ? rulerCommands(deps.rulers) : []),
  ];
  return commands.register(...defs);
}
