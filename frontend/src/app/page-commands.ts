import { setSnapAtoms, snapAtomsOn } from '../canvas/grid';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import type { EngineDocumentClient } from '../engine/client';
import { pageSizeFor, type FormChemDocument, type Id } from '../engine/model';
import { applyOps } from '../engine/ops';
import { t } from '../i18n';
import { askAgentUndo } from '../ui/agent-undo-dialog';
import { askPageSetup } from '../ui/page-setup-dialog';
import { mountPageStrip, type PageStrip } from '../ui/page-strip';
import { toast } from '../ui/toast';
import { addPageEdit, deletePageEdit, duplicatePageEdit, fitPageEdit, movePageEdit, pageSetupEdit, type PageEdit, type PageSetup } from './documents';

export interface PageCommandDeps {
  view: CanvasView;
  stage: HTMLElement;
  homeOpen(): boolean;
}

const SAVE_HISTORY = 'save_history';
const NEED_DRAWING = 'Open or create a drawing first';

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

let deps: PageCommandDeps | null = null;

function ready(): boolean {
  return !!deps && !!deps.view.client && !deps.homeOpen();
}

function run(edit: PageEdit | null, refuse?: string): string | undefined {
  const d = deps;
  if (!d || !edit) {
    if (refuse) toast(refuse);
    return undefined;
  }
  const c = d.view.client;
  if (!c || !c.commit(edit.label, edit.ops)) return undefined;
  d.view.setPage(edit.page);
  const n = d.view.pageIndex() + 1;
  return `${edit.label}: now on page ${n} of ${d.view.pageCount()} (${edit.page})`;
}

