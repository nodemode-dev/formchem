import { fragmentsTouched, isEmpty, makeSelection, splitKey } from '../canvas/selection';
import { currentPage, Draft } from '../canvas/tools/draft';
import { mapSelection } from '../canvas/tools/transform';
import { selectionKey, type Selection } from '../canvas/types';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import type { DocumentClient } from '../engine/client-api';
import {
  isFragment, newId, presetStyle, resolveStyle, STYLE_PRESETS,
  type Align, type DocObject, type FormChemDocument, type Fragment, type Id, type LabelSide, type Point, type Run, type Style, type StyleOverride, type StylePreset,
} from '../engine/model';
import { objectPath, type Op } from '../engine/ops';
import { t } from '../i18n';
import { normaliseHex, pickColour } from '../ui/colour-picker';
import { promptName } from '../ui/dialogs';
import { openStyleDialog } from '../ui/style-dialog';
import { toast } from '../ui/toast';
import { safeFileName, saveFile } from './save-file';

export type StyleScope = 'document' | 'selection';
export interface ApplyStyleOpts { scope: StyleScope; discard: boolean }
export interface ApplyStyleResult { fragments: number; objects: number }

const SHEET_KEYS: readonly (keyof Style)[] = [
  'chain_angle', 'bond_length', 'line_width', 'bold_width', 'bond_spacing', 'hash_spacing', 'margin_width', 'label_font', 'caption_font',
  'show_hetero_h', 'terminal_carbon', 'allene_dot', 'vertical_labels', 'aromatic_circle', 'charge_circle', 'lone_pair',
];

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export function medianBondLength(f: Fragment): number | null {
  const lens: number[] = [];
  for (const b of Object.values(f.bonds)) {
    const a = f.atoms[b.a], c = f.atoms[b.b];
    if (a && c) lens.push(Math.hypot(a.x - c.x, a.y - c.y));
  }
  if (!lens.length) return null;
  lens.sort((x, y) => x - y);
  const m = lens.length >> 1;
  return lens.length % 2 ? lens[m] : (lens[m - 1] + lens[m]) / 2;
}

function fragmentCentre(f: Fragment): Point {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of Object.values(f.atoms)) {
    x0 = Math.min(x0, a.x); y0 = Math.min(y0, a.y);
    x1 = Math.max(x1, a.x); y1 = Math.max(y1, a.y);
  }
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

function rescaleFragment(d: Draft, fid: Id, bondLength: number): boolean {
  const f = d.doc.objects[fid];
  if (!isFragment(f) || f.locked) return false;
  const was = medianBondLength(f);
  if (!was || was < 1e-6) return false;
  const k = bondLength / was;
  if (Math.abs(k - 1) < 1e-9) return true;
  const c = fragmentCentre(f);
  const sel = makeSelection(Object.keys(f.atoms).map((a) => selectionKey(fid, a)), Object.keys(f.bonds).map((b) => selectionKey(fid, b)));
  mapSelection(d, sel, (p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]);
  return true;
}

function discardRunOverrides(d: Draft, obj: DocObject): void {
  if ((obj.kind === 'text' || obj.kind === 'caption') && obj.runs.some((r) => r.size !== undefined || r.font !== undefined)) {
    d.push({ op: 'set', path: objectPath(obj.id, 'runs'), value: obj.runs.map(({ size: _s, font: _f, ...rest }) => rest) });
  }
  if (obj.kind === 'arrow') {
    for (const key of ['line_width', 'head_length', 'head_width'] as const) if (obj[key] !== undefined) d.push({ op: 'set', path: objectPath(obj.id, key) });
  }
  if (obj.kind === 'plus' && obj.size !== undefined) d.push({ op: 'set', path: objectPath(obj.id, 'size') });
  if ((obj.kind === 'line' || obj.kind === 'shape') && obj.stroke?.width !== undefined) {
    const { width: _w, ...stroke } = obj.stroke;
    d.push({ op: 'set', path: objectPath(obj.id, 'stroke'), value: Object.keys(stroke).length ? stroke : undefined });
  }
}

function objectStyle(own: StyleOverride | undefined, applied: Style, docStyle: Style, discard: boolean): StyleOverride | undefined {
  const next: Record<string, unknown> = discard ? {} : { ...(own ?? {}) };
  delete next.bond_spacing_abs;
  for (const key of SHEET_KEYS) {
    if (same(applied[key], docStyle[key])) delete next[key];
    else next[key] = structuredClone(applied[key]);
  }
  return Object.keys(next).length ? (next as StyleOverride) : undefined;
}

