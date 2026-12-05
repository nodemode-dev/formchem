import { DATABASES, type Attachment } from '../../engine/database-api';
import { ApiError, post, request, upload } from '../../io/api';

export type EntryTemplate = 'blank' | 'reaction' | 'analysis' | 'purification';
export type EntryFormat = 'html' | 'json';

export interface StoichRow {
  id: string;
  role: string;
  label: string;
  formula: string | null;
  mw: number | null;
  equiv: number | null;
  mmol: number | null;
  mass_mg: number | null;
  volume_ml: number | null;
  yield_pct: number | null;
  limiting: boolean;
}

export interface StoichStep { reaction: string | null; step: string | null; rows: StoichRow[]; warnings: { code: string; text: string }[] }
export interface Stoichiometry { method: string; steps: StoichStep[] }

export interface EntryContent {
  uid: string;
  number: number;
  title: string;
  author: string | null;
  date: number | null;
  scheme: unknown | null;
  procedure: string;
  observations: string;
  products: { compound: string | null; name: string; sample: string; mass_g: number | null; yield_pct: number | null; purity_pct: number | null; notes: string }[];
  tags: string[];
  attachments: string[];
}

const entryUrl = (db: string, uid: string): string => `${DATABASES}/${encodeURIComponent(db)}/entries/${encodeURIComponent(uid)}`;

async function bytes(res: Response): Promise<{ blob: Blob; name: string }> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { detail?: unknown };
    throw new ApiError(typeof body.detail === 'string' && body.detail ? body.detail : `HTTP ${res.status}`, res.status);
  }
  const raw = res.headers.get('x-formchem-filename');
  return { blob: await res.blob(), name: raw ? decodeURIComponent(raw) : 'entry' };
}

export const notebookApi = {
  attachFile: (db: string, uid: string, file: File) => upload<Attachment>(`${entryUrl(db, uid)}/attachments`, [file], 'file'),
  linkFile: (db: string, uid: string, path: string) => post<Attachment>(`${entryUrl(db, uid)}/attachments`, { path, link: true }),
  exportTo: (db: string, uid: string, format: EntryFormat, path: string, picture?: string) =>
    post<{ path: string }>(`${entryUrl(db, uid)}/export`, { format, path, picture }),
  download: async (db: string, uid: string, format: EntryFormat, picture?: string) =>
    bytes(await request(`${entryUrl(db, uid)}/export/download`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format, picture }) })),
  schemePackage: async (db: string, uid: string) => bytes(await request(`${entryUrl(db, uid)}/scheme.fchem`)),
  attachment: async (db: string, id: number) => bytes(await request(`${DATABASES}/${encodeURIComponent(db)}/attachments/${id}`)),
};
