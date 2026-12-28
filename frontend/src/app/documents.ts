import { objectBounds, type Box } from '../canvas/hit';
import { EMPTY_SELECTION, makeSelection, pageObjects } from '../canvas/selection';
import { Draft } from '../canvas/tools/draft';
import { translateSelection } from '../canvas/tools/transform';
import { selectionKey } from '../canvas/types';
import type { EngineDocumentClient } from '../engine/client';
import {
  fragmentBounds, isFragment, newId, pageSizeFor, resolveStyle,
  type FormChemDocument, type Fragment, type Id, type Page, type PageSize, type Point, type StyleOverride,
} from '../engine/model';
import { applyOps, pagePath, type Op } from '../engine/ops';
import { extractClip, pastePlan } from './clip-data';
import { parseClipText } from './clip-formats';
import { session } from '../engine/session';
import { t } from '../i18n';
import { ApiError, post, upload } from '../io/api';
import { setAnalysisSource } from '../ui/analysis-panel';
import { askChoice, askSaveChanges, confirmAction, promptName } from '../ui/dialogs';
import { onAndroid, readOnDevice, saveToDevice } from '../ui/android';
import { inTauri } from '../ui/dom';
import { chooseStructureFiles } from '../ui/home';
import { setStoichSource } from '../ui/stoich-panel';
import { showImportReportOf, type ImportedMeta } from '../ui/import-report';
import { setDocTitle } from '../ui/titlebar';
import { toast } from '../ui/toast';
import { commandStateChanged } from './commands-shell';
import { safeFileName, toOutbox } from './save-file';

export interface DocumentHooks {
  showHome(): void;
  hideHome(): void;
  titleInput: HTMLInputElement;
  changed?(client: EngineDocumentClient, kind: 'opened' | 'changed'): void;
  placement?(client: EngineDocumentClient): { page: Id; at: Point } | null;
  preset?(): string | undefined;
  style?(): StyleOverride | undefined;
  inserted?(client: EngineDocumentClient, fragments: Fragment[]): void;
  openDatabase?(target: string | File): void;
  save?(): Promise<boolean> | null;
}

const isDatabase = (name: string): boolean => /\.fcdb$/i.test(name);

interface ParseAnswer { fragments?: Fragment[]; warnings?: { text?: string }[] }

const OPEN_EXTENSIONS = ['fchem', 'fcdb','mol', 'mdl', 'sdf', 'sd', 'rxn', 'rdf', 'rd', 'smi', 'smiles', 'cxsmi', 'cxsmiles', 'sma', 'smarts', 'inchi', 'cml', 'cdxml', 'cdx', 'pdb', 'ent', 'cif', 'mmcif', 'jdx', 'dx', 'jcamp', 'svg', 'png', 'pdf', 'eps'];
const UPLOAD_URL = '/api/documents/upload';
const PARSE_URL = '/api/chem/parse';
const ENGINE_ANSWER_MS = 3000;
export const WINDOW_READS = /\.(mol|mdl|sdf|sd|smi|smiles|cxsmi|cxsmiles)$/i;

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));
const stem = (path: string): string => (path.split(/[\\/]/).pop() ?? path).replace(/\.fchem$/i, '');
const tauriCore = (): Promise<typeof import('@tauri-apps/api/core')> => import('@tauri-apps/api/core');

export async function dialogOpenPaths(multiple: boolean, title?: string): Promise<string[]> {
  const { invoke } = await tauriCore();
  const found = await invoke<string | string[] | null>('plugin:dialog|open', {
    options: { multiple, directory: false, ...(title ? { title } : {}), filters: [{ name: t('Drawings and structures'), extensions: OPEN_EXTENSIONS }] },
  });
  return (Array.isArray(found) ? found : found ? [found] : []).filter((p): p is string => typeof p === 'string' && !!p);
}

async function dialogOpen(): Promise<string | null> {
  return (await dialogOpenPaths(false))[0] ?? null;
}

async function dialogSave(defaultPath: string): Promise<string | null> {
  const { invoke } = await tauriCore();
  return invoke<string | null>('plugin:dialog|save', { options: { defaultPath, filters: [{ name: t('FormChem drawing'), extensions: ['fchem'] }] } });
}