function setObjectStyle(d: Draft, obj: DocObject, value: StyleOverride | undefined): void {
  if (same(obj.style, value)) return;
  if (value === undefined && obj.style === undefined) return;
  d.push({ op: 'set', path: objectPath(obj.id, 'style'), value });
}

function documentTargets(doc: FormChemDocument): Id[] {
  return Object.values(doc.objects).filter((o) => isFragment(o) && Object.keys(o.bonds).length > 0).map((o) => o.id);
}

function selectionTargets(doc: FormChemDocument, sel: Selection): { frags: Id[]; others: Id[] } {
  const frags = new Set<Id>(fragmentsTouched(sel));
  const others = new Set<Id>();
  const walk = (id: Id, depth: number): void => {
    const o = doc.objects[id];
    if (!o || depth > 32) return;
    if (isFragment(o)) frags.add(id);
    else if (o.kind === 'group') for (const c of o.children) walk(c, depth + 1);
    else others.add(id);
  };
  for (const id of sel.objects) walk(id, 0);
  return { frags: [...frags], others: [...others] };
}

export function fullStyle(style: StyleOverride, doc?: FormChemDocument): Style {
  const base = presetStyle(style.preset ?? 'journal-1996', doc);
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(style)) if (v !== undefined && k !== 'grid') out[k] = structuredClone(v);
  if (style.bond_spacing_abs === undefined) delete out.bond_spacing_abs;
  return out as unknown as Style;
}

export function applyStyleDraft(d: Draft, applied: Style, sel: Selection | null, opts: ApplyStyleOpts): ApplyStyleResult {
  const doc = d.doc;
  let fragments = 0, objects = 0;
  if (opts.scope === 'document') {
    for (const fid of documentTargets(doc)) if (rescaleFragment(d, fid, applied.bond_length)) fragments++;
    const next: Record<string, unknown> = { ...applied };
    delete next.grid;
    if (doc.style.grid) next.grid = structuredClone(doc.style.grid);
    if (!same(doc.style, next)) d.push({ op: 'set', path: ['style'], value: next });
    if (opts.discard) {
      for (const obj of Object.values(d.doc.objects)) {
        if (obj.style) { d.push({ op: 'set', path: objectPath(obj.id, 'style') }); objects++; }
        discardRunOverrides(d, d.doc.objects[obj.id]);
      }
    }
    return { fragments, objects };
  }
  if (!sel || isEmpty(sel)) return { fragments, objects };
  const docStyle = resolveStyle(doc);
  const { frags, others } = selectionTargets(doc, sel);
  for (const fid of frags) {
    const f = d.doc.objects[fid];
    if (!isFragment(f)) continue;
    if (rescaleFragment(d, fid, applied.bond_length)) fragments++;
    setObjectStyle(d, d.doc.objects[fid], objectStyle(f.style, applied, docStyle, opts.discard));
  }
  for (const id of others) {
    const o = d.doc.objects[id];
    if (!o) continue;
    setObjectStyle(d, o, objectStyle(o.style, applied, docStyle, opts.discard));
    if (opts.discard) discardRunOverrides(d, d.doc.objects[id]);
    objects++;
  }
  return { fragments, objects };
}

export function applyStyle(client: DocumentClient, applied: Style, sel: Selection | null, opts: ApplyStyleOpts, page?: Id): ApplyStyleResult | null {
  const doc = client.doc;
  const d = new Draft(doc, page && doc.pages.some((p) => p.id === page) ? page : currentPage(doc, sel ? [...sel.objects] : []));
  const out = applyStyleDraft(d, applied, sel, opts);
  if (d.empty) return out;
  const label = opts.scope === 'document' ? t('Apply Style to Document') : t('Apply Style to Selection');
  return client.commit(label, d.ops) ? out : null;
}

export function presetChoices(doc?: FormChemDocument): { id: string; name: string; user: boolean }[] {
  const out = Object.values(STYLE_PRESETS).map((p) => ({ id: p.id, name: p.name, user: false }));
  for (const p of Object.values(doc?.presets ?? {})) out.push({ id: p.id, name: p.name, user: true });
  return out;
}

export function styleFor(doc: FormChemDocument, preset: string): Style | null {
  if (!(preset in STYLE_PRESETS) && !doc.presets?.[preset]) return null;
  return presetStyle(preset, doc);
}

export interface StyleCommandDeps {
  view: CanvasView;
}

