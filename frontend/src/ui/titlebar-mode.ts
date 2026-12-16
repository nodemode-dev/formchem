import { inTauri } from './dom';

export interface TitlebarState { setting: boolean; desktop: boolean }

async function ask(name: string, args?: Record<string, unknown>): Promise<TitlebarState | null> {
  if (!inTauri()) return null;
  try {
    const said = await (await import('@tauri-apps/api/core')).invoke<{ setting?: unknown; desktop?: unknown }>(name, args);
    return { setting: said.setting === true, desktop: said.desktop === true };
  } catch { return null; }
}

export function readDesktopTitlebar(): Promise<TitlebarState | null> {
  return ask('titlebar_get');
}

export function setDesktopTitlebar(on: boolean): Promise<TitlebarState | null> {
  return ask('titlebar_set', { desktop: on });
}