export const POSTER_MAX_PT = 5000;
export const POSTER_MAX_TILES = 20;
export const PAGE_MIN_PT = 36;

export interface PageSetup {
  size?: PageSize;
  margins?: number;
  header?: string;
  footer?: string;
  name?: string;
}

export interface PageEdit { label: string; ops: Op[]; page: Id }

const clampSide = (v: number): number => Math.min(POSTER_MAX_PT, Math.max(PAGE_MIN_PT, Math.round(v * 100) / 100));

export function pageIndex(doc: FormChemDocument, pid: Id): number {
  return doc.pages.findIndex((p) => p.id === pid);
}

export function addPageEdit(doc: FormChemDocument, after: Id | null): PageEdit {
  const at = after ? pageIndex(doc, after) : -1;
  const like = doc.pages[at] ?? doc.pages[doc.pages.length - 1];
  const page: Page = { id: newId('p'), size: like ? structuredClone(like.size) : pageSizeFor(), margins: like?.margins ?? 36, order: [] };
  if (like?.header) page.header = like.header;
  if (like?.footer) page.footer = like.footer;
  const index = at < 0 ? doc.pages.length : at + 1;
  return { label: t('New Page'), ops: [{ op: 'ins', path: ['pages'], index, value: page }], page: page.id };
}

export function duplicatePageEdit(doc: FormChemDocument, pid: Id): PageEdit | null {
  const at = pageIndex(doc, pid);
  const src = doc.pages[at];
  if (!src) return null;
  const page: Page = { ...structuredClone(src), id: newId('p'), order: [] };
  delete page.reactions;
  const ins: Op = { op: 'ins', path: ['pages'], index: at + 1, value: page };
  const ops: Op[] = [ins];
  const clip = src.order.length ? extractClip(doc, src, EMPTY_SELECTION) : null;
  if (clip) {
    const target = applyOps(doc, [ins]).doc;
    const plan = pastePlan(target, page.id, clip, { at: null, keepStyle: false });
    if (plan) ops.push(...plan.ops);
  }
  return { label: t('Duplicate Page'), ops, page: page.id };
}

export function deletePageEdit(doc: FormChemDocument, pid: Id): PageEdit | null {
  const at = pageIndex(doc, pid);
  const page = doc.pages[at];
  if (!page || doc.pages.length < 2) return null;
  const ops: Op[] = [{ op: 'del', path: ['pages'], id: pid }];
  for (const id of pageObjects(doc, page)) ops.push({ op: 'set', path: ['objects', id] });
  const next = doc.pages[at + 1] ?? doc.pages[at - 1];
  return { label: t('Delete Page'), ops, page: next.id };
}

export function movePageEdit(doc: FormChemDocument, pid: Id, to: number): PageEdit | null {
  const from = pageIndex(doc, pid);
  const dest = Math.max(0, Math.min(doc.pages.length - 1, Math.round(to)));
  if (from < 0 || from === dest) return null;
  return { label: t('Move Page'), ops: [{ op: 'move', path: ['pages'], id: pid, to: dest }], page: pid };
}

export function pageSetupEdit(doc: FormChemDocument, pids: Id[], setup: PageSetup): PageEdit | null {
  const ops: Op[] = [];
  const size: PageSize | undefined = setup.size === undefined ? undefined : setup.size === 'auto' ? 'auto' : { w: clampSide(setup.size.w), h: clampSide(setup.size.h) };
  for (const pid of pids) {
    const page = doc.pages.find((p) => p.id === pid);
    if (!page) continue;
    if (size !== undefined && JSON.stringify(size) !== JSON.stringify(page.size)) ops.push({ op: 'set', path: pagePath(pid, 'size'), value: size });
    if (setup.margins !== undefined && Number.isFinite(setup.margins) && setup.margins !== (page.margins ?? 36)) {
      ops.push({ op: 'set', path: pagePath(pid, 'margins'), value: Math.max(0, Math.min(288, setup.margins)) });
    }
    for (const key of ['header', 'footer', 'name'] as const) {
      const v = setup[key];
      if (v === undefined || v === (page[key] ?? '')) continue;
      ops.push({ op: 'set', path: pagePath(pid, key), value: v ? v : undefined });
    }
  }
  return ops.length ? { label: t('Page Setup'), ops, page: pids[0] } : null;
}