let deps: StyleCommandDeps | null = null;

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export const STYLE_FILE_FORMAT = 'formchem-style';
export const STYLE_FILE_EXT = '.fcstyle';

export function styleFileText(style: Style, name: string): string {
  const body: Record<string, unknown> = { ...style };
  delete body.grid;
  return `${JSON.stringify({ format: STYLE_FILE_FORMAT, version: 1, name, style: body }, null, 2)}\n`;
}

export function parseStyleFile(text: string): { style: Style; name: string } {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error(t('The file is not a FormChem style file (it is not JSON).')); }
  const rec = data as { format?: unknown; name?: unknown; style?: unknown };
  if (!rec || rec.format !== STYLE_FILE_FORMAT || typeof rec.style !== 'object' || !rec.style) throw new Error(t('The file is not a FormChem style file.'));
  const style = fullStyle(rec.style as StyleOverride);
  const numbers: (keyof Style)[] = ['chain_angle', 'bond_length', 'line_width', 'bold_width', 'bond_spacing', 'hash_spacing', 'margin_width'];
  for (const k of numbers) {
    const v = style[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > 1000) throw new Error(t(`The style file has a bad value for ${k}.`));
  }
  for (const f of [style.label_font, style.caption_font]) {
    if (!f || typeof f.family !== 'string' || typeof f.size !== 'number' || !(f.size > 0)) throw new Error(t('The style file has a bad font.'));
  }
  return { style, name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 80) : t('Imported style') };
}

function pickStyleFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${STYLE_FILE_EXT},.json,application/json`;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

export async function importStyleFile(): Promise<{ style: Style; name: string } | null> {
  const file = await pickStyleFile();
  if (!file) return null;
  try {
    return parseStyleFile(await file.text());
  } catch (e) {
    toast(t(`Could not read ${file.name}: ${errText(e)}`), 'error');
    return null;
  }
}

export async function exportStyleFile(style: Style, name: string): Promise<boolean> {
  try {
    const out = await saveFile({ name: `${safeFileName(name, 'Style')}${STYLE_FILE_EXT}`, mime: 'application/json', data: styleFileText(style, name), kind: 'style' });
    return out.saved;
  } catch (e) {
    toast(t(`Could not save the style file: ${errText(e)}`), 'error');
    return false;
  }
}

export function savePreset(client: DocumentClient, style: Style, name: string): Id | null {
  const id = newId('s');
  const body: Record<string, unknown> = { ...style, id, name };
  delete body.preset;
  delete body.grid;
  const preset = body as unknown as StylePreset;
  const op: Op = client.doc.presets
    ? { op: 'set', path: ['presets', id], value: preset }
    : { op: 'set', path: ['presets'], value: { [id]: preset } };
  return client.commit(t('Save Style Preset'), [op]) ? id : null;
}

export function openDocumentStyle(scope: StyleScope = 'document'): void {
  const d = deps;
  const c = d?.view.client;
  if (!d || !c) return;
  openStyleDialog({
    style: resolveStyle(c.doc),
    presets: presetChoices(c.doc),
    presetStyle: (id) => (d.view.client ? styleFor(d.view.client.doc, id) : null),
    hasSelection: !isEmpty(d.view.selection()),
    scope,
  }, {
    apply: (style, how, discard) => {
      const cl = d.view.client;
      if (!cl) return false;
      try {
        const out = applyStyle(cl, style, how === 'selection' ? d.view.selection() : null, { scope: how, discard }, d.view.page()?.id);
        if (!out) return false;
        toast(how === 'document' ? t(`Applied the style to the document; ${out.fragments} structures rescaled.`) : t(`Applied the style to the selection; ${out.fragments} structures rescaled.`));
        return true;
      } catch (e) {
        toast(t(`Could not apply the style: ${errText(e)}`), 'error');
        return false;
      }
    },
    exportStyle: (style, name) => void exportStyleFile(style, name),
    importStyle: () => importStyleFile(),
    savePreset: (style, name) => (d.view.client ? savePreset(d.view.client, style, name) : null),
  });
}

function runApply(scope: StyleScope, p?: Record<string, unknown>): string | null {
  const d = deps;
  const c = d?.view.client;
  if (!d || !c) return null;
  const preset = typeof p?.preset === 'string' ? p.preset : null;
  if (!preset) {
    openDocumentStyle(scope);
    return null;
  }
  const applied = styleFor(c.doc, preset);
  if (!applied) {
    toast(t(`There is no style named ${preset}.`), 'error');
    return null;
  }
  const discard = p?.discard_overrides === true;
  const sel = scope === 'selection' ? d.view.selection() : null;
  try {
    const out = applyStyle(c, applied, sel, { scope, discard }, d.view.page()?.id);
    if (!out) return null;
    const n = out.fragments;
    return scope === 'document' ? t(`Applied ${applied.preset} to the document; ${n} structures rescaled.`) : t(`Applied ${applied.preset} to the selection; ${n} structures rescaled.`);
  } catch (e) {
    toast(t(`Could not apply the style: ${errText(e)}`), 'error');
    return null;
  }
}

type RunFlag = 'b' | 'i' | 'u' | 'sub' | 'sup';
type TextObj = Extract<DocObject, { kind: 'text' | 'caption' }>;

function selectedTexts(doc: FormChemDocument, sel: Selection): TextObj[] {
  const out: TextObj[] = [];
  const walk = (id: Id, depth: number): void => {
    const o = doc.objects[id];
    if (!o || depth > 32) return;
    if (o.kind === 'text' || o.kind === 'caption') out.push(o);
    else if (o.kind === 'group') for (const c of o.children) walk(c, depth + 1);
  };
  for (const id of sel.objects) walk(id, 0);
  return out;
}

export function toggleRunFlag(runs: readonly Run[], flag: RunFlag): Run[] {
  const on = !runs.every((r) => r[flag]);
  return runs.map((r) => {
    const next: Run = { ...r };
    if (on) next[flag] = true;
    else delete next[flag];
    if (on && flag === 'sub') delete next.sup;
    if (on && flag === 'sup') delete next.sub;
    return next;
  });
}

export const plainRuns = (runs: readonly Run[]): Run[] => runs.map(({ b: _b, i: _i, u: _u, sub: _s, sup: _p, ...rest }) => rest);

function editTexts(view: CanvasView, label: string, edit: (o: TextObj) => Op[]): boolean {
  const c = view.client;
  if (!c) return false;
  const ops = selectedTexts(c.doc, view.selection()).flatMap(edit);
  return ops.length > 0 && c.commit(label, ops) !== null;
}

function setLabelSide(view: CanvasView, side: LabelSide | null): boolean {
  const c = view.client;
  if (!c) return false;
  const ops: Op[] = [];
  for (const key of view.selection().atoms) {
    const [fid, aid] = splitKey(key);
    const f = c.doc.objects[fid];
    if (!isFragment(f) || !f.atoms[aid]) continue;
    if ((f.atoms[aid].label_side ?? null) === side) continue;
    ops.push({ op: 'set', path: objectPath(fid, 'atoms', aid, 'label_side'), value: side ?? undefined });
  }
  return ops.length > 0 && c.commit(t('Label Position'), ops) !== null;
}

export function colourOps(doc: FormChemDocument, sel: Selection, colour: string | null): Op[] {
  const ops: Op[] = [];
  const value = colour ?? undefined;
  for (const key of sel.atoms) {
    const [fid, aid] = splitKey(key);
    const f = doc.objects[fid];
    if (isFragment(f) && f.atoms[aid] && f.atoms[aid].color !== value) ops.push({ op: 'set', path: objectPath(fid, 'atoms', aid, 'color'), value });
  }
  for (const key of sel.bonds) {
    const [fid, bid] = splitKey(key);
    const f = doc.objects[fid];
    if (isFragment(f) && f.bonds[bid] && f.bonds[bid].color !== value) ops.push({ op: 'set', path: objectPath(fid, 'bonds', bid, 'color'), value });
  }
  for (const id of sel.objects) {
    const o = doc.objects[id];
    if (!o || isFragment(o) || o.color === value) continue;
    ops.push({ op: 'set', path: objectPath(id, 'color'), value });
  }
  return ops;
}

function selectionColour(doc: FormChemDocument, sel: Selection): string | null {
  for (const key of sel.atoms) { const [fid, aid] = splitKey(key); const f = doc.objects[fid]; if (isFragment(f) && f.atoms[aid]?.color) return f.atoms[aid].color!; }
  for (const key of sel.bonds) { const [fid, bid] = splitKey(key); const f = doc.objects[fid]; if (isFragment(f) && f.bonds[bid]?.color) return f.bonds[bid].color!; }
  for (const id of sel.objects) { const o = doc.objects[id]; if (o?.color) return o.color; }
  return null;
}

async function setColour(view: CanvasView, p?: Record<string, unknown>): Promise<string | null> {
  const c = view.client;
  if (!c || isEmpty(view.selection())) return null;
  let colour: string | null;
  if (typeof p?.color === 'string') {
    colour = p.color === 'default' ? null : normaliseHex(p.color);
    if (p.color !== 'default' && !colour) { toast(t(`${p.color} is not a colour; give #rrggbb.`), 'error'); return null; }
  } else {
    const got = await pickColour(selectionColour(c.doc, view.selection()));
    if (!got) return null;
    colour = got.colour;
  }
  const cl = view.client;
  if (!cl) return null;
  const ops = colourOps(cl.doc, view.selection(), colour);
  if (!ops.length || !cl.commit(t('Colour'), ops)) return null;
  return colour ?? 'default';
}

