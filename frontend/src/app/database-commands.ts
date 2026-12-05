import { fragmentsTouched, isEmpty } from '../canvas/selection';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import { DATABASES, type Info, type Record_, type Row, type Rules } from '../engine/database-api';
import { isFragment } from '../engine/model';
import { t } from '../i18n';
import { get, request } from '../io/api';
import { askDuplicate } from '../ui/database/duplicates-dialog';
import { fieldsDialog } from '../ui/database/fields-dialog';
import { newDatabaseDialog } from '../ui/database/new-dialog';
import { openDatabaseDialog } from '../ui/database/open-dialog';
import { databaseSettingsDialog } from '../ui/database/settings-dialog';
import type { DbWorkspaceHandle } from '../ui/database/workspace';
import { toast } from '../ui/toast';

export interface DatabaseCommandDeps {
  workspace: DbWorkspaceHandle;
  view: CanvasView;
  homeOpen(): boolean;
  leaveHome(): void;
}

interface ChemAnswer { text: string | null; report?: { severity?: string; text?: string }[] }
type AddAnswer = { ok: true; record: Record_ } | { ok: false; duplicates: Row[] };

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

let deps: DatabaseCommandDeps | null = null;

function hasStructure(view: CanvasView): boolean {
  const page = view.page();
  if (!view.client || !page) return false;
  const doc = view.doc;
  const walk = (ids: readonly string[]): boolean => ids.some((id) => {
    const o = doc.objects[id];
    if (!o || o.hidden) return false;
    if (o.kind === 'group') return walk(o.children);
    return isFragment(o) && Object.keys(o.atoms).length > 0;
  });
  return walk(page.order);
}

async function drawingMolfile(view: CanvasView): Promise<{ molfile: string; scope: 'selection' | 'page' }> {
  const c = view.client, page = view.page();
  if (!c || !page) throw new Error(t('Open a drawing with a structure first.'));
  const s = view.selection();
  const ids = isEmpty(s) ? [] : [...new Set([...fragmentsTouched(s), ...s.objects])];
  const query = new URLSearchParams({ format: 'molfile', scope: ids.length ? 'selection' : 'page', page: page.id, as: 'json' });
  if (ids.length) query.set('ids', ids.join(','));
  const out = await get<ChemAnswer>(`/api/documents/${encodeURIComponent(c.id)}/export?${query.toString()}`);
  if (!out.text?.trim()) throw new Error(t('The drawing has no structure to add.'));
  return { molfile: out.text, scope: ids.length ? 'selection' : 'page' };
}

async function addOnce(db: string, molfile: string, onDuplicate?: Rules['on_duplicate']): Promise<AddAnswer> {
  const res = await request(`${DATABASES}/${encodeURIComponent(db)}/records`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structure: { molfile }, ...(onDuplicate ? { on_duplicate: onDuplicate } : {}) }),
  });
  const body = (await res.json().catch(() => ({}))) as { detail?: unknown; duplicates?: Row[] };
  if (res.status === 409) {
    const detail = body.detail as { duplicates?: Row[] } | undefined;
    return { ok: false, duplicates: body.duplicates ?? detail?.duplicates ?? [] };
  }
  if (!res.ok) {
    const why = typeof body.detail === 'string' ? body.detail : res.status === 423 ? t('The database is open read-only.') : `HTTP ${res.status}`;
    throw new Error(why);
  }
  return { ok: true, record: body as unknown as Record_ };
}

async function targetDatabase(ws: DbWorkspaceHandle): Promise<Info | null> {
  if (ws.current()) return ws.current();
  await ws.refreshList();
  return ws.current();
}

function added(ws: DbWorkspaceHandle, info: Info, rec: Record_): void {
  const what = rec.batch > 1 ? t(`Added batch ${rec.batch} of record ${rec.number} to ${info.title}`) : t(`Added record ${rec.number} to ${info.title}`);
  toast(what, 'info', { label: t('Show'), run: () => { deps?.leaveHome(); ws.show(); ws.context().openRecord(rec.uid); } });
}

export async function addSelectionToDatabase(): Promise<void> {
  const d = deps;
  if (!d) return;
  const ws = d.workspace;
  let info: Info | null;
  try {
    info = await targetDatabase(ws);
  } catch {
    info = null;
  }
  if (!info) {
    toast(t('Open or create a database first.'), 'error', { label: t('New Database'), run: () => commands.run('new-database') });
    return;
  }
  if (info.readonly) { toast(t(`${info.title} is open read-only.`), 'error'); return; }
  let molfile: string;
  try {
    molfile = (await drawingMolfile(d.view)).molfile;
  } catch (e) {
    toast(t(`Nothing was added: ${errText(e)}`), 'error');
    return;
  }
  try {
    const first = await addOnce(info.db, molfile);
    if (first.ok) { added(ws, info, first.record); return; }
    const answer = await askDuplicate(info, first.duplicates);
    if (!answer) return;
    if (answer.choice === 'existing') {
      d.leaveHome();
      ws.show();
      ws.context().openRecord(answer.uid);
      return;
    }
    const again = await addOnce(info.db, molfile, answer.choice);
    if (again.ok) added(ws, info, again.record);
    else toast(t('The engine still reports a duplicate. Nothing was added.'), 'error');
  } catch (e) {
    toast(t(`Nothing was added to ${info.title}: ${errText(e)}`), 'error');
  }
}

