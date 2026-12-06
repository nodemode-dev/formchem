import { setDarkPage } from '../../frontend/src/canvas/dark-page';
import { t } from '../../frontend/src/i18n';
import { brandMark, PRODUCT_NAME } from '../../frontend/src/ui/brand';
import { escapeHtml, mountOnce, q, revealApp, setAttr, setClass, setHtml, setTitle } from '../../frontend/src/ui/dom';
import { icon } from '../../frontend/src/ui/icons';
import { applyTheme, isLightTheme, readChoice, setTheme, SETTINGS_EVENT } from '../../frontend/src/ui/themes';
import { VERSION } from '../../frontend/src/version';

export const DOWNLOADS = 'https://formai.tools/download/?utm_source=github';
const DARK = 'studio';
const LIGHT = 'light';

export interface ChromeTool { id: string; icon: string; label: string; run: () => void; text?: string }

export interface DemoChrome {
  root: HTMLElement;
  workspace: HTMLElement;
  tools: HTMLElement;
  hint: HTMLElement;
  setHint(text: string): void;
  button(id: string): HTMLButtonElement;
  reveal(): void;
}

function toolHtml(tool: ChromeTool): string {
  const label = escapeHtml(tool.label);
  if (tool.text) return `<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-demo="${tool.id}" title="${label}">${icon(tool.icon, 14)}<span>${escapeHtml(tool.text)}</span></button>`;
  return `<button class="fc-tt-btn fc-tt-bare" type="button" data-demo="${tool.id}" title="${label}" aria-label="${label}">${icon(tool.icon, 16)}</button>`;
}

function syncThemeButton(btn: HTMLButtonElement): void {
  const light = isLightTheme();
  setHtml(btn, icon(light ? 'moon' : 'sun', 16), light ? 'moon' : 'sun');
  const label = light ? t('Switch to the dark theme') : t('Switch to the light theme');
  setTitle(btn, label);
  setAttr(btn, 'aria-label', label);
}

export function mountDemoChrome(opts: { title: string; tools: ChromeTool[]; workspace: string }): DemoChrome {
  applyTheme();
  const app = document.getElementById('app') as HTMLElement;
  mountOnce(app, `<div class="fc-app fc-demo">
<header class="fc-titlebar">
<span class="fc-brand fc-demo-brand">${brandMark(20)}<span class="fc-brand-name" translate="no">${PRODUCT_NAME}</span></span>
<span class="fc-demo-title">${escapeHtml(opts.title)}</span>
<span class="fc-demo-gap"></span>
<div class="fc-title-tools" role="toolbar" aria-label="${escapeHtml(t('Demo tools'))}">${opts.tools.map(toolHtml).join('')}<span class="fc-sep"></span><button class="fc-tt-btn fc-tt-bare" type="button" data-demo="theme"></button></div>
</header>
<main class="fc-workspace fc-demo-workspace">${opts.workspace}</main>
<footer class="fc-status" aria-label="${escapeHtml(t('Status'))}">
<div class="fc-status-left"><span class="fc-st-hint"></span></div>
<div class="fc-status-right"><span class="fc-st fc-demo-note">${escapeHtml(t('Demo: no engine, no saving'))}</span><a class="fc-st fc-demo-link" href="${DOWNLOADS}" target="_blank" rel="noopener">${escapeHtml(t('Download FormChem'))}</a><span class="fc-st fc-st-version" translate="no">${PRODUCT_NAME} ${VERSION}</span></div>
</footer>
</div>`);
  const root = q(app, '.fc-app');
  const tools = q(root, '.fc-title-tools');
  const hint = q(root, '.fc-st-hint');
  const theme = q<HTMLButtonElement>(tools, '[data-demo="theme"]');
  syncThemeButton(theme);
  const byId = new Map(opts.tools.map((tool) => [tool.id, tool]));
  tools.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest<HTMLButtonElement>('[data-demo]') : null;
    if (!btn || btn.disabled) return;
    const id = btn.dataset.demo ?? '';
    if (id === 'theme') { setTheme(isLightTheme() ? DARK : LIGHT); return; }
    byId.get(id)?.run();
  });
  const syncPage = (): void => {
    const light = isLightTheme(readChoice().theme);
    setClass(document.documentElement, 'fc-demo-light', light);
    setDarkPage(!light);
  };
  document.addEventListener(SETTINGS_EVENT, () => {
    syncThemeButton(theme);
    syncPage();
  });
  syncPage();
  window.setTimeout(revealApp, 1500);
  return {
    reveal: () => requestAnimationFrame(() => revealApp()),
    root,
    workspace: q(root, '.fc-workspace'),
    tools,
    hint,
    setHint(text: string) { if (hint.textContent !== text) hint.textContent = text; },
    button(id: string) { return q<HTMLButtonElement>(tools, `[data-demo="${id}"]`); },
  };
}