export interface SymbolPreset { id: string; label: string; runs: Run[]; lineSpacing?: number; description: string }

export const SYMBOL_PRESETS: readonly SymbolPreset[] = [
  { id: 'insert-heat', label: 'Heat (Δ)', runs: [{ t: 'Δ' }], description: 'Adds a heat sign (Greek capital delta) as reaction conditions: above the selected arrow, or in the middle of the visible page.' },
  { id: 'insert-light', label: 'Light (hν)', runs: [{ t: 'h' }, { t: 'ν', i: true }], description: 'Adds a light sign (h nu) as reaction conditions: above the selected arrow, or in the middle of the visible page.' },
  { id: 'insert-arrow-equals', label: 'Arrow-Equals', runs: [{ t: '→\n=' }], lineSpacing: 0.55, description: 'Adds an arrow-equals sign (an arrow over an equals sign) as a caption: above the selected arrow, or in the middle of the visible page.' },
];

function visibleCentre(view: CanvasView): Point {
  const r = view.root.getBoundingClientRect();
  return view.toDoc(r.left + r.width / 2, r.top + r.height / 2);
}

function insertSymbol(view: CanvasView, preset: SymbolPreset): Id | null {
  const c = view.client;
  const page = view.page();
  if (!c || !page) return null;
  const style = resolveStyle(c.doc);
  const size = style.caption_font.size;
  const arrow = [...view.selection().objects].map((id) => c.doc.objects[id]).find((o) => o?.kind === 'arrow');
  const w = size * 1.2;
  let at: Point = visibleCentre(view);
  if (arrow && arrow.kind === 'arrow') at = [(arrow.x1 + arrow.x2) / 2, Math.min(arrow.y1, arrow.y2) - size * (preset.lineSpacing ? 2.2 : 1.6)];
  const id = newId('o');
  const obj: TextObj = { id, kind: 'caption', x: at[0] - w / 2, y: at[1], w, align: 'c', runs: preset.runs.map((r) => ({ ...r })) };
  if (preset.lineSpacing) obj.line_spacing = Math.round(size * preset.lineSpacing * 100) / 100;
  const d = new Draft(c.doc, page.id);
  d.addObject(obj);
  if (!c.commit(t(preset.label), d.ops)) return null;
  view.setSelection(makeSelection([], [], [id]));
  return id;
}

function editFormatted(view: CanvasView): boolean {
  const c = view.client;
  if (!c) return false;
  const target = selectedTexts(c.doc, view.selection())[0];
  if (!target) return false;
  const id = target.id;
  view.editor.openRuns([target.x, target.y], target.runs, (runs) => {
    const cl = view.client;
    const cur = cl?.doc.objects[id];
    if (!runs || !cl || !cur || (cur.kind !== 'text' && cur.kind !== 'caption')) return;
    if (same(cur.runs, runs)) return;
    const ops: Op[] = runs.length && runs.some((r) => r.t.trim())
      ? [{ op: 'set', path: objectPath(id, 'runs'), value: runs }]
      : [];
    if (ops.length) cl.commit(t('Edit Text'), ops);
  });
  return true;
}

