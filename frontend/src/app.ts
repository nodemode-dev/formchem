import { mountAgentActivity } from './app/agent-activity';
import { registerAgentWindow } from './app/agent-window';
import { display as canvasDisplay, mountCanvas } from './app/canvas';
import { gridShown, onGridChange, setGridShown } from './canvas/grid';
import { mirrorCatalogue } from './app/catalogue';
import { mountClipboard } from './app/clipboard';
import { mountCloseGuard } from './app/close-guard';
import { commandStateChanged, FIELD_NATIVE, registerShellCommands } from './app/commands-shell';
import { registerDatabaseCommands } from './app/database-commands';
import { DocumentActions } from './app/documents';
import { mountImport } from './app/import-files';
import { registerSpectrumCommands } from './app/spectrum-commands';
import { mountSpectrumLinks } from './canvas/spectrum-links';
import { databaseApi, type Info } from './engine/database-api';
import { session } from './engine/session';
import { showHandoffs } from './app/handoffs';
import { buildMenus } from './app/menus';
import { registerNameCommands } from './app/name-commands';
import { registerAnnotationCommands } from './app/annotation-commands';
import { registerPageCommands } from './app/page-commands';
import { registerStyleCommands } from './app/style-commands';
import { registerGlasswareCommands } from './ui/glassware-dialog';
import { registerHelmCommands } from './app/helm-commands';
import { handleDeepLink, liveActive, mountLiveStructures, saveLive, type LiveDeps } from './app/live-structures';
import { mountA11y, prepareA11y } from './canvas/a11y';
import { registerStructureLibrary } from './ui/library-dialog';
import { mountFileChangedBar } from './ui/file-changed-bar';
import { registerNmrCommands } from './app/nmr-commands';
import { answerWindowTools } from './app/window-tools';
import { commands } from './commands/registry';
import { Dock } from './dock/dock';
import { formchemDock, reserveDock, setDockTourSeen, type OwnKind } from './dock-adapter';
import { mountExtensions } from './extensions/host';
import { t } from './i18n';
import { live } from './io/live';
import { agentsDialog } from './ui/agents-dialog';
import { isAnalysisOpen, mountAnalysisPanel, toggleAnalysis } from './ui/analysis-panel';
import { brandMark, PRODUCT_NAME } from './ui/brand';
import { mountPalette, openPalette, paletteOpen } from './ui/command-palette';
import { openContextMenu } from './ui/context-menu';
import { mountDatabaseWorkspace } from './ui/database/workspace';
import { registerDatabaseFind, setFindDrawing } from './ui/database-find';
import { anyDialogOpen } from './ui/dialogs';
import { inTauri, isMac, mountOnce, q, revealApp, setClass } from './ui/dom';
import { aboutDialog, helpDialog, openGitHub, reportIssueDialog, shortcutsDialog, systemInfoDialog, watchErrors, whatsNewDialog } from './ui/help-dialogs';
import { Home, type Library, type LibraryItem, type ListKind } from './ui/home';
import { MenuBar } from './ui/menu';
import { offerName } from './ui/name-dialog';
import { registerNotebook } from './ui/notebook/commands';
import { NativeMenus, wantsNativeMenus } from './ui/native-menu';
import { mountCaptionButtons } from './ui/caption-buttons';
import { preferencesDialog } from './ui/prefs';
import { loadSettings, saveSettings } from './ui/prefs/store';
import { mountSpectrumPanel } from './ui/spectrum-panel';
import { mountStatus } from './ui/status';
import { insertStoichTable, isStoichOpen, mountStoichPanel, toggleStoich } from './ui/stoich-panel';
import { insertTemplate, templateDialog, type TemplateHooks } from './ui/template-dialog';
import { applyTheme, readDensity, watchSharedTheme } from './ui/themes';
import { fitMenuRow, mountTitleTools } from './ui/titlebar';
import { reopenDrawings } from './app/reopen';
import { registerSystemOpen } from './app/system-open';
import type { DockAppTab } from './dock/adapter';
import { icon } from './ui/icons';
import { mountAndroid, onAndroid, shownPath } from './ui/android';
import { OLLAMA, mountOllama } from './ui/ollama-tab';
import { TERMUX, mountTermux } from './ui/termux';
import { toast } from './ui/toast';
import { checkForUpdates, checkUpdatesAtStart } from './ui/updates';
import { announceEntry } from './ui/desktop-entry';
import { syncScale } from './ui/ui-scale';
import { VERSION } from './version';

