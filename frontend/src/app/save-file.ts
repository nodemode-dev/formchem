import { t } from '../i18n';
import { post, request } from '../io/api';
import { onAndroid, saveFolderToDevice, saveToDevice, type SavedFolder } from '../ui/android';
import { inTauri } from '../ui/dom';
import { askExistingFiles } from '../ui/existing-files-dialog';

export interface SaveFileRequest {
  name: string;
  mime: string;
  data: string | Uint8Array;
  kind?: string;
}

export interface SaveFileResult { saved: boolean; name: string; path?: string; via: 'desktop' | 'download' }

const WRITE_URL = '/api/files/write';
const TAKEN_URL = '/api/files/taken';
const OUTBOX_URL = '/api/android/outbox';
const FOLDER_KEY = 'formchem.saveFolder';
const CHUNK = 0x8000;

const tauriCore = (): Promise<typeof import('@tauri-apps/api/core')> => import('@tauri-apps/api/core');

export function safeFileName(raw: string, fallback = 'Untitled'): string {
  const text = raw.replace(/[\x00-\x1f<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[ .-]+|[ .]+$/g, '');
  return text.slice(0, 120) || fallback;
}

const extOf = (name: string): string => {
  const at = name.lastIndexOf('.');
  return at > 0 ? name.slice(at + 1).toLowerCase() : '';
};

const sepOf = (path: string): string => (path.includes('\\') && !path.includes('/') ? '\\' : '/');

function folderOf(path: string): string {
  const at = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return at > 0 ? path.slice(0, at) : '';
}

function lastFolder(): string {
  try { return localStorage.getItem(FOLDER_KEY) ?? ''; } catch { return ''; }
}

function rememberFolder(folder: string): void {
  if (!folder) return;
  try { localStorage.setItem(FOLDER_KEY, folder); } catch { return; }
}

export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += CHUNK) out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(out);
}

async function writeAt(path: string, data: string | Uint8Array, exists?: 'number'): Promise<string> {
  const body = typeof data === 'string' ? { path, text: data, picked: true } : { path, base64: toBase64(data), picked: true };
  const out = await post<{ path: string }>(WRITE_URL, exists ? { ...body, exists } : body);
  return out.path;
}

async function pickPath(req: SaveFileRequest): Promise<string | null> {
  const { invoke } = await tauriCore();
  const ext = extOf(req.name);
  const folder = lastFolder();
  const defaultPath = folder ? `${folder}${sepOf(folder)}${req.name}` : req.name;
  const filters = ext ? [{ name: req.kind || ext.toUpperCase(), extensions: [ext] }] : [];
  return invoke<string | null>('plugin:dialog|save', { options: { defaultPath, filters } });
}

async function pickFolder(): Promise<string | null> {
  const { invoke } = await tauriCore();
  const folder = lastFolder();
  const found = await invoke<string | string[] | null>('plugin:dialog|open', {
    options: { directory: true, multiple: false, title: t('Choose a folder for the files'), ...(folder ? { defaultPath: folder } : {}) },
  });
  return Array.isArray(found) ? found[0] ?? null : found;
}

const blobOf = (req: SaveFileRequest): Blob => new Blob([typeof req.data === 'string' ? req.data : req.data.slice().buffer], { type: req.mime });

function download(req: SaveFileRequest): void {
  const url = URL.createObjectURL(blobOf(req));
  const a = document.createElement('a');
  a.href = url;
  a.download = req.name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function toOutbox(blob: Blob, name: string, into: Record<string, string> = {}): Promise<string> {
  const res = await request(`${OUTBOX_URL}?${new URLSearchParams({ name, ...into }).toString()}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob,
  });
  const out = await res.json().catch(() => ({})) as { path?: string; detail?: unknown };
  if (!res.ok || !out.path) throw new Error(typeof out.detail === 'string' ? out.detail : `HTTP ${res.status}`);
  return out.path;
}

export async function saveBlobToDevice(blob: Blob, name: string): Promise<string> {
  return saveToDevice(await toOutbox(blob, name), name);
}

export async function saveFolderOnAndroid(reqs: SaveFileRequest[], folder: string): Promise<SavedFolder | null> {
  const into = { batch: Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join(''), folder };
  let last = '';
  for (const req of reqs) last = await toOutbox(blobOf(req), req.name, into);
  return last ? saveFolderToDevice(folderOf(last)) : null;
}

async function saveOnAndroid(req: SaveFileRequest): Promise<SaveFileResult> {
  const label = await saveBlobToDevice(blobOf(req), req.name);
  return { saved: label !== '', name: label || req.name, via: 'download' };
}

export async function saveFile(req: SaveFileRequest): Promise<SaveFileResult> {
  if (onAndroid()) return saveOnAndroid(req);
  if (!inTauri()) {
    download(req);
    return { saved: true, name: req.name, via: 'download' };
  }
  const path = await pickPath(req);
  if (!path) return { saved: false, name: req.name, via: 'desktop' };
  const written = await writeAt(path, req.data);
  rememberFolder(folderOf(written));
  return { saved: true, name: written.split(/[\\/]/).pop() ?? req.name, path: written, via: 'desktop' };
}

export async function saveFiles(reqs: SaveFileRequest[]): Promise<SaveFileResult[]> {
  if (reqs.length === 1) return [await saveFile(reqs[0])];
  if (!inTauri()) {
    const out: SaveFileResult[] = [];
    for (const req of reqs) {
      download(req);
      out.push({ saved: true, name: req.name, via: 'download' });
      await new Promise((r) => window.setTimeout(r, 120));
    }
    return out;
  }
  const folder = await pickFolder();
  const none = (): SaveFileResult[] => reqs.map((r) => ({ saved: false, name: r.name, via: 'desktop' as const }));
  if (!folder) return none();
  const pathOf = (req: SaveFileRequest): string => `${folder}${sepOf(folder)}${req.name}`;
  const taken = new Set((await post<{ taken: string[] }>(TAKEN_URL, { paths: reqs.map(pathOf), picked: true })).taken);
  const choice = taken.size ? await askExistingFiles(reqs.filter((r) => taken.has(pathOf(r))).map((r) => r.name)) : 'number';
  if (choice === 'cancel') return none();
  rememberFolder(folder);
  const out: SaveFileResult[] = [];
  for (const req of reqs) {
    const at = pathOf(req);
    const path = await writeAt(at, req.data, choice === 'replace' && taken.has(at) ? undefined : 'number');
    out.push({ saved: true, name: path.split(/[\\/]/).pop() ?? req.name, path, via: 'desktop' });
  }
  return out;
}