function textCommandDefs(view: CanvasView): CommandDef[] {
  const NEED = 'Select a text or caption first';
  const hasText = (): boolean => !!view.client && selectedTexts(view.client.doc, view.selection()).length > 0;
  const allOn = (flag: RunFlag): boolean => {
    const c = view.client;
    if (!c) return false;
    const texts = selectedTexts(c.doc, view.selection());
    return texts.length > 0 && texts.every((o) => o.runs.length > 0 && o.runs.every((r) => r[flag]));
  };
  const FLAG_KEYS: Partial<Record<RunFlag, string[]>> = { b: ['Mod+B'], i: ['Mod+I'], u: ['Mod+U'] };
  const flag = (id: string, label: string, icon: string, f: RunFlag, description: string): CommandDef => ({
    id, label: () => t(label), group: 'Text', icon, mutates: true, description, when: NEED, enabled: hasText, checked: () => allOn(f), ...(FLAG_KEYS[f] ? { keys: FLAG_KEYS[f] } : {}),
    run: () => editTexts(view, t(label), (o) => [{ op: 'set', path: objectPath(o.id, 'runs'), value: toggleRunFlag(o.runs, f) }]),
  });
  const align = (id: string, label: string, icon: string, a: Align, description: string): CommandDef => ({
    id, label: () => t(label), group: 'Text', icon, mutates: true, when: NEED, enabled: hasText, description,
    checked: () => !!view.client && hasText() && selectedTexts(view.client.doc, view.selection()).every((o) => (o.align ?? 'l') === a),
    run: () => editTexts(view, t('Text Alignment'), (o) => ((o.align ?? 'l') === a ? [] : [{ op: 'set', path: objectPath(o.id, 'align'), value: a }])),
  });
  return [
    flag('text-bold', 'Bold', 'bold', 'b', 'Makes the selected texts and captions bold, or plain again when all of them are bold. Inside the text editor Ctrl or Cmd+B does this for the selected characters.'),
    flag('text-italic', 'Italic', 'italic', 'i', 'Makes the selected texts and captions italic, or upright again when all of them are italic.'),
    flag('text-underline', 'Underline', 'underline', 'u', 'Underlines the selected texts and captions, or removes the underline when all of them are underlined.'),
    flag('text-subscript', 'Subscript', 'subscript', 'sub', 'Makes the selected texts and captions subscript (75 percent size, 25 percent lower). Inside the text editor Ctrl or Cmd+minus does this for the selected characters.'),
    flag('text-superscript', 'Superscript', 'superscript', 'sup', 'Makes the selected texts and captions superscript (75 percent size, 40 percent higher). Inside the text editor Ctrl or Cmd+Shift+plus does this for the selected characters.'),
    {
      id: 'text-plain', label: () => t('Plain Text'), group: 'Text', icon: 'clearFormat', mutates: true, when: NEED, enabled: hasText,
      description: 'Removes bold, italic, underline, subscript and superscript from the selected texts and captions. Inside the text editor Ctrl or Cmd+0 does this for the selected characters.',
      run: () => editTexts(view, t('Plain Text'), (o) => (o.runs.some((r) => r.b || r.i || r.u || r.sub || r.sup) ? [{ op: 'set', path: objectPath(o.id, 'runs'), value: plainRuns(o.runs) }] : [])),
    },
    {
      id: 'text-formula', label: () => t('Formula Style'), group: 'Text', icon: 'subscript', mutates: true, when: NEED, enabled: hasText,
      description: 'Turns automatic chemical subscripts on or off for the selected texts and captions (H2SO4 shows its digits as subscripts).',
      checked: () => !!view.client && hasText() && selectedTexts(view.client.doc, view.selection()).every((o) => !!o.formula),
      run: () => {
        const c = view.client;
        if (!c) return false;
        const on = !selectedTexts(c.doc, view.selection()).every((o) => !!o.formula);
        return editTexts(view, t('Formula Style'), (o) => (!!o.formula === on ? [] : [{ op: 'set', path: objectPath(o.id, 'formula'), value: on || undefined }]));
      },
    },
    align('text-align-left', 'Align Text Left', 'alignLeft', 'l', 'Sets the alignment of the selected texts and captions to align text left.'),
    align('text-align-centre', 'Centre Text', 'alignCenter', 'c', 'Sets the alignment of the selected texts and captions to centre text.'),
    align('text-align-right', 'Align Text Right', 'alignRight', 'r', 'Sets the alignment of the selected texts and captions to align text right.'),
    align('text-align-justify', 'Justify Text', 'alignJustify', 'j', 'Sets the alignment of the selected texts and captions to justify text (lines that wrap fill the text width; the last line of a paragraph stays left).'),
    {
      id: 'text-line-spacing', label: () => t('Line Spacing...'), group: 'Text', icon: 'lineSpacing', mutates: true, when: NEED, enabled: hasText,
      params: { spacing: { type: 'string', description: 'auto (1.2 times the font size) or a fixed distance between baselines in points, such as 14. Without it the person is asked.', example: 'auto' } },
      description: 'Sets the line spacing of the selected texts and captions: auto (1.2 times the font size) or a fixed distance between baselines in points, as one undo step.',
      run: async (p) => {
        const c = view.client;
        if (!c) return null;
        const texts = selectedTexts(c.doc, view.selection());
        if (!texts.length) return null;
        const now = texts[0].line_spacing;
        const raw = typeof p?.spacing === 'string' || typeof p?.spacing === 'number'
          ? String(p.spacing)
          : await promptName(t('Line Spacing'), typeof now === 'number' ? String(now) : 'auto', t('Set'), t('Points between baselines, or auto'));
        if (raw === null) return null;
        const v = raw.trim().toLowerCase();
        const n = Number.parseFloat(v);
        if (v !== 'auto' && !(Number.isFinite(n) && n > 0 && n <= 500)) { toast(t(`${raw} is not a line spacing; give auto or a number of points.`), 'error'); return null; }
        const value = v === 'auto' ? undefined : Math.round(n * 100) / 100;
        return editTexts(view, t('Line Spacing'), (o) => (o.line_spacing === value ? [] : [{ op: 'set', path: objectPath(o.id, 'line_spacing'), value }])) ? (value ?? 'auto') : null;
      },
    },
    {
      id: 'edit-text-formatted', label: () => t('Edit Text with Formatting'), group: 'Text', icon: 'textBox', when: NEED, enabled: hasText,
      description: 'Opens the selected text or caption in the text editor with its formatting: select characters, then Ctrl or Cmd+minus for subscript, Ctrl or Cmd+Shift+plus for superscript, Ctrl or Cmd+0 for normal, Ctrl or Cmd+B, I, U for bold, italic, underline. A row of Greek letters and symbols sits above the editor. Enter keeps the edit, Escape cancels it.',
      run: () => editFormatted(view),
    },
    ...SYMBOL_PRESETS.map((s): CommandDef => ({
      id: s.id, label: () => t(s.label), group: 'Insert', mutates: true, description: s.description,
      when: 'Open a drawing first', enabled: () => !!view.client, run: () => insertSymbol(view, s),
    })),
  ];
}

