import { t } from '../i18n';
import { inTauri } from './dom';
import { toast } from './toast';

export interface EntryStatus { outcome: string; appimage: boolean; enabled: boolean; path: string }

const TOLD = 'formchem.desktop-entry-told';
let known: Promise<EntryStatus | null> | null = null;

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T | null> {
  if (!inTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<T>(name, args);
  } catch {
    return null;
  }
}

export function entryStatus(): Promise<EntryStatus | null> {
  known ??= call<EntryStatus>('desktop_entry_status');
  return known;
}

export async function setEntry(on: boolean): Promise<boolean> {
  const done = await call<unknown>('desktop_entry_set', { on });
  known = null;
  await entryStatus();
  return done !== null;
}

export function announceEntry(): void {
  if (!inTauri()) return;
  void Promise.all([entryStatus(), import('@tauri-apps/api/webviewWindow')]).then(([s, w]) => {
    if (s?.outcome !== 'added' || w.getCurrentWebviewWindow().label !== 'main' || sessionStorage.getItem(TOLD)) return;
    sessionStorage.setItem(TOLD, '1');
    toast(t('FormChem was added to your applications menu. You can remove it now or turn this off at any time in Preferences.'), 'info', {
      label: t('Remove'),
      run: () => {
        void setEntry(false).then((ok) => toast(ok ? t('FormChem was removed from your applications menu.') : t('FormChem could not change your applications menu.'), ok ? 'info' : 'error'));
      },
    });
  });
}
