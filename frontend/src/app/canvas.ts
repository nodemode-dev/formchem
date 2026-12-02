import { createRenderer } from '../canvas/render';
import { EMPTY_SELECTION, fragmentSelection, fragmentsTouched, isEmpty, union } from '../canvas/selection';
import { TOOLS } from '../canvas/tools';
import type { RenderDisplay } from '../canvas/types';
import { CanvasView } from '../canvas/view';
import { commands } from '../commands/registry';
import type { EngineDocumentClient } from '../engine/client';
import type { Fragment, Id, Point } from '../engine/model';
import { session } from '../engine/session';
import { setAnalysisScope } from '../ui/analysis-panel';
import { loadSettings, pref, PREFS_EVENT } from '../ui/prefs/store';
import { mountToolRail, type ToolRail } from '../ui/tool-rail';
import { registerCanvasCommands } from './canvas-commands';
import { commandStateChanged } from './commands-shell';

export interface CanvasHosts { stage: HTMLElement; stageCol: HTMLElement }

export interface MountedCanvas {
  view: CanvasView;
  rail: ToolRail;
  placement(client: EngineDocumentClient): { page: Id; at: Point } | null;
  inserted(client: EngineDocumentClient, fragments: Fragment[]): void;
  preset(): string | undefined;
}

const PRESET_FOR: Record<string, string> = {
  journal1996: 'journal-1996',
  journalCompact: 'journal-b',
  presentation: 'large-screen',
  largePrint: 'new-document',
};

function display(): RenderDisplay {
  const carbons = pref('carbonLabels');
  return {
    colorByElement: pref('colorAtoms'),
    carbonLabels: carbons === 'terminal' || carbons === 'all' ? carbons : 'none',
    aromaticCircle: pref('aromaticStyle') === 'circle',
    valenceWarnings: pref('valenceWarnings'),
    stereoLabels: pref('stereoLabels'),
  };
}

export function mountCanvas(h: CanvasHosts, homeOpen: () => boolean): MountedCanvas {
  const view = new CanvasView(h.stage, { client: null, renderer: createRenderer(), tools: TOOLS, defaultTool: 'select' });
  const rail = mountToolRail(h.stageCol, view);
  const open = (): boolean => !!view.client && !homeOpen();
  commands.register(...rail.commands().map((c) => ({ ...c, enabled: open })));
  registerCanvasCommands({ view, homeOpen });

  view.setDisplay(display());
  document.addEventListener(PREFS_EVENT, () => view.setDisplay(display()));
  void loadSettings().then(() => view.setDisplay(display()));

  session.onActive((c) => view.setClient(c));

  const scope = (): void => {
    const s = view.selection();
    if (isEmpty(s)) setAnalysisScope(null);
    else {
      const ids = new Set<Id>(fragmentsTouched(s));
      for (const id of s.objects) if (view.doc.objects[id]?.kind === 'fragment') ids.add(id);
      setAnalysisScope([...ids]);
    }
    commandStateChanged();
  };
  view.on('selection', scope);
  view.on('client', () => commandStateChanged());

  return {
    view,
    rail,
    placement(client) {
      const page = view.page();
      if (view.client !== client || !page) return null;
      const r = view.root.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return { page: page.id, at: view.toDoc(r.left + r.width / 2, r.top + r.height / 2) };
    },
    inserted(client, fragments) {
      if (view.client !== client) return;
      let sel = EMPTY_SELECTION;
      for (const f of fragments) {
        const now = view.doc.objects[f.id];
        if (now?.kind === 'fragment') sel = union(sel, fragmentSelection(now));
      }
      view.setSelection(sel);
    },
    preset() {
      return PRESET_FOR[pref('drawStyle')];
    },
  };
}
