import { gridShown, onGridChange, setGridShown, SHOW_GRID_KEY } from '../../frontend/src/canvas/grid';
import { createRenderer } from '../../frontend/src/canvas/render';
import { isEmpty, selectAllOnPage } from '../../frontend/src/canvas/selection';
import { TOOLS } from '../../frontend/src/canvas/tools';
import { commitDraft, draftFor } from '../../frontend/src/canvas/tools/common';
import { deleteSelection } from '../../frontend/src/canvas/tools/edit';
import type { RenderDisplay } from '../../frontend/src/canvas/types';
import { CanvasView } from '../../frontend/src/canvas/view';
import { commands } from '../../frontend/src/commands/registry';
import { t } from '../../frontend/src/i18n';
import { q, setAttr, setClass } from '../../frontend/src/ui/dom';
import { mountToolRail, type ToolRail } from '../../frontend/src/ui/tool-rail';
import type { ChromeTool, DemoChrome } from './chrome';
import { fitContent } from './fit';
import { wireHistory } from './history';
import { wireKeys } from './keys';
import type { LocalDocumentClient } from './local-client';

export const DEMO_DISPLAY: RenderDisplay = {
  colorByElement: true,
  carbonLabels: 'none',
  aromaticCircle: false,
  valenceWarnings: true,
  stereoLabels: false,
};

export const STAGE_HTML = '<div class="fc-stage-col"><div class="fc-stage" aria-label="Drawing area" tabindex="-1"></div></div>';

export interface DemoCanvas { view: CanvasView; rail: ToolRail; fit(): void }

export function hideGridOnFirstRun(): void {
  try { if (localStorage.getItem(SHOW_GRID_KEY) === null) setGridShown(false); } catch { void 0; }
}

export function gridTool(): ChromeTool {
  return { id: 'grid', icon: 'grid', label: t('Show or hide the grid'), run: () => { setGridShown(!gridShown()); } };
}

export function mountDemoCanvas(chrome: DemoChrome, client: LocalDocumentClient, fitMax: number): DemoCanvas {
  const stageCol = q(chrome.workspace, '.fc-stage-col');
  const stage = q(chrome.workspace, '.fc-stage');
  const gridBtn = chrome.button('grid');
  const syncGrid = (): void => {
    const on = gridShown();
    setClass(stage, 'is-gridless', !on);
    setClass(gridBtn, 'is-on', on);
    setAttr(gridBtn, 'aria-pressed', on ? 'true' : 'false');
  };
  onGridChange(syncGrid);
  syncGrid();

  const view = new CanvasView(stage, { client, renderer: createRenderer(), tools: TOOLS, defaultTool: 'select' });
  view.setDisplay(DEMO_DISPLAY);
  const rail = mountToolRail(stageCol, view);
  wireHistory(chrome, client);

  const remove = (): void => {
    const sel = view.selection();
    if (isEmpty(sel)) return;
    const d = draftFor(view.context);
    deleteSelection(d, sel);
    if (commitDraft(view.context, t('Delete'), d)) view.clearSelection();
  };
  const fit = (): void => fitContent(view, fitMax);
  commands.register(
    ...rail.commands(),
    { id: 'delete', label: () => t('Delete'), group: 'Edit', keys: ['Delete', 'Backspace'], icon: 'delete', enabled: () => !isEmpty(view.selection()), run: remove },
    { id: 'select-all', label: () => t('Select All'), group: 'Edit', keys: ['Mod+A'], icon: 'selectAll', run: () => { const p = view.page(); if (p) view.setSelection(selectAllOnPage(client.doc, p)); } },
    { id: 'zoom-in', label: () => t('Zoom In'), group: 'View', keys: ['Mod+='], icon: 'zoomIn', run: () => view.zoomIn() },
    { id: 'zoom-out', label: () => t('Zoom Out'), group: 'View', keys: ['Mod+-'], icon: 'zoomOut', run: () => view.zoomOut() },
    { id: 'zoom-fit', label: () => t('Zoom to Fit'), group: 'View', keys: ['Mod+0'], icon: 'fitView', run: fit },
  );
  wireKeys();
  return { view, rail, fit };
}

export function whenSized(fn: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(fn));
}