export function databaseCommandDefs(d: DatabaseCommandDeps): CommandDef[] {
  const ws = d.workspace;
  const open = (info: Info | null): void => { if (info) { d.leaveHome(); ws.open(info); } };
  const current = (): boolean => !!ws.current();
  const writable = (): boolean => !!ws.current() && !ws.current()!.readonly;
  const view = (id: string, label: string, icon: string): CommandDef => ({
    id: `db-view-${id}`, label: () => t(label), group: 'Database', icon,
    description: `Shows the open database as a ${id} in the database workspace.`,
    when: 'Open a database first', enabled: current, checked: () => ws.visible() && ws.view() === id,
    run: () => { d.leaveHome(); ws.show(); ws.setView(id); },
  });
  return [
    {
      id: 'new-database', label: () => t('New Database...'), group: 'Database', icon: 'plus', mutates: true,
      description: 'Creates a structure database (one .fcdb file) with a title, in the Databases folder of the FormChem data folder or in a chosen folder, and opens it in the database workspace.',
      run: () => void newDatabaseDialog().then(open),
    },
    {
      id: 'open-database', label: () => t('Open Database...'), group: 'Database', icon: 'folderOpen',
      description: 'Opens a FormChem database (.fcdb) from the recent list or a path. A database another FormChem has open for writing opens read-only.',
      run: () => void openDatabaseDialog().then(open),
    },
    {
      id: 'close-database', label: () => t('Close Database'), group: 'Database', icon: 'close',
      description: 'Closes the current database in the database workspace and releases its lock.',
      when: 'Open a database first', enabled: current, run: () => ws.close(),
    },
    {
      id: 'database-settings', label: () => t('Database Settings...'), group: 'Database', icon: 'settings',
      description: 'Edits the title, description and duplicate rules (stereo, salts, what to do on a duplicate) of the current database.',
      when: 'Open a database first', enabled: current,
      run: () => { const info = ws.current(); if (info) void databaseSettingsDialog(info).then((next) => { if (next) void ws.internal().refreshInfo(); }); },
    },
    {
      id: 'database-fields', label: () => t('Fields...'), group: 'Database', icon: 'table',
      description: 'Adds, renames, orders, hides and deletes the fields of the current database, with units, significant figures, choices and computed properties.',
      when: 'Open a database first', enabled: current,
      run: () => fieldsDialog(() => ws.current(), () => ws.internal().refreshInfo()),
    },
    {
      id: 'add-to-database', label: () => t('Add to Database'), group: 'Database', icon: 'database', mutates: true,
      description: 'Registers the selected structure, or every structure on the page as one record, in the current database. A duplicate under the database rules offers Open Existing, Add as New Batch or Add Anyway.',
      when: 'Draw a structure and open a database first', enabled: () => (ws.visible() || hasStructure(d.view)) && writable(),
      run: () => {
        if (ws.visible() && !hasStructure(d.view)) {
          toast(t('Draw the structure in a drawing, then choose Add to Database there.'), 'info', { label: t('Back to the drawing'), run: () => ws.hide() });
          return;
        }
        void addSelectionToDatabase();
      },
    },
    {
      id: 'show-databases', label: () => t('Databases'), group: 'Database', icon: 'database', keys: ['Shift+Mod+D'],
      description: 'Opens the database workspace: open databases on the left, the records as a table, gallery or form.',
      checked: () => ws.visible(),
      run: () => { if (ws.visible()) ws.hide(); else { d.leaveHome(); ws.show(); } },
    },
    view('table', 'Table View', 'table'),
    view('gallery', 'Gallery View', 'sorter'),
    view('form', 'Form View', 'layout'),
  ];
}

export function registerDatabaseCommands(d: DatabaseCommandDeps): () => void {
  deps = d;
  const off = commands.register(...databaseCommandDefs(d));
  return () => { off(); if (deps === d) deps = null; };
}

export const databaseCommandIds = (): string[] => ['new-database', 'open-database', 'close-database', 'database-settings', 'database-fields', 'add-to-database', 'show-databases', 'db-view-table', 'db-view-gallery', 'db-view-form'];