export function pageContentBox(doc: FormChemDocument, page: Page, boxOf?: (id: Id) => Box | null): Box | null {
  let box: Box | null = null;
  for (const id of page.order) {
    const o = doc.objects[id];
    if (!o || o.hidden) continue;
    const b = objectBounds(doc, id, boxOf);
    if (!b) continue;
    if (!box) { box = { ...b }; continue; }
    const x1 = Math.max(box.x + box.w, b.x + b.w), y1 = Math.max(box.y + box.h, b.y + b.h);
    box.x = Math.min(box.x, b.x);
    box.y = Math.min(box.y, b.y);
    box.w = x1 - box.x;
    box.h = y1 - box.y;
  }
  return box;
}

export function fitPageEdit(doc: FormChemDocument, pid: Id, boxOf?: (id: Id) => Box | null): PageEdit | null {
  const page = doc.pages.find((p) => p.id === pid);
  if (!page) return null;
  const box = pageContentBox(doc, page, boxOf);
  if (!box) return null;
  const m = page.margins ?? 36;
  const dx = m - box.x, dy = m - box.y;
  const d = new Draft(doc, pid);
  if (Math.abs(dx) > 1e-3 || Math.abs(dy) > 1e-3) {
    const atoms: string[] = [];
    for (const id of page.order) {
      const o = doc.objects[id];
      if (isFragment(o)) for (const a of Object.keys(o.atoms)) atoms.push(selectionKey(id, a));
    }
    translateSelection(d, makeSelection(atoms, [], page.order), dx, dy);
  }
  const size = { w: Math.round((box.w + 2 * m) * 100) / 100, h: Math.round((box.h + 2 * m) * 100) / 100 };
  d.push({ op: 'set', path: pagePath(pid, 'size'), value: size });
  return { label: t('Fit Page to Drawing'), ops: d.ops, page: pid };
}

export class DocumentActions {
  private shown: EngineDocumentClient | null = null;
  private off: (() => void) | null = null;
  private hadDocument = false;

