import { fragmentsTouched, isEmpty } from '../../../frontend/src/canvas/selection';
import type { FormChemDocument, Id } from '../../../frontend/src/engine/model';
import { t } from '../../../frontend/src/i18n';
import { setAttr, setClass } from '../../../frontend/src/ui/dom';
import { isStoichOpen, mountStoichPanel, onStoichToggle, setStoichOpen, setStoichScope, setStoichSource, STOICH_OPEN_KEY, toggleStoich } from '../../../frontend/src/ui/stoich-panel';
import { gridTool, hideGridOnFirstRun, mountDemoCanvas, STAGE_HTML, whenSized } from '../../shared/canvas';
import { mountDemoChrome } from '../../shared/chrome';
import { historyTools } from '../../shared/history';
import { LocalDocumentClient } from '../../shared/local-client';
import { withMechanism } from './mechanism';
import scheme from './scheme.json';

const FIT_MAX = 160;

const fresh = (): FormChemDocument => withMechanism(structuredClone(scheme) as unknown as FormChemDocument);

export function startDemo(): void {
  hideGridOnFirstRun();
  try { localStorage.setItem(STOICH_OPEN_KEY, '1'); } catch { void 0; }
  const client = new LocalDocumentClient(fresh());
  const chrome = mountDemoChrome({
    title: t('Reactions demo'),
    workspace: STAGE_HTML,
    tools: [
      ...historyTools(),
      { id: 'reset', icon: 'refresh', label: t('Start again with the prepared scheme'), run: () => reset() },
      gridTool(),
      { id: 'stoich', icon: 'table', label: t('Show or hide the stoichiometry grid'), run: () => toggleStoich() },
    ],
  });
  const { view, fit } = mountDemoCanvas(chrome, client, FIT_MAX);
  mountStoichPanel(chrome.workspace);
  setStoichSource(client);
  setStoichOpen(true);
  const stoichBtn = chrome.button('stoich');
  const syncStoich = (open: boolean): void => {
    setClass(stoichBtn, 'is-on', open);
    setAttr(stoichBtn, 'aria-pressed', open ? 'true' : 'false');
  };
  onStoichToggle(syncStoich);
  syncStoich(isStoichOpen());

  view.on('selection', () => {
    const s = view.selection();
    setStoichScope(isEmpty(s) ? null : [...new Set<Id>([...fragmentsTouched(s), ...s.objects])], view.page()?.id ?? null);
  });

  function reset(): void {
    client.replace(fresh());
    view.clearSelection();
    fit();
  }

  chrome.setHint(t('Click a structure or an arrow to show its step. Type a mass, volume or equivalents in the grid; the rest follows. Hover an atom and press a key to change it.'));
  whenSized(() => {
    fit();
    view.focus();
    chrome.reveal();
  });
}
