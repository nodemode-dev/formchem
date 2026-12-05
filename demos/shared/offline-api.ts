export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export interface Health { ok: boolean; version: string }
export interface VersionInfo { version: string; name?: string; [k: string]: unknown }

const OFFLINE = 'This needs the FormChem engine, which the demo does not include.';

export function request(): Promise<Response> {
  return Promise.reject(new ApiError(OFFLINE, 0));
}

const refuse = <T>(): Promise<T> => Promise.reject(new ApiError(OFFLINE, 0));

export const get = <T>(_url: string, _signal?: AbortSignal): Promise<T> => refuse<T>();
export const post = <T>(_url: string, _body: unknown = {}, _signal?: AbortSignal): Promise<T> => refuse<T>();
export const put = <T>(_url: string, _body: unknown = {}): Promise<T> => refuse<T>();
export const del = <T>(_url: string): Promise<T> => refuse<T>();
export const upload = <T>(_url: string, _files: File[], _field = 'files'): Promise<T> => refuse<T>();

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
