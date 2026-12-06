import { commands, formatKeys } from '../../frontend/src/commands/registry';
import { t } from '../../frontend/src/i18n';
import { setDisabled, setTitle } from '../../frontend/src/ui/dom';
import type { ChromeTool, DemoChrome } from './chrome';
import type { LocalDocumentClient } from './local-client';

const UNDO_KEYS = ['Mod+Z'];
const REDO_KEYS = ['Shift+Mod+Z', 'Mod+Y'];

const undoTip = (what: string | null): string => {
  const keys = formatKeys(UNDO_KEYS[0]);
  return what ? t(`Undo ${what} (${keys})`) : t(`Undo (${keys})`);
};

const redoTip = (what: string | null): string => {
  const keys = formatKeys(REDO_KEYS[0]);
  return what ? t(`Redo ${what} (${keys})`) : t(`Redo (${keys})`);
};

export function historyTools(): ChromeTool[] {
  return [
    { id: 'undo', icon: 'undo', label: undoTip(null), run: () => { commands.run('undo'); } },
    { id: 'redo', icon: 'redo', label: redoTip(null), run: () => { commands.run('redo'); } },
  ];
}

export function wireHistory(chrome: DemoChrome, client: LocalDocumentClient): () => void {
  const undo = chrome.button('undo');
  const redo = chrome.button('redo');
  const sync = (): void => {
    setDisabled(undo, !client.canUndo());
    setDisabled(redo, !client.canRedo());
    setTitle(undo, undoTip(client.undoLabel()));
    setTitle(redo, redoTip(client.redoLabel()));
  };
  const off = client.on(sync);
  sync();
  const offCommands = commands.register(
    { id: 'undo', label: () => t('Undo'), group: 'Edit', keys: [...UNDO_KEYS], icon: 'undo', enabled: () => client.canUndo(), run: () => { void client.undo(); } },
    { id: 'redo', label: () => t('Redo'), group: 'Edit', keys: [...REDO_KEYS], icon: 'redo', enabled: () => client.canRedo(), run: () => { void client.redo(); } },
  );
  return () => { off(); offCommands(); };
}
