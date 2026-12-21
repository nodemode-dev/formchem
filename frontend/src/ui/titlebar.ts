import { COMMAND_STATE_EVENT } from '../app/commands-shell';
import type { CommandRegistry } from '../commands/registry';
import { t } from '../i18n';
import { PRODUCT_NAME } from './brand';
import { inTauri, mountOnce, q, qa, setAttr, setClass, setDisabled, setHidden, setTitle, setValue } from './dom';
import { icon } from './icons';

interface ToolSpec { id: string; icon: string; title: string; cls?: string }

const ICON_TOOLS: ToolSpec[] = [
  { id: 'undo', icon: 'undo', title: 'Undo', cls: 'fc-icon-btn' },
  { id: 'redo', icon: 'redo', title: 'Redo', cls: 'fc-icon-btn' },
  { id: 'preferences', icon: 'settings', title: 'Settings' },
];

const AGENT_TOOLS: ToolSpec[] = [
  { id: 'command-palette', icon: 'commandPalette', title: 'Find a Command' },
  { id: 'agent-chat', icon: 'agentChat', title: 'Chat with Claude' },
  { id: 'view-terminal', icon: 'terminal', title: 'Terminal and Claude Code' },
  { id: 'agents', icon: 'agent', title: 'Agents', cls: 'fc-tt-btn fc-agent-btn' },
];

const TITLES: Record<string, string> = Object.fromEntries([...ICON_TOOLS, ...AGENT_TOOLS].map((s) => [s.id, s.title]));
TITLES['toggle-analysis'] = 'Analysis';
TITLES['export-png'] = 'Export as PNG';
TITLES['export-menu'] = 'Export options';

function toolHtml(s: ToolSpec): string {
  const title = t(s.title);
  const opens = s.id === 'preferences' ? ' data-prefs-open aria-haspopup="dialog" aria-expanded="false"' : '';
  return `<button class="${s.cls ?? 'fc-tt-btn'}" type="button" data-cmd="${s.id}"${opens} title="${title}" aria-label="${title}">${icon(s.icon, 16)}</button>`;
}

function markup(): string {
  return ICON_TOOLS.map(toolHtml).join('')
    + '<span class="fc-sep" aria-hidden="true"></span>'
    + AGENT_TOOLS.map(toolHtml).join('')
    + `<button class="fc-tt-label fc-analysis-btn" type="button" data-cmd="toggle-analysis" aria-pressed="false" title="${t('Analysis')}">${icon('panelProps', 14)}<span>${t('Analysis')}</span></button>`
    + `<div class="fc-export-btn" role="group" aria-label="${t('Export')}"><button class="fc-export-main" type="button" data-cmd="export-png" title="${t('Export as PNG')}">${icon('download', 14)}<span>${t('Export')}</span></button><button class="fc-export-more" type="button" data-cmd="export-menu" aria-haspopup="menu" aria-expanded="false" aria-label="${t('Export options')}" title="${t('Export options')}">${icon('chevronDown', 14)}</button></div>`;
}

export interface TitleTools {
  refresh(): void;
  exportAnchor(): HTMLElement;
  setExportMenuOpen(open: boolean): void;
  dispose(): void;
}

let docTitleHost: HTMLElement | null = null;

export function mountTitleTools(host: HTMLElement, registry: CommandRegistry): TitleTools {
  mountOnce(host, markup());
  docTitleHost = host.closest('.fc-titlebar');
  if (['has-overlay-titlebar', 'has-own-titlebar'].some((c) => document.documentElement.classList.contains(c))) {
    for (const n of qa(host, '.fc-sep')) n.setAttribute('data-tauri-drag-region', '');
  }
  const buttons = qa<HTMLButtonElement>(host, 'button[data-cmd]');
  const analysis = q<HTMLButtonElement>(host, '.fc-analysis-btn');
  const more = q<HTMLButtonElement>(host, '.fc-export-more');
  const split = q(host, '.fc-export-btn');

  const sync = (): void => {
    for (const b of buttons) {
      const id = b.dataset.cmd ?? '';
      const known = registry.has(id);
      const def = registry.get(id);
      setDisabled(b, !known || !registry.enabled(id));
      const base = t(TITLES[id] ?? registry.label(id));
      const keys = known ? registry.keyLabel(id) : '';
      const why = def && !registry.enabled(def) ? registry.why(def) || def.when || '' : '';
      setTitle(b, [keys ? `${base} (${keys})` : base, why ? t(why) : ''].filter(Boolean).join('\n'));
      const on = known ? registry.checked(id) : undefined;
      if (on !== undefined) setClass(b, 'is-on', on);
    }
    const open = registry.has('toggle-analysis') && registry.checked('toggle-analysis') === true;
    setAttr(analysis, 'aria-pressed', open ? 'true' : 'false');
    setClass(split, 'is-half-off', !registry.enabled('export-png') && registry.enabled('export-menu'));
  };

  let queued = false;
  const later = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; sync(); });
  };

  const offChange = registry.onChange(later);
  const offRun = registry.onRun(later);
  document.addEventListener(COMMAND_STATE_EVENT, later);
  window.addEventListener('focus', later);
  sync();

  return {
    refresh: sync,
    exportAnchor: () => split,
    setExportMenuOpen: (open: boolean) => { setAttr(more, 'aria-expanded', open ? 'true' : 'false'); setClass(split, 'is-open', open); },
    dispose: () => {
      offChange();
      offRun();
      document.removeEventListener(COMMAND_STATE_EVENT, later);
      window.removeEventListener('focus', later);
    },
  };
}

export interface FoldingRow { need(): number; fold(room: number): void }

export function fitMenuRow(bar: HTMLElement, menus: FoldingRow): () => void {
  const row = q(bar, '.fc-menubar'), brand = q(bar, '.fc-brand'), tools = q(bar, '.fc-title-tools');
  const px = (v: string): number => Number.parseFloat(v) || 0;
  const room = (): number => {
    const cs = getComputedStyle(bar);
    return bar.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.columnGap) * 3 - px(cs.getPropertyValue('--fc-title-min'))
      - brand.getBoundingClientRect().width - tools.getBoundingClientRect().width;
  };
  const fit = (): void => {
    setClass(bar, 'is-tight', false);
    if (!row.getClientRects().length) return;
    if (menus.need() <= room()) { menus.fold(Infinity); return; }
    setClass(bar, 'is-tight', true);
    menus.fold(room());
  };
  const watch = new ResizeObserver(fit);
  watch.observe(bar);
  document.fonts?.addEventListener('loadingdone', fit);
  return () => { watch.disconnect(); document.fonts?.removeEventListener('loadingdone', fit); };
}

export function setDocTitle(text: string, dirty = false): void {
  const root = docTitleHost ?? document.querySelector<HTMLElement>('.fc-titlebar');
  const input = root?.querySelector<HTMLInputElement>('.fc-doc-title');
  const name = text.trim();
  if (input) {
    if (document.activeElement !== input) setValue(input, name);
    setHidden(input, !name);
    const slot = input.parentElement;
    if (slot) {
      setClass(slot, 'is-dirty', !!name && dirty);
      setAttr(slot, 'title', name && dirty ? t('Edited since the last save') : null);
    }
  }
  const full = name ? `${dirty ? '* ' : ''}${name} - ${PRODUCT_NAME}` : PRODUCT_NAME;
  if (document.title !== full) document.title = full;
  if (inTauri()) {
    void import('@tauri-apps/api/core').then((m) => m.invoke('set_window_title', { title: full })).catch(() => undefined);
  }
}