function current(): Id | null {
  return deps?.view.page()?.id ?? null;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

function setupFromParams(p: Record<string, unknown>): PageSetup {
  const out: PageSetup = {};
  const w = num(p.width), h = num(p.height);
  if (p.auto === true) out.size = 'auto';
  else if (w !== undefined && h !== undefined) out.size = p.orientation === 'landscape' ? { w: Math.max(w, h), h: Math.min(w, h) } : p.orientation === 'portrait' ? { w: Math.min(w, h), h: Math.max(w, h) } : { w, h };
  const m = num(p.margins);
  if (m !== undefined) out.margins = m;
  for (const k of ['header', 'footer', 'name'] as const) if (str(p[k]) !== undefined) out[k] = str(p[k]);
  return out;
}

async function pageSetup(params?: Record<string, unknown>): Promise<string | undefined> {
  const d = deps;
  const page = d?.view.page();
  if (!d || !page || !d.view.client) return undefined;
  const doc = d.view.doc;
  if (params && Object.keys(params).length) {
    const all = params.scope === 'all';
    return run(pageSetupEdit(doc, all ? doc.pages.map((p) => p.id) : [page.id], setupFromParams(params)), t('The page already has that setup.'));
  }
  const answer = await askPageSetup({ page, pages: doc.pages.length, defaultPaper: pageSizeFor(navigator.language) });
  if (!answer) return undefined;
  const ids = answer.scope === 'all' ? doc.pages.map((p) => p.id) : [page.id];
  const now = d.view.doc;
  const shared = pageSetupEdit(now, ids, { size: answer.size, margins: answer.margins, header: answer.header, footer: answer.footer });
  const named = pageSetupEdit(shared ? applyEdit(now, shared) : now, [page.id], { name: answer.name });
  const ops = [...(shared?.ops ?? []), ...(named?.ops ?? [])];
  return run(ops.length ? { label: t('Page Setup'), ops, page: page.id } : null);
}

const applyEdit = (doc: FormChemDocument, edit: PageEdit): FormChemDocument => applyOps(doc, edit.ops).doc;

async function undoAgentChanges(params?: Record<string, unknown>): Promise<string | undefined> {
  const c = deps?.view.client as EngineDocumentClient | null | undefined;
  if (!c || typeof c.undoHistory !== 'function') return undefined;
  try {
    const history = await c.undoHistory();
    if (!history.agent_steps.length) { toast(t('No agent change is left in the undo history of this drawing.')); return undefined; }
    const wanted = str(params?.step);
    const pick = wanted ? history.agent_steps.find((s) => s.step === wanted) ?? null : await askAgentUndo(history.agent_steps);
    if (!pick) return undefined;
    const res = await c.undoAgentSince(pick.step);
    const text = res.user_steps
      ? t(`Undid ${res.undone} steps: ${res.agent_steps} agent steps and ${res.user_steps} of yours made in between. Redo brings them back.`)
      : t(`Undid ${res.agent_steps} agent steps. Redo brings them back.`);
    toast(text);
    return text;
  } catch (e) {
    toast(t(`Could not undo the agent changes: ${errText(e)}`), 'error');
    return undefined;
  }
}

function saveHistoryOn(): boolean {
  return deps?.view.client?.doc.meta?.[SAVE_HISTORY] === true;
}

function toggleSaveHistory(on?: boolean): { on: boolean } | undefined {
  const c = deps?.view.client;
  if (!c) return undefined;
  const next = on ?? !saveHistoryOn();
  if (next === saveHistoryOn()) return { on: next };
  c.commit(next ? t('Save Undo History with the File') : t('Stop Saving Undo History'), [{ op: 'set', path: ['meta', SAVE_HISTORY], value: next ? true : undefined }]);
  return { on: next };
}

function pageCommandDefs(): CommandDef[] {
  const v = (): CanvasView => deps!.view;
  const doc = (): CanvasView['doc'] => v().doc;
  const many = (): boolean => ready() && v().pageCount() > 1;
  return [
    {
      id: 'new-page', label: () => t('New Page'), group: 'Page', icon: 'slideAdd', mutates: true, when: NEED_DRAWING,
      description: 'Adds an empty page after the current one, with the same size, margins, header and footer, and shows it.',
      enabled: ready, run: () => run(addPageEdit(doc(), current())),
    },
    {
      id: 'duplicate-page', label: () => t('Duplicate Page'), group: 'Page', icon: 'duplicate', mutates: true, when: NEED_DRAWING,
      description: 'Copies the current page with everything on it (new object ids) right after it and shows the copy.',
      enabled: ready, run: () => { const id = current(); return id ? run(duplicatePageEdit(doc(), id)) : undefined; },
    },
    {
      id: 'delete-page', label: () => t('Delete Page'), group: 'Page', icon: 'delete', mutates: true, risky: true, when: NEED_DRAWING,
      description: 'Deletes the current page and everything on it as one undo step. The last page of a drawing stays.',
      enabled: many, run: () => { const id = current(); return id ? run(deletePageEdit(doc(), id), t('A drawing keeps at least one page.')) : undefined; },
    },
    {
      id: 'move-page-left', label: () => t('Move Page Earlier'), group: 'Page', icon: 'chevronLeft', mutates: true, when: NEED_DRAWING,
      description: 'Moves the current page one place towards the start.',
      enabled: () => many() && v().pageIndex() > 0, run: () => { const id = current(); return id ? run(movePageEdit(doc(), id, v().pageIndex() - 1)) : undefined; },
    },
    {
      id: 'move-page-right', label: () => t('Move Page Later'), group: 'Page', icon: 'chevronRight', mutates: true, when: NEED_DRAWING,
      description: 'Moves the current page one place towards the end.',
      enabled: () => many() && v().pageIndex() < v().pageCount() - 1, run: () => { const id = current(); return id ? run(movePageEdit(doc(), id, v().pageIndex() + 1)) : undefined; },
    },
    {
      id: 'move-page', label: () => t('Move Page To...'), group: 'Page', icon: 'arrange', mutates: true, when: NEED_DRAWING,
      description: 'Moves the current page to a position (1 is the first page).',
      params: { to: { type: 'integer', required: true, min: 1, description: 'New position, 1 based' } },
      enabled: many, run: (p) => { const id = current(), to = num(p?.to); return id && to !== undefined ? run(movePageEdit(doc(), id, to - 1)) : undefined; },
    },
    {
      id: 'next-page', label: () => t('Next Page'), group: 'Page', icon: 'chevronRight', keys: ['Mod+PageDown'], when: NEED_DRAWING,
      description: 'Shows the next page of the drawing.',
      enabled: () => many() && v().pageIndex() < v().pageCount() - 1, run: () => v().stepPage(1),
    },
    {
      id: 'previous-page', label: () => t('Previous Page'), group: 'Page', icon: 'chevronLeft', keys: ['Mod+PageUp'], when: NEED_DRAWING,
      description: 'Shows the previous page of the drawing.',
      enabled: () => many() && v().pageIndex() > 0, run: () => v().stepPage(-1),
    },
    {
      id: 'go-to-page', label: () => t('Go to Page...'), group: 'Page', icon: 'slides', when: NEED_DRAWING,
      description: 'Shows a page by its number (1 is the first page).',
      params: { page: { type: 'integer', required: true, min: 1, description: 'Page number, 1 based' } },
      enabled: ready, run: (p) => { const n = num(p?.page); const pg = n !== undefined ? doc().pages[Math.round(n) - 1] : undefined; if (pg) v().setPage(pg.id); return pg ? `page ${Math.round(n!)} of ${doc().pages.length}` : undefined; },
    },
    {
      id: 'page-setup', label: () => t('Page Setup...'), group: 'Page', icon: 'headerFooter', mutates: true, when: NEED_DRAWING,
      description: 'Page size (paper and orientation, a poster of up to 20 by 20 pages, or an auto-grow canvas), margins, header, footer and name, for this page or all pages. With parameters it applies them without the dialog.',
      params: {
        width: { type: 'number', min: 36, max: 5000, description: 'Page width in points' },
        height: { type: 'number', min: 36, max: 5000, description: 'Page height in points' },
        orientation: { type: 'string', enum: ['portrait', 'landscape'] },
        auto: { type: 'boolean', description: 'Auto-grow canvas instead of a fixed size' },
        margins: { type: 'number', min: 0, max: 288, description: 'Margin in points' },
        header: { type: 'string', description: 'Header text; fields {page}, {pages}, {file}, {date}' },
        footer: { type: 'string', description: 'Footer text; same fields' },
        name: { type: 'string', description: 'Page name' },
        scope: { type: 'string', enum: ['page', 'all'] },
      },
      enabled: ready, run: (p) => pageSetup(p),
    },
    {
      id: 'fit-page-to-drawing', label: () => t('Fit Page to Drawing'), group: 'Page', icon: 'fitView', mutates: true, when: NEED_DRAWING,
      description: 'Shrinks the current page to the drawing plus the page margin, moving the drawing to the top left margin, for single-figure journal files.',
      enabled: ready,
      run: () => {
        const id = current();
        const r = v().renderer as CanvasView['renderer'] & { objectBox?: (id: Id) => { x: number; y: number; w: number; h: number } | null };
        return id ? run(fitPageEdit(doc(), id, r.objectBox ? (o) => r.objectBox!(o) : undefined), t('There is nothing on the page to fit.')) : undefined;
      },
    },
    {
      id: 'snap-atoms-to-grid', label: () => t('Snap Atoms to Grid'), group: 'View', icon: 'grid',
      description: 'With Snap to Grid on, atoms snap to the grid too. Off by default, so only text, arrows and shapes snap.',
      params: { on: { type: 'boolean' } },
      checked: snapAtomsOn, run: (p) => ({ on: setSnapAtoms(typeof p?.on === 'boolean' ? p.on : !snapAtomsOn()) }),
    },
    {
      id: 'save-undo-history', label: () => t('Save Undo History with the File'), group: 'Edit', icon: 'history', mutates: true, when: NEED_DRAWING,
      description: 'Keeps up to 20 MB of this drawing\'s undo steps inside the saved file, so Undo still works after reopening it. Off by default to keep files small.',
      params: { on: { type: 'boolean' } },
      enabled: ready, checked: saveHistoryOn, run: (p) => toggleSaveHistory(typeof p?.on === 'boolean' ? p.on : undefined),
    },
    {
      id: 'undo-agent-changes', label: () => t('Undo Agent Changes Since...'), group: 'Edit', icon: 'undo', mutates: true, when: NEED_DRAWING,
      description: 'Lists the agent steps still in the undo history and goes back to before the one you choose; every step can be redone.',
      params: { step: { type: 'string', description: 'Agent step id from the undo history; left out, a list opens' } },
      enabled: ready, run: (p) => undoAgentChanges(p),
    },
  ];
}

export function registerPageCommands(d: PageCommandDeps): () => void {
  deps = d;
  const strip: PageStrip = mountPageStrip(d.stage, {
    view: d.view,
    movePage: (id, to) => { run(movePageEdit(d.view.doc, id, to)); },
  });
  const off = commands.register(...pageCommandDefs());
  return () => { off(); strip.dispose(); deps = null; };
}