  constructor(private readonly hooks: DocumentHooks) {
    session.onActive((c) => this.follow(c));
    hooks.titleInput.addEventListener('change', () => this.rename(hooks.titleInput.value));
    hooks.titleInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); hooks.titleInput.blur(); }
      if (e.key === 'Escape') { hooks.titleInput.value = this.shown?.title ?? ''; hooks.titleInput.blur(); }
    });
  }

  get active(): EngineDocumentClient | null { return session.active; }
  hasDocument(): boolean { return !!session.active; }
  canUndo(): boolean { return session.active?.canUndo() ?? false; }
  canRedo(): boolean { return session.active?.canRedo() ?? false; }

  async newDocument(): Promise<void> {
    try { await session.create(this.createOpts()); } catch (e) { toast(`${t('Could not create a drawing')}: ${errText(e)}`, 'error'); }
  }

  private createOpts(): { preset?: string; style?: StyleOverride } {
    const preset = this.hooks.preset?.();
    const style = this.hooks.style?.();
    return { ...(preset ? { preset } : {}), ...(style ? { style } : {}) };
  }

  async openPath(path: string): Promise<EngineDocumentClient | null> {
    if (isDatabase(path) && this.hooks.openDatabase) { this.hooks.openDatabase(path); return null; }
    const file = path.split(/[\\/]/).pop() ?? path;
    try {
      const client = await session.open(path, () => askChoice(
        t('Unsaved work was recovered'),
        t(`FormChem closed before the newest changes to ${file} were saved, and kept a copy of them. Which one do you want to open? The copy stays on Home until you open or discard it.`),
        [{ id: 'saved', label: t('Open Saved File') }, { id: 'copy', label: t('Open Recovered Copy'), kind: 'primary' }],
      ));
      if (!client) return null;
      showImportReportOf(path.split(/[\\/]/).pop() ?? path, client.doc.meta.imported as ImportedMeta | undefined);
      return client;
    } catch (e) {
      const name = path.split(/[\\/]/).pop() ?? path;
      const shown = onAndroid() && e instanceof ApiError ? await this.openInWindow(name, () => readOnDevice(path)) : null;
      if (shown) return shown;
      toast(`${t('Could not open')} ${stem(path)}: ${errText(e)}`, 'error');
      return null;
    }
  }

  async openFiles(files: File[]): Promise<void> {
    for (const file of files) {
      if (isDatabase(file.name) && this.hooks.openDatabase) { this.hooks.openDatabase(file); continue; }
      try {
        const info = await upload<{ id: string; warnings?: unknown[] }>(UPLOAD_URL, [file], 'file');
        const client = await session.attach(info.id);
        session.activate(client.id);
        showImportReportOf(file.name, client.doc.meta.imported as ImportedMeta | undefined);
      } catch (e) {
        if (onAndroid() && e instanceof ApiError && await this.openInWindow(file.name, () => file.text())) continue;
        toast(`${t('Could not open')} ${file.name}: ${errText(e)}`, 'error');
      }
    }
  }

  private async openInWindow(name: string, read: () => Promise<string>): Promise<EngineDocumentClient | null> {
    if (!WINDOW_READS.test(name)) return null;
    const clip = await read().then((text) => (text ? parseClipText(text) : null)).catch(() => null);
    const frags = clip && !clip.reaction ? Object.values(clip.doc.objects).filter(isFragment) : [];
    if (!frags.length) return null;
    const c = await session.create({ ...this.createOpts(), title: name.replace(/\.[^.]+$/, '') }).catch(() => null);
    const ops = c ? this.placeOps(c, frags) : null;
    return c && ops && c.commit(t('Open'), ops) ? c : null;
  }

  async choose(): Promise<void> {
    if (inTauri()) {
      try {
        const path = await dialogOpen();
        if (path) await this.openPath(path);
      } catch (e) {
        toast(`${t('Could not open')}: ${errText(e)}`, 'error');
      }
      return;
    }
    const files = await chooseStructureFiles(true);
    if (files.length) await this.openFiles(files);
  }

  async save(): Promise<boolean> {
    const c = session.active;
    if (!c) return false;
    if (c.path) return (await this.write(c, (over) => c.save(undefined, undefined, over), t('Could not save'))) !== null;
    return this.saveAs(false);
  }

  private async write(c: EngineDocumentClient, send: (overwrite: boolean) => Promise<string | null>, what: string): Promise<string | null> {
    try {
      return await send(false);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      if (code === 'file-exists') {
        const over = await confirmAction(t('Replace the file?'), errText(e), t('Replace'), true);
        return over ? this.attempt(() => send(true), what) : null;
      }
      if (code !== 'changed-on-disk') {
        toast(`${what}: ${errText(e)}`, 'error');
        return null;
      }
    }
    const answer = await askChoice(
      t('The file changed on disk'),
      t(`${(c.path ?? c.title).split(/[\\/]/).pop()} holds changes that this drawing does not have. Save Anyway writes over that version and keeps a copy of it in the Versions folder. Reload shows it and sets your own changes aside; Undo brings them back.`),
      [{ id: 'write', label: t('Save Anyway') }, { id: 'reload', label: t('Reload') }, { id: 'saveAs', label: t('Save As...'), kind: 'primary' }],
    );
    if (answer === 'write') return this.attempt(() => send(true), what);
    if (answer === 'saveAs') return (await this.saveAs()) ? c.path : null;
    if (answer === 'reload') {
      await post(`/api/files/watch/${encodeURIComponent(c.id)}/reload`).catch((e: unknown) => toast(t(`Could not reload the drawing: ${errText(e)}`), 'error'));
    }
    return null;
  }

  async saveAs(toDevice = true): Promise<boolean> {
    const c = session.active;
    if (!c) return false;
    if (inTauri()) {
      const path = await dialogSave(c.path ?? `${c.title || 'Untitled'}.fchem`).catch(() => null);
      if (!path) return false;
      this.rename(stem(path));
      return (await this.write(c, (over) => c.save(path, undefined, over), t('Could not save'))) !== null;
    }
    const name = await promptName(t('Save Drawing'), c.title || t('Untitled'), t('Save'), t('Name'));
    if (!name) return false;
    this.rename(name);
    if (!(await this.run(() => c.save(undefined, name), t('Could not save')))) return false;
    if (toDevice && onAndroid() && c.path) await this.copyToDevice(c.path, stem(c.path));
    return true;
  }

  private async copyToDevice(path: string, name: string): Promise<boolean> {
    const label = await saveToDevice(path, `${name}.fchem`);
    if (label) toast(`${t('Saved a copy on the device as')} ${label}`);
    return !!label;
  }

  async saveCopy(): Promise<boolean> {
    const c = session.active;
    if (!c) return false;
    const base = `${c.title || t('Untitled')} ${t('copy')}`;
    if (onAndroid()) {
      const name = safeFileName(base);
      const made = await this.attempt(async () => c.saveCopy(await toOutbox(new Blob([]), `${name}.fchem`)), t('Could not save a copy'));
      return !!made && this.copyToDevice(made, name);
    }
    let where: string | null;
    if (inTauri()) {
      const path = await dialogSave(`${base}.fchem`).catch(() => null);
      if (!path) return false;
      where = await this.write(c, (over) => c.saveCopy(path, undefined, over), t('Could not save a copy'));
    } else {
      const name = await promptName(t('Save a Copy'), base, t('Save'), t('Name'));
      if (!name) return false;
      where = await this.attempt(() => c.saveCopy(undefined, name), t('Could not save a copy'));
    }
    if (where) toast(`${t('Saved a copy as')} ${stem(where)}`);
    return !!where;
  }

  async close(): Promise<boolean> {
    const c = session.active;
    if (!c) return false;
    if (c.dirty) {
      const answer = await askSaveChanges(c.title || t('Untitled'));
      if (answer === 'cancel') return false;
      if (answer === 'save' && !(await (this.hooks.save?.() ?? this.save()))) return false;
    }
    try {
      await session.close(c.id);
      return true;
    } catch (e) {
      toast(`${t('Could not close the drawing')}: ${errText(e)}`, 'error');
      return false;
    }
  }

  async settleAll(closing: boolean, front: () => void): Promise<boolean> {
    const known = session.documents.filter((c) => c.dirty).map((c) => c.id);
    const listed = await Promise.race([session.list().catch(() => []), new Promise<[]>((r) => { window.setTimeout(() => r([]), ENGINE_ANSWER_MS); })]);
    const dropped: Id[] = [];
    for (const id of new Set([...known, ...listed.filter((d) => d.dirty).map((d) => d.id)])) {
      const c = await session.attach(id).catch(() => null);
      if (!c?.dirty) continue;
      front();
      session.activate(id);
      const answer = await askSaveChanges(c.title || t('Untitled'));
      if (answer === 'cancel') return false;
      if (answer === 'discard') dropped.push(id);
      else if (!(await (this.hooks.save?.() ?? this.save()))) return false;
    }
    if (closing) for (const id of dropped) await session.close(id).catch(() => undefined);
    return true;
  }

  async undo(): Promise<void> { await session.active?.undo(); }
  async redo(): Promise<void> { await session.active?.redo(); }

  async insertSmiles(given?: string): Promise<string | undefined> {
    const fromAgent = typeof given === 'string';
    const refuse = (text: string): undefined => {
      toast(text, 'error');
      if (fromAgent) throw new Error(text);
      return undefined;
    };
    const text = fromAgent ? given.trim() : await promptName(t('Structure from SMILES'), '', t('Insert'), t('SMILES'));
    if (!text) return fromAgent ? refuse(`${t('Could not read the SMILES')}: ${t('it holds no structure')}`) : undefined;
    const had = session.active;
    let answer: ParseAnswer;
    try {
      answer = await post<ParseAnswer>(PARSE_URL, { text, ...(had ? { bond_length: resolveStyle(had.doc).bond_length } : {}) });
    } catch (e) {
      return refuse(`${t('Could not read the SMILES')}: ${errText(e)}`);
    }
    const frags = (answer.fragments ?? []).filter((f) => isFragment(f) && Object.keys(f.atoms).length > 0);
    if (!frags.length) return refuse(`${t('Could not read the SMILES')}: ${t(answer.warnings?.find((w) => w?.text)?.text ?? 'it holds no structure')}`);
    let created = '';
    const c = session.active ?? await session.create(this.createOpts()).catch((e: unknown) => { created = errText(e); return null; });
    if (!c) return refuse(`${t('Could not create a drawing')}: ${created}`);
    const ops = this.placeOps(c, frags);
    if (!ops) {
      if (fromAgent) throw new Error(t('The drawing has no page to insert into.'));
      return undefined;
    }
    let errors: string[] = [];
    const offReject = c.on((e) => { if (e.type === 'rejected') errors = e.errors; });
    const tx = c.commit(t('Insert Structure from SMILES'), ops);
    offReject();
    if (!tx) return refuse(`${t('Could not insert the structure')}: ${errors[0] ?? ''}`);
    this.hooks.inserted?.(c, frags);
    const note = answer.warnings?.find((w) => w?.text)?.text;
    if (note) toast(note);
    return `Inserted ${frags.length} fragment${frags.length === 1 ? '' : 's'} (${frags.map((f) => f.id).join(', ')}) into "${c.title || 'Untitled'}" (${c.id}) as one undo step${note ? `; note: ${note}` : ''}`;
  }

  private placeOps(c: EngineDocumentClient, frags: Fragment[]): Op[] | null {
    const spot = this.hooks.placement?.(c) ?? null;
    const page = c.doc.pages.find((p) => p.id === spot?.page) ?? c.doc.pages[0];
    if (!page) { toast(t('The drawing has no page to insert into.'), 'error'); return null; }
    const size = page.size === 'auto' ? pageSizeFor() : page.size;
    const centre: Point = spot && spot.page === page.id ? spot.at : [size.w / 2, size.h / 2];
    const boxes = frags.map(fragmentBounds).filter((b): b is NonNullable<typeof b> => !!b);
    const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
    const x1 = Math.max(...boxes.map((b) => b.x + b.w)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
    const dx = centre[0] - (x0 + x1) / 2, dy = centre[1] - (y0 + y1) / 2;
    const ops: Op[] = [];
    for (const f of frags) {
      const atoms = Object.fromEntries(Object.entries(f.atoms).map(([id, a]) => [id, { ...a, x: +(a.x + dx).toFixed(3), y: +(a.y + dy).toFixed(3) }]));
      ops.push({ op: 'set', path: ['objects', f.id], value: { ...f, atoms } });
      ops.push({ op: 'ins', path: ['pages', { id: page.id }, 'order'], value: f.id });
    }
    return ops;
  }

  private rename(raw: string): void {
    const c = session.active;
    const name = raw.trim();
    if (!c || !name || name === c.title) { if (c) this.hooks.titleInput.value = c.title; return; }
    c.commit(t('Rename Drawing'), [{ op: 'set', path: ['title'], value: name }]);
  }

  private async run(fn: () => Promise<unknown>, what: string): Promise<boolean> {
    return (await this.attempt(fn, what)) !== null;
  }

  private async attempt<T>(fn: () => Promise<T>, what: string): Promise<T | null> {
    try {
      return await fn();
    } catch (e) {
      toast(`${what}: ${errText(e)}`, 'error');
      return null;
    }
  }

  private follow(c: EngineDocumentClient | null): void {
    if (c === this.shown) return;
    this.off?.();
    this.off = null;
    this.shown = c;
    setAnalysisSource(c);
    setStoichSource(c);
    if (c) {
      this.hadDocument = true;
      this.hooks.hideHome();
      this.off = c.on((e) => {
        if (e.type === 'preview' || e.type === 'derived') return;
        this.sync();
        if (e.type === 'tx' || e.type === 'reset') this.hooks.changed?.(c, 'changed');
      });
      this.hooks.changed?.(c, 'opened');
    } else if (this.hadDocument) {
      this.hooks.showHome();
    }
    this.sync();
  }

  private sync(): void {
    const c = this.shown;
    setDocTitle(c ? c.title || t('Untitled') : '', !!c?.dirty);
    commandStateChanged();
  }
}