export interface ShellHosts {
  app: HTMLElement;
  root: HTMLElement;
  titlebar: HTMLElement;
  brand: HTMLButtonElement;
  menubar: HTMLElement;
  docSlot: HTMLElement;
  docTitle: HTMLInputElement;
  titleTools: HTMLElement;
  workspace: HTMLElement;
  stageCol: HTMLElement;
  stage: HTMLElement;
  panel: HTMLElement;
  status: HTMLElement;
  statusLeft: HTMLElement;
  statusRight: HTMLElement;
  statusHint: HTMLElement;
  homeHost: HTMLElement;
}

const SHELL = `<div class="fc-app">
<header class="fc-titlebar">
<button class="fc-brand" type="button" data-cmd="home" title="Home" aria-label="Home">${brandMark(20)}<span class="fc-brand-name" translate="no">${PRODUCT_NAME}</span></button>
<nav class="fc-menubar" aria-label="Main menu"></nav>
<div class="fc-doc-slot"><input class="fc-doc-title" value="" aria-label="Drawing title" spellcheck="false" placeholder="Untitled drawing" hidden></div>
<div class="fc-title-tools" role="toolbar" aria-label="Window tools"></div>
</header>
<main class="fc-workspace">
<div class="fc-stage-col"><div class="fc-stage" aria-label="Drawing area"></div></div>
<aside class="fc-panel" aria-label="Analysis"></aside>
</main>
<footer class="fc-status" aria-label="Status">
<div class="fc-status-left"><span class="fc-st fc-st-engine"><span class="fc-st-dot"></span><span class="fc-st-text">Connecting to the engine</span></span><span class="fc-st-hint"></span></div>
<div class="fc-status-right"><span class="fc-st fc-st-formula" translate="no" hidden></span><span class="fc-st fc-st-version" translate="no">${PRODUCT_NAME} ${VERSION}</span></div>
</footer>
</div>
<div class="fc-home-host"></div>`;

let hosts: ShellHosts | null = null;

export function shell(): ShellHosts {
  if (!hosts) throw new Error('shell: startApp has not run yet');
  return hosts;
}

const dragsWindow = (): boolean => ['has-overlay-titlebar', 'has-own-titlebar'].some((c) => document.documentElement.classList.contains(c));

function markDragRegions(h: ShellHosts): void {
  for (const n of [h.titlebar, h.menubar, h.docSlot, h.titleTools]) n.setAttribute('data-tauri-drag-region', '');
}

function isTyping(t: EventTarget | null): boolean {
  return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable);
}

const RECENT_IN_MENU = 10;
const ANDROID_AGENTS = /^(new-terminal|claude-code|install-.+)$/;
const ANDROID_AGENTS_WHY = 'Not available on Android: agents run in Termux, from the dock';
const ANDROID_PROGRAMS = /^(xtb-optimise|crest-conformers)$/;
const ANDROID_PROGRAMS_WHY = 'Not available on Android: xtb and CREST run only on a computer';
const ANDROID_PRINT_WHY = 'Not available on Android: export a PDF and print it from another app';
const EXPORT_ITEMS = ['export-png', 'export-svg', 'export-pdf', 'export-eps', '-', 'export-cdxml', 'export-mol', 'export-smiles'];

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));
const tauriCore = (): Promise<typeof import('@tauri-apps/api/core')> => import('@tauri-apps/api/core');
const tauriWindow = (): Promise<typeof import('@tauri-apps/api/window')> => import('@tauri-apps/api/window');

async function openWindow(): Promise<void> {
  const url = new URL(location.pathname, location.origin).toString();
  if (inTauri()) { await (await tauriCore()).invoke('open_window', { url }); return; }
  if (!window.open(url, '_blank')) throw new Error(t('the browser blocked the new window. Allow pop-ups for FormChem and try again.'));
}

async function closeWindow(): Promise<void> {
  if (inTauri()) { await (await tauriWindow()).getCurrentWindow().close(); return; }
  window.close();
}