function atomCommandDefs(view: CanvasView): CommandDef[] {
  const NEED = 'Select one or more atoms first';
  const hasAtoms = (): boolean => !!view.client && view.selection().atoms.size > 0;
  const sides: ReadonlyArray<[string, string, LabelSide | null, string]> = [
    ['label-position-auto', 'Automatic', null, 'Lets FormChem place the label: reversed (HO, H2N) when all bonds come from the right, otherwise left to right.'],
    ['label-position-left', 'Hydrogens Before (H2N)', 'left', 'Forces the labels of the selected atoms to read right to left, with hydrogens before the element (H2N, HO).'],
    ['label-position-right', 'Hydrogens After (NH2)', 'right', 'Forces the labels of the selected atoms to read left to right, with hydrogens after the element (NH2, OH).'],
    ['label-position-centre', 'Centre Label', 'centre', 'Centres the whole label of the selected atoms on the atom instead of its first element, reading left to right.'],
    ['label-position-above', 'Hydrogens Above', 'above', 'Stacks the hydrogens of the selected atoms above the element symbol (vertical label).'],
    ['label-position-below', 'Hydrogens Below', 'below', 'Stacks the hydrogens of the selected atoms below the element symbol (vertical label).'],
  ];
  return [
    ...sides.map(([id, label, side, description]): CommandDef => ({
      id, label: () => t(label), group: 'Label Position', mutates: true, description, when: NEED, enabled: hasAtoms,
      checked: () => {
        const c = view.client;
        if (!c || !hasAtoms()) return false;
        return [...view.selection().atoms].every((k) => { const [fid, aid] = splitKey(k); const f = c.doc.objects[fid]; return isFragment(f) && (f.atoms[aid]?.label_side ?? null) === side; });
      },
      run: () => setLabelSide(view, side),
    })),
    {
      id: 'set-colour', label: () => t('Colour...'), group: 'Style', icon: 'textColor', mutates: true,
      params: { color: { type: 'string', format: 'color', description: 'A #rrggbb colour, or "default" to go back to the drawing colour. Without it the colour picker opens, with emphasis red first.' } },
      description: 'Colours the selected atoms (label), bonds and objects as one undo step. The picker offers an emphasis red that passes 4.5:1 contrast on white first, and warns when a colour is too light to print.',
      when: 'Select something on the canvas first', enabled: () => !!view.client && !isEmpty(view.selection()), run: (p) => setColour(view, p),
    },
  ];
}

