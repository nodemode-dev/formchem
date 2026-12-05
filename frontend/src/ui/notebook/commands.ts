import { commands, type CommandDef } from '../../commands/registry';
import { t } from '../../i18n';
import type { DatabaseWorkspace } from '../database/workspace-types';
import { toast } from '../toast';
import { notebookPane, registerNotebookView, showNotebook } from './notebook';
import type { EntryFormat } from './notebook-api';
import { bar, schemeLinkOpen } from './scheme-view';

const GROUP = 'Notebook';

function needEntry(): boolean {
  const p = notebookPane();
  return !!p?.db() && !!p.entry();
}

export function notebookCommands(ws: DatabaseWorkspace): CommandDef[] {
  return [
    {
      id: 'db-view-notebook', label: () => t('Notebook'), group: GROUP, icon: 'notes',
      description: t('Show the lab notebook of the open database.'),
      run: () => showNotebook(),
      enabled: () => !!ws.current(),
      checked: () => ws.visible() && !!notebookPane()?.root && !notebookPane()!.root.hidden,
    },
    {
      id: 'nb-new-entry', label: () => t('New Notebook Entry...'), group: GROUP, icon: 'add', mutates: true,
      description: t('Start a notebook entry from a template in the open database.'),
      run: async () => {
        if (!ws.current()) { toast(t('Open a database first; notebook entries live inside it.'), 'error'); return; }
        showNotebook();
        await notebookPane()?.newEntry();
      },
      enabled: () => !!ws.current() && !ws.current()!.readonly,
    },
    {
      id: 'nb-sign-entry', label: () => t('Sign Notebook Entry...'), group: GROUP, icon: 'lock', mutates: true,
      description: t('Sign the shown entry with your name and its content hash.'),
      run: () => notebookPane()?.editor.sign(),
      enabled: () => needEntry() && !notebookPane()!.db()!.readonly,
    },
    {
      id: 'nb-export-entry', label: () => t('Export Notebook Entry...'), group: GROUP, icon: 'download',
      description: t('Export the shown entry as a self-contained HTML page or as JSON.'),
      params: { format: { type: 'string', enum: ['html', 'json'], description: 'html (default) or json' } },
      run: (p) => notebookPane()?.editor.exportAs((p?.format === 'json' ? 'json' : 'html') as EntryFormat),
      enabled: () => needEntry(),
    },
    {
      id: 'nb-save-scheme', label: () => t('Save Scheme to Entry'), group: GROUP, icon: 'save', mutates: true,
      description: t('Save the drawing opened with Edit Scheme back into its notebook entry.'),
      run: () => bar().saveNow(),
      enabled: () => schemeLinkOpen(),
    },
  ];
}

export function registerNotebook(ws: DatabaseWorkspace): () => void {
  registerNotebookView(ws);
  return commands.register(...notebookCommands(ws));
}