async function followDeepLinks(): Promise<void> {
  const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
  if (getCurrentWebviewWindow().label !== 'main') return;
  const [{ invoke }, { listen }] = await Promise.all([tauriCore(), import('@tauri-apps/api/event')]);
  const take = (urls: unknown): void => { if (Array.isArray(urls)) for (const u of urls) if (typeof u === 'string') handleDeepLink(u); };
  await listen<string[]>('deep-link://new-url', (e) => take(e.payload));
  take(await invoke<string[] | null>('plugin:deep-link|get_current').catch(() => null));
}

async function nextWindow(): Promise<void> {
  if (!inTauri()) { toast(t('Next Window works in the desktop app. In a browser, switch tabs instead.')); return; }
  const { getAllWebviewWindows, getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
  const here = getCurrentWebviewWindow().label;
  const all = (await getAllWebviewWindows()).filter((w) => w.label !== 'splash');
  if (all.length < 2) return;
  const at = all.findIndex((w) => w.label === here);
  await all[(at + 1) % all.length].setFocus();
}

function syncGrid(stage: HTMLElement): void {
  setClass(stage, 'is-gridless', !gridShown());
}

function recentCommands(lib: Library, open: (item: LibraryItem) => void): { ids: string[]; off: () => void } {
  const items = lib.recent.slice(0, RECENT_IN_MENU);
  const ids = items.map((it) => `recent:${it.id}`);
  const off = commands.register(...items.map((it, i) => ({ id: ids[i], label: it.name, group: 'File', icon: 'history', description: it.path ? shownPath(it.path) : it.name, run: () => open(it) })));
  return { ids, off };
}

let cardOff: (() => void) | null = null;

function cardMenu(kind: ListKind, item: LibraryItem, at: { x: number; y: number }, forget: (ids: string[]) => unknown, openItem: (item: LibraryItem) => unknown): void {
  const open = 'home-card-open', drop = 'home-card-forget';
  cardOff?.();
  const off = commands.register(
    { id: open, label: () => t('Open'), group: 'Home', icon: 'folderOpen', when: 'The file is missing', enabled: () => kind === 'recent' && !!item.path && item.exists !== false, run: () => openItem(item) },
    { id: drop, label: () => t('Remove from Recent'), group: 'Home', icon: 'delete', run: () => forget([item.id]) },
  );
  const done = (): void => { if (cardOff === done) cardOff = null; off(); };
  cardOff = done;
  const items = kind === 'recent' ? [open, '-', drop] : [open];
  if (!openContextMenu(at.x, at.y, items, { onClose: () => window.setTimeout(() => { if (cardOff === done) done(); }, 0) })) done();
}

export function startApp(): ShellHosts {
  if (hosts) return hosts;
  watchErrors();
  mountAndroid();
  applyTheme();
  const density = readDensity();
  setClass(document.documentElement, 'fc-density-compact', density === 'compact');
  setClass(document.documentElement, 'fc-density-comfortable', density === 'comfortable');
  watchSharedTheme();
  document.title = PRODUCT_NAME;
  const app = document.getElementById('app') as HTMLElement;
  mountOnce(app, SHELL);
  const root = q(app, '.fc-app');
  const status = q(root, '.fc-status');
  hosts = {
    app,
    root,
    titlebar: q(root, '.fc-titlebar'),
    brand: q<HTMLButtonElement>(root, '.fc-brand'),
    menubar: q(root, '.fc-menubar'),
    docSlot: q(root, '.fc-doc-slot'),
    docTitle: q<HTMLInputElement>(root, '.fc-doc-title'),
    titleTools: q(root, '.fc-title-tools'),
    workspace: q(root, '.fc-workspace'),
    stageCol: q(root, '.fc-stage-col'),
    stage: q(root, '.fc-stage'),
    panel: q(root, '.fc-panel'),
    status,
    statusLeft: q(status, '.fc-status-left'),
    statusRight: q(status, '.fc-status-right'),
    statusHint: q(status, '.fc-st-hint'),
    homeHost: q(app, '.fc-home-host'),
  };
  const h = hosts;
  if (dragsWindow()) markDragRegions(h);
  mountCaptionButtons(h.titlebar);

  app.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-cmd]') : null;
    if (!target || !app.contains(target)) return;
    const id = target.dataset.cmd ?? '';
    if (id && commands.has(id)) { e.preventDefault(); commands.run(id); }
  });

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (isTyping(e.target)) {
      if (!(isMac ? e.metaKey : e.ctrlKey)) return;
      const cmd = commands.forEvent(e);
      if (cmd && FIELD_NATIVE.has(cmd.id)) return;
    }
    commands.dispatch(e);
  });

  syncGrid(h.stage);
  onGridChange(() => syncGrid(h.stage));
  let home: Home | null = null;
  const dbws = mountDatabaseWorkspace(h.homeHost);
  prepareA11y();
  const canvas = mountCanvas(h, () => !!home?.isOpen());
  commands.register(...mountA11y(canvas.view, { display: canvasDisplay, homeOpen: () => !!home?.isOpen() || dbws.visible() }).commands);
  const tplHooks: TemplateHooks = {
    placement: (c) => canvas.placement(c),
    inserted: (c, frags) => canvas.inserted(c, frags),
    createOptions: () => { const preset = canvas.preset(); return { ...(preset ? { preset } : {}), style: canvas.style() }; },
  };
  const clip = mountClipboard({ view: canvas.view, homeOpen: () => !!home?.isOpen(), createOptions: () => tplHooks.createOptions?.() ?? {}, pasteName: (text) => offerName(text, tplHooks) });
  const imports = mountImport({ clip, reveal: (c, box) => { if (canvas.view.client === c) canvas.view.reveal(box); }, leaveHome: () => leaveHome() });
  registerSpectrumCommands({ view: canvas.view, homeOpen: () => !!home?.isOpen(), clip, reveal: (c, box) => { if (canvas.view.client === c) canvas.view.reveal(box); }, leaveHome: () => leaveHome() });
  registerNmrCommands({ view: canvas.view, homeOpen: () => !!home?.isOpen() });
  mountSpectrumLinks(canvas.view);
  let native: NativeMenus | null = null;
  let recentIds: string[] = [];
  let recentOff: () => void = () => undefined;
  let exportClosedAt = 0;
  const rebuildNative = (): void => { if (native) void native.build().catch(() => undefined); };
  const leaveHome = (): void => { if (home?.isOpen()) home.close(); };
  registerNameCommands({ host: canvas.view, hooks: tplHooks, homeOpen: () => !!home?.isOpen(), leaveHome: () => leaveHome() });
  registerHelmCommands({ host: canvas.view, hooks: tplHooks, homeOpen: () => !!home?.isOpen(), leaveHome: () => leaveHome() });
  registerGlasswareCommands({ hooks: tplHooks, homeOpen: () => !!home?.isOpen(), leaveHome: () => leaveHome() });
  const liveDeps: LiveDeps = { view: canvas.view, clip, homeOpen: () => !!home?.isOpen(), display: canvasDisplay, docSlot: h.docSlot, leaveHome: () => leaveHome() };
  mountLiveStructures(liveDeps);
  registerStructureLibrary({ clip, leaveHome: () => leaveHome() });
  mountFileChangedBar(h.stage);

  reserveDock();
  const androidTabs: DockAppTab[] = onAndroid()
    ? [{ id: TERMUX.id, label: TERMUX.label, icon: icon('terminal', 16), mount: mountTermux }, { id: OLLAMA.id, label: OLLAMA.label, icon: icon('agent', 16), mount: (node: HTMLElement) => mountOllama(node, () => void dock.show('chat')) }]
    : [];
  let tourSeen: boolean | null = null;
  void loadSettings().then((s) => { tourSeen ??= s.agentTourSeen === true; });
  const keepTour = (on: boolean): void => {
    tourSeen = on;
    setDockTourSeen(on);
    void saveSettings({ agentTourSeen: on }).catch(() => undefined);
  };
  const dock: Dock<OwnKind> = new Dock(formchemDock({
    context: () => (session.active ? `FormChem window: drawing "${session.active.title}" open (document id ${session.active.id})` : 'FormChem window: no drawing open'),
    openSettings: () => commands.run('agents'),
    layerOpen: () => anyDialogOpen() || paletteOpen() || !!home?.isOpen(),
    firstRun: () => {
      if (onAndroid() || tourSeen !== false || anyDialogOpen() || paletteOpen() || !!home?.isOpen()) return false;
      keepTour(true);
      return true;
    },
    ownTabs: () => androidTabs,
  }, () => dock));
  if (onAndroid()) commands.blocked = (cmd) => (ANDROID_AGENTS.test(cmd.id) ? ANDROID_AGENTS_WHY : ANDROID_PROGRAMS.test(cmd.id) ? ANDROID_PROGRAMS_WHY : cmd.id === 'print' ? ANDROID_PRINT_WHY : '');
  dock.onChange = () => commandStateChanged();
  dock.onTab = () => commandStateChanged();
  dock.mount(h.root, h.status);
  commands.register({
    id: 'agent-tour-again', label: () => t('Show agent dock tour again'), group: 'View', run: () => {
      const now = dock.isOpen() && !home?.isOpen();
      keepTour(now);
      if (now) requestAnimationFrame(() => void dock.guide());
      else toast(t('The tour starts the next time you open the agent dock.'));
    },
  });

  const ext = mountExtensions({ host: h.workspace, commands, changed: rebuildNative, document: () => session.active });
  commands.register(...ext.baseCommands());

  const failed = (what: string) => (e: unknown): void => { toast(`${what}: ${errText(e)}`, 'error'); };
  const docs = new DocumentActions({
    showHome: () => home?.open('start'),
    hideHome: leaveHome,
    titleInput: h.docTitle,
    changed: (c, kind) => ext.emit(kind === 'opened' ? 'document.opened' : 'document.changed', { id: c.id, title: c.title, rev: c.rev, dirty: c.dirty }),
    placement: (c) => canvas.placement(c),
    inserted: (c, frags) => canvas.inserted(c, frags),
    preset: () => canvas.preset(),
    style: () => canvas.style(),
    openDatabase: (target) => openDatabase(target),
    save: () => (liveActive() ? saveLive(liveDeps) : null),
  });
  mountCloseGuard((closing, front) => docs.settleAll(closing, front));
  const openItem = (item: LibraryItem): void => {
    if (item.path) void docs.openPath(item.path);
    else toast(t('This drawing has no file to open.'), 'error');
  };
  const showDatabase = (opened: Promise<Info>, name: string): void => {
    void opened.then((info) => { leaveHome(); dbws.open(info); }).catch((e) => toast(t(`Could not open ${name}: ${errText(e)}`), 'error'));
  };
  const openDatabase = (target: string | File): void => {
    if (typeof target === 'string') showDatabase(databaseApi.open(target), target.split(/[\\/]/).pop() ?? target);
    else showDatabase(databaseApi.openUpload(target), target.name);
  };

  registerShellCommands({
    home: () => home?.open('start'),
    newDocument: () => void docs.newDocument(),
    openFile: (path?: string) => void (path ? docs.openPath(path) : docs.choose()),
    saveDocument: () => void (liveActive() ? saveLive(liveDeps) : docs.save()),
    saveAs: () => void (liveActive() ? docs.saveCopy() : docs.saveAs()),
    saveCopy: () => void docs.saveCopy(),
    closeDocument: () => void docs.close(),
    insertSmiles: (smiles?: string) => docs.insertSmiles(smiles),
    importFiles: (path?: string) => imports.run(path),
    hasDocument: () => docs.hasDocument(),
    canUndo: () => docs.canUndo(),
    canRedo: () => docs.canRedo(),
    preferences: () => preferencesDialog(),
    palette: openPalette,
    toggleAnalysis,
    analysisOpen: isAnalysisOpen,
    insertTemplate: (id?: string) => (id ? insertTemplate(id, tplHooks, true) : templateDialog(tplHooks)),
    toggleStoich,
    stoichOpen: isStoichOpen,
    insertStoichTable: () => insertStoichTable(),
    terminal: () => { leaveHome(); dock.toggle(); },
    terminalOpen: () => dock.isOpen(),
    newTerminal: () => { leaveHome(); void dock.newTerminal(); },
    claudeCode: () => { leaveHome(); void dock.show('claude'); },
    installAgent: (kind: string) => { leaveHome(); void dock.install(kind); },
    chat: () => { leaveHome(); void dock.show('chat'); },
    agents: agentsDialog,
    about: aboutDialog,
    help: helpDialog,
    demos: () => home?.showDemos(),
    shortcuts: shortcutsDialog,
    whatsNew: whatsNewDialog,
    systemInfo: systemInfoDialog,
    reportIssue: reportIssueDialog,
    checkUpdates: () => void checkForUpdates(),
    nextWindow: () => void nextWindow().catch(failed(t('Could not switch windows'))),
    newWindow: () => void openWindow().catch(failed(t('Could not open a new window'))),
    closeWindow: () => void closeWindow().catch(failed(t('Could not close the window'))),
    exportMenu: () => {
      if (performance.now() - exportClosedAt < 250) return;
      const r = tools.exportAnchor().getBoundingClientRect();
      const opened = openContextMenu(r.left, r.bottom + 6, EXPORT_ITEMS, { onClose: () => { exportClosedAt = performance.now(); tools.setExportMenuOpen(false); } });
      tools.setExportMenuOpen(opened);
    },
    undo: () => docs.undo(),
    redo: () => docs.redo(),
    cut: () => clip.cut(),
    copy: () => clip.copy(),
    paste: () => clip.paste(),
    canCopy: () => clip.canCopy(),
    canCut: () => clip.canCut(),
    canPaste: () => clip.canPaste(),
    selectAll: () => { if (canvas.view.client && !home?.isOpen()) canvas.view.selectAll(); },
    showGrid: (on?: boolean) => ({ on: setGridShown(on ?? !gridShown()) }),
    gridOn: gridShown,
    helpGithub: openGitHub,
  });

  const tools = mountTitleTools(h.titleTools, commands);
  mountAnalysisPanel(h.panel);
  mountStoichPanel(h.workspace);
  mountSpectrumPanel(h.workspace, canvas.view);
  mountStatus(h, live);
  mountPalette();

  const menus = buildMenus(() => ext.menuItems(), () => recentIds);
  const menuRow = new MenuBar(h.menubar, commands, menus);
  if (!onAndroid()) fitMenuRow(h.titlebar, menuRow);
  if (wantsNativeMenus()) {
    native = new NativeMenus(commands, () => menus);
    rebuildNative();
  }

  registerDatabaseCommands({ workspace: dbws, view: canvas.view, homeOpen: () => !!home?.isOpen(), leaveHome });
  registerPageCommands({ view: canvas.view, stage: h.stage, homeOpen: () => !!home?.isOpen() });
  registerAnnotationCommands({ view: canvas.view, homeOpen: () => !!home?.isOpen() });
  registerStyleCommands({ view: canvas.view });
  setFindDrawing(canvas.view);
  registerDatabaseFind(dbws);
  registerNotebook(dbws);

  home = new Home(h.homeHost, {
    newDocument: () => commands.run('new-document'),
    openFile: () => commands.run('open'),
    openFiles: (files) => void docs.openFiles(files),
    openRecent: (id) => {
      const item = home?.library().recent.find((it) => it.id === id);
      if (item) openItem(item);
    },
    preferences: () => commands.run('preferences'),
    agents: () => commands.run('agents'),
    runCommand: (id) => commands.run(id),
    openTemplate: (id) => { if (session.active) leaveHome(); void insertTemplate(id, tplHooks); },
    moreMenu: (kind, item, at) => cardMenu(kind, item, at, (ids) => home?.forget(ids), openItem),
    openItem: (kind, item) => {
      if (kind !== 'databases') return;
      if (item.path && item.exists !== false) openDatabase(item.path);
      else toast(t(`${item.name} is not where it was. Use Open Database to find it.`), 'error', { label: t('Open Database...'), run: () => commands.run('open-database') });
    },
    onVisible: (open) => { if (open) dbws.hide(); },
    onLibrary: (lib) => {
      recentOff();
      const next = recentCommands(lib, openItem);
      recentIds = next.ids;
      recentOff = next.off;
      rebuildNative();
    },
  });
  home.setPasteEnabled(true);
  reopenDrawings(() => { if (!session.active) home?.open('start'); });

  answerWindowTools(commands, live);
  registerAgentWindow({ view: canvas.view, display: canvasDisplay, hideHome: leaveHome });
  mirrorCatalogue(commands, live, () => menus);
  showHandoffs(live);
  mountAgentActivity({ stage: h.stage, docSlot: h.docSlot, view: canvas.view });
  live.onStatus((s) => { if (s === 'open' && home?.isOpen()) void home.refresh(); });
  session.onRecent(() => { void home?.refresh(); });
  live.connect();
  if (inTauri()) void followDeepLinks().catch(() => undefined);
  registerSystemOpen((path) => docs.openPath(path), () => dbws.hide());
  revealApp();
  window.setTimeout(() => { void checkUpdatesAtStart(); }, 0);
  announceEntry();
  if (inTauri()) void syncScale();
  return h;
}
