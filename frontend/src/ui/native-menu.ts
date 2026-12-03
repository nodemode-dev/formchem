import type { CommandRegistry } from '../commands/registry';
import { modalOpen, type MenuDef, type MenuItem as MenuSpec } from './menu';
import { t } from '../i18n';

export const MENUS_IN_WINDOW_KEY = 'formchem.menusInWindow';
export function menusInWindow(): boolean {
  try { return localStorage.getItem(MENUS_IN_WINDOW_KEY) === '1'; } catch { return false; }
}
export function setMenusInWindow(on: boolean): boolean {
  try { localStorage.setItem(MENUS_IN_WINDOW_KEY, on ? '1' : '0'); return true; } catch { return false; }
}
export const isMacDesktop = (): boolean => '__TAURI_INTERNALS__' in window && /Mac/.test(navigator.platform);
export const wantsNativeMenus = (): boolean => isMacDesktop() && !menusInWindow();

const APP_NAME = 'FormChem';
const APP_ONLY = new Set(['preferences']);

const NAMES: Record<string, string> = { Mod: 'CmdOrCtrl', Alt: 'Alt', Shift: 'Shift', Ctrl: 'Ctrl', Plus: 'Plus', '=': '=', '-': '-', '[': '[', ']': ']', ',': ',', '.': '.', '/': '/', ';': ';', "'": "'", '\\': '\\', '`': '`', Delete: 'Delete', Backspace: 'Backspace', Escape: 'Escape', Enter: 'Enter', Tab: 'Tab', Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Up: 'Up', Down: 'Down', Left: 'Left', Right: 'Right', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' };

export function accelerator(combo: string | undefined): string | null {
  if (!combo) return null;
  const parts = combo.endsWith('++') ? [...combo.slice(0, -2).split('+'), 'Plus'] : combo.split('+');
  const key = parts[parts.length - 1];
  const fkey = /^F([1-9]|1[0-2])$/.test(key);
  if (!fkey && !parts.some((p) => p === 'Mod' || p === 'Ctrl' || p === 'Alt')) return null;
  const out: string[] = [];
  for (const p of parts) {
    if (NAMES[p]) out.push(NAMES[p]);
    else if (/^[A-Za-z0-9]$/.test(p)) out.push(p.toUpperCase());
    else if (/^F([1-9]|1[0-2])$/.test(p)) out.push(p);
    else return null;
  }
  return out.join('+');
}

const TEXT_EDIT: Record<string, 'Undo' | 'Redo' | 'Cut' | 'Copy' | 'Paste' | 'SelectAll'> = { undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste', 'select-all': 'SelectAll' };
const ALWAYS_NATIVE = new Set(['cut', 'copy', 'paste', 'select-all']);
const NOT_TEXT = new Set(['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image']);

function typing(): boolean {
  const a = document.activeElement;
  if (a instanceof HTMLTextAreaElement) return !a.readOnly && !a.disabled;
  if (a instanceof HTMLInputElement) return !NOT_TEXT.has(a.type) && !a.readOnly && !a.disabled;
  return a instanceof HTMLElement && a.isContentEditable;
}

function tidy(items: MenuSpec[]): MenuSpec[] {
  const out: MenuSpec[] = [];
  for (const i of items) {
    if (typeof i === 'string' && APP_ONLY.has(i)) continue;
    if (i === '-') { if (out.length && out[out.length - 1] !== '-') out.push(i); continue; }
    out.push(i);
  }
  while (out.length && out[out.length - 1] === '-') out.pop();
  return out;
}

const listOf = (def: MenuDef): MenuSpec[] => tidy(typeof def.items === 'function' ? def.items() : def.items);

type Api = typeof import('@tauri-apps/api/menu');
type Live = { setEnabled(on: boolean): Promise<void>; setChecked?(on: boolean): Promise<void> };

export class NativeMenus {
  private items: Array<{ id: string; item: Live }> = [];
  private building = false;
  private again = false;
  private stateTimer = 0;
  private textMode = false;
  private shape = '';
  private builtAt = 0;
  private inflight = '';
  private inflightText = false;

  constructor(private readonly commands: CommandRegistry, private readonly menus: () => MenuDef[]) {
    for (const ev of ['pointerup', 'keyup'] as const) window.addEventListener(ev, () => { if (this.items.length) this.refresh(); }, { passive: true });
    const focus = (): void => { window.setTimeout(() => { if (this.items.length && typing() !== this.textMode) void this.build().catch(() => undefined); }, 0); };
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', focus);
    window.addEventListener('focus', () => { if (this.items.length) void this.build().catch(() => undefined); });
    commands.onChange(() => { if (this.items.length) this.refresh(); });
    let pressed = false;
    window.addEventListener('pointerdown', () => { pressed = true; }, { capture: true, passive: true });
    for (const ev of ['pointerup', 'pointercancel'] as const) window.addEventListener(ev, () => { pressed = false; }, { capture: true, passive: true });
    document.addEventListener('selectstart', (e) => {
      if (pressed || e.target !== document.body || typing() || !this.items.length) return;
      e.preventDefault();
      if (!modalOpen()) this.commands.run('select-all');
    });
    void this.watchNative();
  }

  private async watchNative(): Promise<void> {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const { listen } = await import('@tauri-apps/api/event');
      const win = getCurrentWindow();
      let reclaimed = false;
      const reclaim = (): void => {
        if (reclaimed) return;
        void win.isFocused().then((on) => { if (on) return this.build(true).then(() => { reclaimed = true; }); }).catch(() => undefined);
      };
      await win.onFocusChanged(({ payload: focused }) => { if (focused && this.items.length) void this.build().catch(() => undefined); });
      await listen('formchem://window-closed', () => {
        reclaimed = false;
        reclaim();
        window.setTimeout(reclaim, 150);
        window.setTimeout(reclaim, 600);
      });
    } catch { return; }
  }

  private signature(): string {
    const has = (_k: string, v: unknown): unknown => (typeof v === 'string' && v !== '-' && !this.commands.has(v) ? `!${v}` : v);
    return JSON.stringify(this.menus().map((d) => [d.label, listOf(d)]), has);
  }

  async build(force = false): Promise<void> {
    const textNow = typing();
    const sigNow = this.signature();
    if (this.building) {
      if (!force && sigNow === this.inflight && textNow === this.inflightText) return;
      this.again = true;
      return;
    }
    if (!force && this.items.length && performance.now() - this.builtAt < 300 && sigNow === this.shape && textNow === this.textMode) return;
    this.building = true;
    this.inflight = sigNow;
    this.inflightText = textNow;
    try {
      const api: Api = await import('@tauri-apps/api/menu');
      const textMode = textNow;
      const items: typeof this.items = [];
      const sep = (): Promise<unknown> => api.PredefinedMenuItem.new({ item: 'Separator' });
      const make = async (spec: MenuSpec): Promise<unknown> => {
        if (spec === '-') return sep();
        if (typeof spec === 'object') {
          const inner = (await Promise.all(tidy(spec.items).map(make))).filter(Boolean);
          return inner.length ? api.Submenu.new({ text: t(spec.label), items: inner as never[] }) : null;
        }
        const cmd = this.commands.get(spec);
        if (!cmd) return null;
        const text = t(this.commands.label(cmd));
        if (TEXT_EDIT[spec] && (textMode || ALWAYS_NATIVE.has(spec))) return api.PredefinedMenuItem.new({ item: TEXT_EDIT[spec], text });
        const acc = accelerator(cmd.keys?.[0]);
        const opts = { text, enabled: !modalOpen() && this.commands.enabled(cmd), action: () => { if (modalOpen()) return; this.commands.run(spec); this.refresh(); } };
        let item: Live;
        if (cmd.checked) {
          const copts = { ...opts, checked: !!cmd.checked() };
          try { item = await api.CheckMenuItem.new(acc ? { ...copts, accelerator: acc } : copts); } catch { item = await api.CheckMenuItem.new(copts); }
        } else {
          try { item = await api.MenuItem.new(acc ? { ...opts, accelerator: acc } : opts); } catch { item = await api.MenuItem.new(opts); }
        }
        items.push({ id: spec, item });
        return item;
      };
      const fill = async (list: MenuSpec[]): Promise<never[]> => (await Promise.all(list.map(make))).filter(Boolean) as never[];
      const top: unknown[] = [];
      top.push(await api.Submenu.new({ text: APP_NAME, items: [
        await api.PredefinedMenuItem.new({ item: { About: { name: APP_NAME, copyright: 'Copyright 2026 NodeAgentc, Inc. Apache-2.0', license: 'Apache-2.0' } }, text: t('About FormChem') }),
        await sep(),
        ...(this.commands.get('preferences') ? [await make('preferences')] : []),
        await sep(),
        await api.PredefinedMenuItem.new({ item: 'Services' }),
        await sep(),
        await api.PredefinedMenuItem.new({ item: 'Hide' }),
        await api.PredefinedMenuItem.new({ item: 'HideOthers' }),
        await api.PredefinedMenuItem.new({ item: 'ShowAll' }),
        await sep(),
        await api.PredefinedMenuItem.new({ item: 'Quit' }),
      ] as never[] }));
      const windowMenu = async (own: MenuSpec[]): Promise<unknown> => {
        const mine = await fill(own);
        const win = await api.Submenu.new({ text: t('Window'), items: [
          await api.PredefinedMenuItem.new({ item: 'Minimize' }),
          await api.PredefinedMenuItem.new({ item: 'Maximize' }),
          await api.PredefinedMenuItem.new({ item: 'Fullscreen' }),
          ...(mine.length ? [await sep() as never, ...mine] : []),
          await sep(),
          await api.PredefinedMenuItem.new({ item: 'BringAllToFront' }),
        ] as never[] });
        void win.setAsWindowsMenuForNSApp().catch(() => undefined);
        return win;
      };
      const defs = this.menus();
      const hasWindow = defs.some((d) => d.label === 'Window');
      let help: { setAsHelpMenuForNSApp(): Promise<void> } | null = null;
      for (const def of defs) {
        const list = listOf(def);
        if (def.label === 'Window') { top.push(await windowMenu(list)); continue; }
        if (def.label === 'Help' && !hasWindow) top.push(await windowMenu([]));
        const inner = await fill(list);
        if (!inner.length && def.label !== 'Help') continue;
        const sub = await api.Submenu.new({ text: t(def.label), items: inner });
        if (def.label === 'Help') help = sub;
        top.push(sub);
      }
      const menu = await api.Menu.new({ items: top as never[] });
      await menu.setAsAppMenu();
      if (help) void help.setAsHelpMenuForNSApp().catch(() => undefined);
      this.items = items;
      this.textMode = textMode;
      this.shape = this.signature();
      this.builtAt = performance.now();
      document.documentElement.classList.add('has-native-menus');
    } catch (err) {
      if (!this.items.length) document.documentElement.classList.remove('has-native-menus');
      throw err;
    } finally {
      this.building = false;
      if (this.again) { this.again = false; void this.build().catch(() => undefined); }
    }
  }

  refresh(): void {
    if (this.stateTimer || !this.items.length) return;
    this.stateTimer = window.setTimeout(() => {
      this.stateTimer = 0;
      if (this.signature() !== this.shape || typing() !== this.textMode) { void this.build().catch(() => undefined); return; }
      const modal = modalOpen();
      for (const { id, item } of this.items) {
        const cmd = this.commands.get(id);
        if (!cmd) continue;
        void item.setEnabled(!modal && this.commands.enabled(cmd)).catch(() => undefined);
        if (cmd.checked && item.setChecked) void item.setChecked(!!cmd.checked()).catch(() => undefined);
      }
    }, 150);
  }
}