function styleCommandDefs(d: StyleCommandDeps): CommandDef[] {
  const open = (): boolean => !!d.view.client;
  const selected = (): boolean => open() && !isEmpty(d.view.selection());
  const presetParam = { type: 'string', description: 'Style preset id: journal-1996, journal-1996-serif, large-screen, new-document, journal-a to journal-e, or a preset stored in the document. Without it the Document Style panel opens.' } as const;
  const discardParam = { type: 'boolean', description: 'Also remove per-object style overrides, run fonts and sizes and arrow widths (default false: overrides are kept).' } as const;
  return [
    {
      id: 'document-style', label: () => t('Document Style...'), group: 'Style', icon: 'palette',
      description: 'Opens the Document Style panel: the style preset and its values (chain angle, fixed bond length, line width, bold width, bond spacing, margin width, hash spacing, atom label and caption fonts) with terminal methyl, allene dot, vertical label and circle options. From there the style is applied to the document or the selection, saved as a preset in the document, or exported and imported as a style file.',
      when: 'Open a drawing first', enabled: open, run: () => openDocumentStyle('document'),
    },
    {
      id: 'export-style', label: () => t('Export Style...'), group: 'Style', icon: 'download',
      description: 'Saves the drawing style of the active document as a small style file (.fcstyle, JSON) that Import Style or another FormChem can read.',
      when: 'Open a drawing first', enabled: open,
      run: async () => {
        const c = d.view.client;
        if (!c) return null;
        const style = resolveStyle(c.doc);
        return (await exportStyleFile(style, c.doc.title || 'Style')) ? t('Saved the style file.') : null;
      },
    },
    {
      id: 'import-style', label: () => t('Import Style...'), group: 'Style', icon: 'upload', mutates: true,
      description: 'Reads a style file (.fcstyle) and stores it in the active document as a style preset, as one undo step. Apply it from the Document Style panel or with apply-style-document and the preset id this returns.',
      when: 'Open a drawing first', enabled: open,
      run: async () => {
        const got = await importStyleFile();
        const c = d.view.client;
        if (!got || !c) return null;
        const id = savePreset(c, got.style, got.name);
        if (!id) return null;
        toast(t(`Added the style ${got.name} to this document.`), 'info', { label: t('Apply'), run: () => runApply('document', { preset: id }) });
        return id;
      },
    },
    {
      id: 'apply-style-document', label: () => t('Apply Style to Document...'), group: 'Style', icon: 'formatPainter', mutates: true,
      description: 'Applies a drawing style to every object in the document as one undo step: the document style is replaced, every structure is rescaled about its own centre so its median bond length equals the style bond length, and line widths and fonts follow the style. Per-object overrides are kept unless discard_overrides is true.',
      params: { preset: presetParam, discard_overrides: discardParam },
      when: 'Open a drawing first', enabled: open, run: (p) => runApply('document', p),
    },
    {
      id: 'apply-style-selection', label: () => t('Apply Style to Selection...'), group: 'Style', icon: 'formatPainter', mutates: true,
      description: 'Applies a drawing style to the selected structures and objects only, as one undo step: each selected structure is rescaled about its centre to the style bond length and the style values are stored on the objects. Per-object overrides not set by the style are kept unless discard_overrides is true.',
      params: { preset: presetParam, discard_overrides: discardParam },
      when: 'Select something on the canvas first', enabled: selected, run: (p) => runApply('selection', p),
    },
  ];
}

export function registerStyleCommands(d: StyleCommandDeps): () => void {
  deps = d;
  const off = commands.register(...styleCommandDefs(d), ...textCommandDefs(d.view), ...atomCommandDefs(d.view));
  return () => { off(); if (deps === d) deps = null; };
}

export const styleCommandIds = (): string[] => [
  'document-style', 'export-style', 'import-style', 'apply-style-document', 'apply-style-selection', 'set-colour',
  'text-bold', 'text-italic', 'text-underline', 'text-subscript', 'text-superscript', 'text-plain', 'text-formula',
  'text-align-left', 'text-align-centre', 'text-align-right', 'text-align-justify', 'text-line-spacing', 'edit-text-formatted',
  'insert-heat', 'insert-light', 'insert-arrow-equals',
  'label-position-auto', 'label-position-left', 'label-position-right', 'label-position-centre', 'label-position-above', 'label-position-below',
];
