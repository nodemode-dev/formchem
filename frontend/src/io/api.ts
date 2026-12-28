import { onAndroid } from '../ui/android';
import { live } from './live';
import { WINDOW_KEY_HEADER, windowKey } from './window-key';

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code = '') { super(message); }
}

export interface Health { ok: boolean; version: string }
export interface VersionInfo { version: string; name?: string; [k: string]: unknown }

function withKey(init: RequestInit = {}): RequestInit {
  const key = windowKey();
  if (!key) return init;
  const headers = new Headers(init.headers);
  headers.set(WINDOW_KEY_HEADER, key);
  return { ...init, headers };
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText;
    const body = await res.json().catch(() => ({})) as { detail?: unknown };
    const told = body.detail as { message?: unknown; code?: unknown } | null | undefined;
    if (typeof body.detail === 'string' && body.detail) detail = body.detail;
    else if (typeof told?.code === 'string' && typeof told.message === 'string') detail = told.message;
    throw new ApiError(detail || `HTTP ${res.status}`, res.status, typeof told?.code === 'string' ? told.code : '');
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, withKey(init));
  if (res.ok && init.method && init.method !== 'GET') live.told();
  return res;
}

export const get = <T>(url: string, signal?: AbortSignal): Promise<T> => request(url, { signal }).then((r) => json<T>(r));
const IN_WINDOW = /^\/api\/(chem\/(parse|derive|convert|export|layout)|analysis\/(properties|substructure))$/;

export const post = <T>(url: string, body: unknown = {}, signal?: AbortSignal): Promise<T> => {
  const engine = (): Promise<T> => request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal }).then((r) => json<T>(r));
  if (!onAndroid() || !IN_WINDOW.test(url)) return engine();
  return import('../engine/rdkit-window').then((m) => m.answer<T>(url, body, engine, (message) => new ApiError(message, 422)));
};
export const put = <T>(url: string, body: unknown = {}): Promise<T> =>
  request(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => json<T>(r));
export const del = <T>(url: string): Promise<T> => request(url, { method: 'DELETE' }).then((r) => json<T>(r));

export async function upload<T>(url: string, files: File[], field = 'files'): Promise<T> {
  const fd = new FormData();
  for (const f of files) fd.append(field, f, f.name);
  return json<T>(await request(url, { method: 'POST', body: fd }));
}

export const api = {
  health: () => get<Health>('/api/health'),
  version: () => get<VersionInfo>('/api/version'),
  capabilities: () => get<Record<string, unknown>>('/api/capabilities'),
  settings: () => get<Record<string, unknown>>('/api/settings'),
  setSettings: (patch: Record<string, unknown>) => post<Record<string, unknown>>('/api/settings', patch),
  mirrorCommands: (body: { size: number; missing: string[]; commands: unknown[] }) => post<{ ok: boolean; size: number }>('/api/commands/catalogue', body),
  request,
  get,
  post,
  put,
  del,
  upload,
};
