import '../../styles/database-find.css';
import { commands, type CommandDef } from '../../commands/registry';
import { databaseApi } from '../../engine/database-api';
import { t } from '../../i18n';
import type { DatabaseWorkspace } from '../database/workspace-types';
import { toast } from '../toast';
import { openCombine } from './combine-dialog';
import { openExport } from './export-dialog';
import { openImport } from './import-dialog';
import { mountHitlists } from './hitlists';
import { mountPlot } from './plot';
import { mountQueries } from './queries';
import { openQueryBuilder } from './query-builder';
import { describeQuery } from './query-text';
import { askSaveQuery } from './save-query-dialog';
import { mountSearchBar, type SearchBar } from './search-bar';
import { errText } from './shared';

export { setFindDrawing } from './drawing';

const NEED_DB = 'Open a database first';

type ViewSwitch = { showView?(id: string): void; setView?(id: string): void };

export function registerDatabaseFind(ws: DatabaseWorkspace): void {
  let bar: SearchBar | null = null;
  const ctx = () => ws.context();
  const open = (): boolean => !!ws.current();
  const writable = (): boolean => open() && !ws.current()?.readonly;
  const front = (): void => { if (!ws.visible()) ws.show(); };
  const view = (id: string): void => {
    front();
    const w = ws as unknown as ViewSwitch;
    if (w.showView) w.showView(id);
    else w.setView?.(id);
  };

  ws.registerToolbar({ id: 'search', order: 10, mount: (host, c) => (bar = mountSearchBar(host, c, () => openQueryBuilder(c))) });
  ws.registerSidebar({ id: 'hitlists', label: t('Hit Lists'), order: 20, mount: mountHitlists });
  ws.registerSidebar({ id: 'queries', label: t('Saved Queries'), order: 30, mount: mountQueries });
  ws.registerView({ id: 'plot', label: t('Plot'), icon: 'chart', order: 40, mount: mountPlot });

  const saveQuery = async (): Promise<void> => {
    const c = ctx(), info = c.info(), id = c.hitlist();
    if (!info) return;
    const hl = id === null ? null : (await databaseApi.hitlists(info.db).catch(() => [])).find((h) => h.id === id) ?? null;
    if (!hl?.query) { openQueryBuilder(c); toast(t('Build the query, then use Save Query.')); return; }
    const text = describeQuery(hl.query, info);
    await askSaveQuery(info.db, hl.query, hl.name || (text.length > 60 ? `${text.slice(0, 57)}...` : text));
  };
  const failed = (say: (why: string) => string) => (e: unknown): void => toast(say(errText(e)), 'error');

  const defs: CommandDef[] = [
    {
      id: 'db-search', label: () => t('Search Database'), group: 'Database', icon: 'search', when: NEED_DB, enabled: open,
      description: 'Shows the database workspace and puts the cursor in its search box, which searches text fields, uid, formula and SMILES; with a query given, runs it as plain text and shows the hit list.',
      params: { text: { type: 'string', description: 'Text to search for at once', example: 'aspirin' } },
      run: (p) => {
        front();
        bar?.focus();
        const text = typeof p?.text === 'string' ? p.text.trim() : '';
        if (text && bar) bar.search(text);
      },
    },
    {
      id: 'db-advanced-search', label: () => t('Advanced Search...'), group: 'Database', icon: 'find', when: NEED_DB, enabled: open,
      description: 'Opens the query builder: exact, substructure, similarity, formula, mass, text, number, date, choice, empty and hit list terms in AND, OR and NOT groups, within the current hit list or the whole database, and Save Query.',
      run: () => { front(); openQueryBuilder(ctx()); },
    },
    {
      id: 'db-import', label: () => t('Import Records...'), group: 'Database', icon: 'upload', when: NEED_DB, enabled: writable, mutates: true,
      description: 'Opens the Import dialog for SD, RD, SMILES, CSV, TSV and FormChem files: column mapping with detected types, new, append or merge on a key, a dry-run count before writing, progress with Stop, and the report of failed records.',
      params: { path: { type: 'string', description: 'Absolute path of the file to preview at once' } },
      run: (p) => { front(); openImport(ctx(), typeof p?.path === 'string' ? p.path : undefined); },
    },
    {
      id: 'db-export', label: () => t('Export Records...'), group: 'Database', icon: 'download', when: NEED_DB, enabled: open,
      description: 'Opens the Export dialog: SD (V2000 or V3000), SMILES or CSV with structures as SMILES or InChI, chosen fields, for the hit list, the selection or every record.',
      run: () => { void openExport(ctx()).catch(failed((why) => t(`Could not export: ${why}`))); },
    },
    {
      id: 'db-view-plot', label: () => t('Plot'), group: 'Database', icon: 'chart', when: NEED_DB, enabled: open,
      description: 'Shows the plot view: a histogram of one field or a scatter of two with an optional least squares line and R squared, colour by a field, and rectangle or lasso selection that becomes a hit list.',
      run: () => view('plot'),
    },
    {
      id: 'db-combine-hitlists', label: () => t('Combine Hit Lists...'), group: 'Database', icon: 'layers', when: NEED_DB, enabled: open,
      description: 'Combines two hit lists by union, intersection or difference into a new hit list, which becomes the current one.',
      run: () => { front(); void openCombine(ctx()).catch(failed((why) => t(`Could not combine the hit lists: ${why}`))); },
    },
    {
      id: 'db-save-query', label: () => t('Save Query...'), group: 'Database', icon: 'save', when: NEED_DB, enabled: writable, mutates: true,
      description: 'Saves the query behind the current hit list in the saved queries tree, in a folder you name; with no query behind it, opens Advanced Search.',
      run: () => { void saveQuery().catch(failed((why) => t(`Could not save the query: ${why}`))); },
    },
  ];
  commands.register(...defs);
}
