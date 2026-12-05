import { pictureSvg, picturePng } from '../../../frontend/src/app/picture';
import { saveFile } from '../../../frontend/src/app/save-file';
import type { FormChemDocument } from '../../../frontend/src/engine/model';
import { t } from '../../../frontend/src/i18n';
import { q } from '../../../frontend/src/ui/dom';
import { toast } from '../../../frontend/src/ui/toast';
import { DEMO_DISPLAY, gridTool, hideGridOnFirstRun, mountDemoCanvas, STAGE_HTML, whenSized } from '../../shared/canvas';
import { mountDemoChrome } from '../../shared/chrome';
import { historyTools } from '../../shared/history';
import { LocalDocumentClient } from '../../shared/local-client';
import { mountDemoAnalysis } from './analysis';
import aspirin from './aspirin.json';

const FIT_MAX = 220;
const DPI = 300;

const fresh = (): FormChemDocument => structuredClone(aspirin) as unknown as FormChemDocument;

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

export function startDemo(): void {
  hideGridOnFirstRun();
  const client = new LocalDocumentClient(fresh());
  const chrome = mountDemoChrome({
    title: t('Drawing demo'),
    workspace: `${STAGE_HTML}<aside class="fc-panel is-open" aria-label="Analysis"></aside>`,
    tools: [
      ...historyTools(),
      { id: 'reset', icon: 'refresh', label: t('Start again with aspirin'), run: () => reset() },
      gridTool(),
      { id: 'svg', icon: 'download', label: t('Export the drawing as SVG'), text: 'SVG', run: () => void exportSvg() },
      { id: 'png', icon: 'fileImage', label: t(`Export the drawing as PNG at ${DPI} dpi`), text: 'PNG', run: () => void exportPng() },
    ],
  });
  const { view, fit } = mountDemoCanvas(chrome, client, FIT_MAX);
  const analysis = mountDemoAnalysis(q(chrome.workspace, '.fc-panel'), view);
  client.on(() => analysis.refresh());

  function reset(): void {
    client.replace(fresh());
    view.clearSelection();
    fit();
  }

  async function exportSvg(): Promise<void> {
    try {
      const pic = await pictureSvg(client.doc, null, { scale: 1, margin: 12, background: 'white', embedSource: true, fonts: 'none', display: DEMO_DISPLAY });
      await saveFile({ name: 'formchem-demo.svg', mime: 'image/svg+xml', data: pic.svg });
      toast(t('Exported the drawing as SVG.'));
    } catch (e) {
      toast(t(`Could not export the SVG: ${errText(e)}`), 'error');
    }
  }

  async function exportPng(): Promise<void> {
    try {
      const pic = await pictureSvg(client.doc, null, { scale: 1, margin: 12, background: 'white', embedSource: false, fonts: 'none', display: DEMO_DISPLAY });
      const png = await picturePng(pic, DPI, 'white', client.doc);
      await saveFile({ name: 'formchem-demo.png', mime: 'image/png', data: png });
      toast(t(`Exported the drawing as PNG at ${DPI} dpi.`));
    } catch (e) {
      toast(t(`Could not export the PNG: ${errText(e)}`), 'error');
    }
  }

  chrome.setHint(t('Hover an atom and press N, O or S to change it, + or - for a charge, 1 to 9 for a chain. Hover a bond and press 2 for a double bond. Tools: B bonds, R rings, C chains, A labels.'));
  whenSized(() => {
    fit();
    view.focus();
    chrome.reveal();
  });
}
