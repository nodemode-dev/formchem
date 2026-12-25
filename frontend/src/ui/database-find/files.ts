import { t } from '../../i18n';
import { ApiError, request } from '../../io/api';
import { inTauri } from '../dom';

export const IMPORT_EXTENSIONS = ['sdf', 'sd', 'rdf', 'rd', 'smi', 'smiles', 'csv', 'tsv', 'txt', 'fchem'];
const ACCEPT = IMPORT_EXTENSIONS.map((e) => `.${e}`).join(',');

const tauriCore = (): Promise<typeof import('@tauri-apps/api/core')> => import('@tauri-apps/api/core');

export async function pickImportPath(): Promise<string | null> {
  const { invoke } = await tauriCore();
  const found = await invoke<string | string[] | null>('plugin:dialog|open', {
    options: { multiple: false, directory: false, title: t('Import into the Database'), filters: [{ name: t('Structure files and tables'), extensions: IMPORT_EXTENSIONS }] },
  });
  const path = Array.isArray(found) ? found[0] : found;
  return typeof path === 'string' && path ? path : null;
}

export async function pickExportPath(name: string, ext: string, kind: string): Promise<string | null> {
  const { invoke } = await tauriCore();
  return invoke<string | null>('plugin:dialog|save', { options: { defaultPath: name, filters: [{ name: kind, extensions: [ext] }] } });
}

let input: HTMLInputElement | null = null;

export function pickBrowserFile(accept = ACCEPT): Promise<File | null> {
  input ??= Object.assign(document.createElement('input'), { type: 'file', className: 'fc-offscreen' });
  const box = input;
  box.accept = accept;
  if (!box.isConnected) document.body.appendChild(box);
  box.value = '';
  return new Promise((resolve) => {
    let done = false;
    const finish = (f: File | null): void => { if (!done) { done = true; resolve(f); } };
    box.onchange = () => finish(box.files?.[0] ?? null);
    box.oncancel = () => finish(null);
    box.click();
  });
}

export async function downloadOnce(url: string, name: string): Promise<void> {
  const res = await request(url);
  if (!res.ok) throw new ApiError(t(`The download answered HTTP ${res.status}`), res.status);
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 2000);
}

export const desktop = inTauri;
