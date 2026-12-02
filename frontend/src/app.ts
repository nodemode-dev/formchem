import { commands } from './commands/registry';
import { live, type LiveStatus } from './io/live';
import { brandMark, PRODUCT_NAME } from './ui/brand';
import { inTauri, isMac, mountOnce, q, revealApp, setClass, setText } from './ui/dom';
import { applyTheme, readDensity, watchSharedTheme } from './ui/themes';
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
<div class="fc-status-right"><span class="fc-st fc-st-version" translate="no">${PRODUCT_NAME} ${VERSION}</span></div>
</footer>
</div>
<div class="fc-home-host"></div>`;

let hosts: ShellHosts | null = null;

export function shell(): ShellHosts {
  if (!hosts) throw new Error('shell: startApp has not run yet');
  return hosts;
}

export const wantsOverlayTitleBar = (): boolean => inTauri() && isMac;

function markDragRegions(h: ShellHosts): void {
  document.documentElement.classList.add('has-overlay-titlebar');
  for (const n of [h.titlebar, h.menubar, h.docSlot, h.titleTools]) n.setAttribute('data-tauri-drag-region', '');
}

function isTyping(t: EventTarget | null): boolean {
  return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable);
}

function watchEngine(h: ShellHosts): void {
  const dot = q(h.status, '.fc-st-engine .fc-st-dot');
  const text = q(h.status, '.fc-st-engine .fc-st-text');
  let seen = false;
  live.onStatus((s: LiveStatus) => {
    if (s === 'open') seen = true;
    setClass(dot, 'is-ok', s === 'open');
    setClass(dot, 'is-warn', s !== 'open' && seen);
    setText(text, s === 'open' ? 'Engine ready' : seen ? 'Offline, reconnecting' : 'Connecting to the engine');
  });
  live.connect();
}

export function startApp(): ShellHosts {
  if (hosts) return hosts;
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
  if (wantsOverlayTitleBar()) markDragRegions(h);

  app.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-cmd]') : null;
    if (!target || !app.contains(target)) return;
    const id = target.dataset.cmd ?? '';
    if (id && commands.has(id)) { e.preventDefault(); commands.run(id); }
  });

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (isTyping(e.target) && !(isMac ? e.metaKey : e.ctrlKey)) return;
    commands.dispatch(e);
  });

  watchEngine(h);
  revealApp();
  return h;
}
