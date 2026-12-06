import { marksView, onMarksView } from '../canvas/marks-options';
import { createRenderer } from '../canvas/render';
import { Rulers } from '../canvas/rulers';
import { EMPTY_SELECTION, fragmentSelection, fragmentsTouched, isEmpty, union } from '../canvas/selection';
import { TOOLS } from '../canvas/tools';
import type { RenderDisplay } from '../canvas/types';
import { CanvasView } from '../canvas/view';
import { commands } from '../commands/registry';
import type { EngineDocumentClient } from '../engine/client';
import type { Fragment, Id, Point, StyleOverride } from '../engine/model';
import { session } from '../engine/session';
import { registerAbbreviationCommands } from '../ui/abbreviation-dialog';
import { setAnalysisScope } from '../ui/analysis-panel';
import { registerAtomPropertyCommands } from '../ui/atom-properties';
import { mountFindBar } from '../ui/find-bar';
import { drawStyleOverride, drawStylePreset, loadSettings, pref, PREFS_EVENT } from '../ui/prefs/store';
import { setStoichScope } from '../ui/stoich-panel';
import { mountToolRail, type ToolRail } from '../ui/tool-rail';
import { registerCanvasCommands } from './canvas-commands';
import { registerChemCommands } from './chem-commands';
import { commandStateChanged } from './commands-shell';
import { registerExportCommands } from './export-commands';
import { registerGridCommands } from './grid-commands';
import { objectCommandDefs } from './object-commands';
import { registerReactionCommands } from './reaction-commands';
import { registerStandardiseCommand } from './standardise-command';
import { registerView3dCommands } from './view3d-commands';
import { registerXtbCommands } from './xtb-commands';

export interface CanvasHosts { stage: HTMLElement; stageCol: HTMLElement }

export interface MountedCanvas {
  view: CanvasView;
  rail: ToolRail;
  placement(client: EngineDocumentClient): { page: Id; at: Point } | null;
  inserted(client: EngineDocumentClient, fragments: Fragment[]): void;
  preset(): string | undefined;
  style(): StyleOverride;
}

export function display(): RenderDisplay {
  const carbons = pref('carbonLabels');
  return {
    colorByElement: pref('colorAtoms'),
    carbonLabels: carbons === 'terminal' || carbons === 'all' ? carbons : 'none',
    aromaticCircle: pref('aromaticStyle') === 'circle',
    valenceWarnings: pref('valenceWarnings'),
    stereoLabels: pref('stereoLabels'),
    enhancedStereo: marksView().enhanced,
    queryMarks: marksView().query,
    groupColours: marksView().groupColours,
  };
}

export function mountCanvas(h: CanvasHosts, homeOpen: () => boolean): MountedCanvas {
  const view = new CanvasView(h.stage, { client: null, renderer: createRenderer(), tools: TOOLS, defaultTool: 'select' });
  const rail = mountToolRail(h.stageCol, view);
  const open = (): boolean => !!view.client && !homeOpen();
  commands.register(...rail.commands().map((c) => ({ ...c, enabled: open })));
  const rulers = new Rulers(h.stage, view);
  rulers.onChange(() => commandStateChanged());
  const find = mountFindBar(h.stage, view);
  find.onChange(() => commandStateChanged());
  registerCanvasCommands({ view, homeOpen, find, rulers });
  registerGridCommands(view, homeOpen);
  commands.register(...objectCommandDefs(view, () => open() && !isEmpty(view.selection())));
  registerReactionCommands({ view, homeOpen });
  registerChemCommands({ host: view, homeOpen });
  registerAtomPropertyCommands({ view, homeOpen });
  registerAbbreviationCommands({ view, homeOpen });
  registerExportCommands({ view, homeOpen, display });
  registerStandardiseCommand({ host: view, homeOpen });
  registerView3dCommands({ view, homeOpen });
  registerXtbCommands({ view, homeOpen });
  onMarksView(() => view.setDisplay(display()));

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
    setStoichScope(isEmpty(s) ? null : [...new Set<Id>([...fragmentsTouched(s), ...s.objects])], view.page()?.id ?? null);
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
      return drawStylePreset(pref('drawStyle'));
    },
    style() {
      return drawStyleOverride();
    },
  };
}
