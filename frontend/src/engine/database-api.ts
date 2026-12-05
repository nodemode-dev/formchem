import { ApiError, del, get, post, put, request, upload } from '../io/api';
import { viewKey } from '../io/window-key';

export const DATABASES = '/api/databases';

export type FieldType =
  | 'integer' | 'real' | 'text' | 'richtext' | 'datetime' | 'boolean' | 'choice' | 'multichoice'
  | 'structure' | 'reaction' | 'image' | 'file' | 'link' | 'computed';

export type BuiltinColumn = 'number' | 'uid' | 'structure' | 'formula' | 'mw' | 'exact_mass' | 'smiles' | 'inchikey' | 'created' | 'modified' | 'batch';

export interface Field {
  id: number;
  name: string;
  label: string;
  type: FieldType;
  unit?: string | null;
  digits?: number | null;
  choices?: string[] | null;
  computed?: string | null;
  position: number;
  width?: number | null;
  hidden: boolean;
}

export interface Rules { stereo: 'match' | 'ignore'; salts: 'strip' | 'keep'; on_duplicate: 'ask' | 'new' | 'batch' | 'existing' }

export interface FormItem {
  kind: 'structure' | 'field' | 'label' | 'frame' | 'picture' | 'check' | 'button' | 'subform';
  field?: string;
  label?: string;
  action?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Form { id: number; name: string; style: 'single' | 'double' | 'card' | 'custom'; is_default: boolean; items: FormItem[] }

export interface Info {
  db: string;
  path: string;
  title: string;
  description: string;
  count: number;
  readonly: boolean;
  readonly_reason?: string | null;
  rules: Rules;
  fields: Field[];
  forms: Form[];
  entries: number;
}

export interface KnownDatabase { path: string; name: string; opened: number | null; count: number | null; exists: boolean }

export type FieldValue = number | string | string[] | boolean | null;

export interface Row {
  uid: string;
  number: number;
  batch: number;
  smiles: string;
  formula: string;
  mw: number | null;
  exact_mass: number | null;
  inchikey: string;
  created: number;
  modified: number;
  values: Record<string, FieldValue>;
  score?: number | null;
}

export interface Attachment { id: number; name: string; mime: string | null; size: number | null; sha256: string | null; linked: boolean; created: number }

export interface Record_ extends Row { molfile: string; parent: string | null; attachments: Attachment[] }

export type StructureInput = { smiles: string } | { molfile: string } | { smarts: string };

export type Query =
  | { op: 'and' | 'or'; terms: Query[] }
  | { op: 'not'; terms: [Query] }
  | { kind: 'exact'; structure: StructureInput; stereo?: 'match' | 'ignore'; salts?: 'strip' | 'keep'; charges?: 'match' | 'ignore'; tautomers?: 'match' | 'ignore' }
  | { kind: 'substructure'; structure: StructureInput; chirality?: boolean }
  | { kind: 'similarity'; structure: StructureInput; threshold?: number }
  | { kind: 'formula'; formula: string; mode?: 'contains' | 'exact' }
  | { kind: 'mass'; field: 'mw' | 'exact_mass'; min?: number | null; max?: number | null }
  | { kind: 'text'; field: string; match: 'contains' | 'starts' | 'word' | 'equals' | 'regex'; value: string; case?: boolean }
  | { kind: 'number'; field: string; cmp: '<' | '<=' | '=' | '>=' | '>' | 'between'; value: number; value2?: number | null }
  | { kind: 'date'; field: string; from?: number | null; to?: number | null }
  | { kind: 'choice'; field: string; any: string[] }
  | { kind: 'empty'; field: string; empty: boolean }
  | { kind: 'hitlist'; id: number };

export interface HitList { id: number; name: string; count: number; query: Query | null; created: number; saved: boolean; scored: boolean }
export interface SearchResult extends HitList { took_ms: number; screened: number | null }

export interface SavedQuery { id: number; name: string; folder: string; query: Query; created: number; last_run: number | null; last_count: number | null }

export type JobState = 'running' | 'done' | 'failed' | 'cancelled';
export interface JobReportItem { record: number; reason: string }
export interface Job { job: string; state: JobState; read: number; added: number; updated: number; failed: number; report: JobReportItem[]; dry_run: boolean }

export interface ImportColumn { name: string; type: FieldType; sample: string[] }
export interface ImportPreview { format: string; count: number; columns: ImportColumn[]; mapping: Record<string, string> }
export type ImportMode = 'new' | 'append' | 'merge';
export type ExportFormat = 'sdf' | 'smiles' | 'csv';

export interface PlotData { points: Array<[string, number | null, number | null] | [string, number | null]>; x_label: string; y_label: string | null }

export type EntryStatus = 'open' | 'signed' | 'modified';
export interface Product { compound: string | null; name: string; sample: string; mass_g: number | null; yield_pct: number | null; purity_pct: number | null; notes: string }
export interface EntryRow { uid: string; number: number; title: string; author: string | null; date: number | null; status: EntryStatus; tags: string[]; modified: number }
export interface EntryVersion { id: number; at: number; reason: 'signed' | 'edited-after-signing' }
export interface Entry extends EntryRow {
  template: string | null;
  scheme: unknown | null;
  procedure: string;
  observations: string;
  products: Product[];
  signed_at: number | null;
  signed_by: string | null;
  signed_hash: string | null;
  hash: string;
  created: number;
  stoichiometry: unknown | null;
  attachments: Attachment[];
  versions: EntryVersion[];
}

export interface DatabaseChange { t: 'database'; db: string; change: 'records' | 'fields' | 'hitlists' | 'queries' | 'forms' | 'entries' | 'info'; uids?: string[] }

export class DuplicateError extends ApiError {
  constructor(message: string, readonly duplicates: Row[]) { super(message, 409); }
}

const base = (db: string): string => `${DATABASES}/${encodeURIComponent(db)}`;
const viewParam = (): Record<string, string> => {
  const v = viewKey();
  return v ? { [v.param]: v.key } : {};
};
const qs = (params: Record<string, string | number | boolean | null | undefined>): string => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
};
const patch = <T>(url: string, body: unknown): Promise<T> =>
  request(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => {
    if (!r.ok) throw new ApiError(((await r.json().catch(() => ({}))) as { detail?: string }).detail || `HTTP ${r.status}`, r.status);
    return r.json() as Promise<T>;
  });

export const databaseApi = {
  list: () => get<{ open: Info[]; known: KnownDatabase[] }>(DATABASES),
  create: (title: string, path?: string) => post<Info>(DATABASES, { title, path }),
  open: (path: string) => post<Info>(`${DATABASES}/open`, { path }),
  openUpload: async (file: File) => {
    const sent = await upload<{ path: string }>(`${DATABASES}/uploads`, [file], 'file');
    return post<Info>(`${DATABASES}/open`, { path: sent.path, adopt: true });
  },
  close: (db: string) => post<{ closed: boolean }>(`${base(db)}/close`),
  info: (db: string) => get<Info>(base(db)),
  update: (db: string, body: Partial<Pick<Info, 'title' | 'description' | 'rules'>>) => patch<Info>(base(db), body),
  addField: (db: string, field: Omit<Field, 'id' | 'position' | 'hidden'> & Partial<Pick<Field, 'position' | 'hidden'>>) => post<Field>(`${base(db)}/fields`, field),
  updateField: (db: string, name: string, body: Partial<Field>) => patch<Field>(`${base(db)}/fields/${encodeURIComponent(name)}`, body),
  deleteField: (db: string, name: string) => del<{ deleted: string }>(`${base(db)}/fields/${encodeURIComponent(name)}`),
  records: (db: string, p: { hitlist?: number; offset?: number; limit?: number; sort?: string; desc?: boolean } = {}, signal?: AbortSignal) =>
    get<{ total: number; rows: Row[] }>(`${base(db)}/records${qs(p)}`, signal),
  record: (db: string, uid: string) => get<Record_>(`${base(db)}/records/${encodeURIComponent(uid)}`),
  addRecord: (db: string, structure: StructureInput, values?: Record<string, FieldValue>, on_duplicate?: Rules['on_duplicate']) =>
    request(`${base(db)}/records`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ structure, values, on_duplicate }) }).then(async (r) => {
      const body = (await r.json().catch(() => ({}))) as { detail?: unknown; duplicates?: unknown };
      const detail = typeof body.detail === 'string' && body.detail ? body.detail : `HTTP ${r.status}`;
      if (r.status === 409) throw new DuplicateError(detail, Array.isArray(body.duplicates) ? body.duplicates as Row[] : []);
      if (!r.ok) throw new ApiError(detail, r.status);
      return body as unknown as Record_;
    }),
  updateRecord: (db: string, uid: string, body: { structure?: StructureInput; values?: Record<string, FieldValue> }) =>
    patch<Record_>(`${base(db)}/records/${encodeURIComponent(uid)}`, body),
  deleteRecords: (db: string, uids: string[]) => post<{ deleted: number }>(`${base(db)}/records/delete`, { uids }),
  thumbUrl: (db: string, uid: string, size = 128, modified = 0, theme?: 'dark' | 'light') =>
    `${base(db)}/records/${encodeURIComponent(uid)}/thumb.svg${qs({ size, v: modified, theme, ...viewParam() })}`,
  attachmentUrl: (db: string, id: number) => `${base(db)}/attachments/${id}${qs(viewParam())}`,
  addAttachment: (db: string, uid: string, file: File) => upload<Attachment>(`${base(db)}/records/${encodeURIComponent(uid)}/attachments`, [file], 'file'),
  linkAttachment: (db: string, uid: string, path: string) => post<Attachment>(`${base(db)}/records/${encodeURIComponent(uid)}/attachments`, { path, link: true }),
  importPreview: (db: string, path: string, format?: string) => post<ImportPreview>(`${base(db)}/import/preview`, { path, format }),
  importStart: (db: string, body: { path: string; format?: string; mode: ImportMode; key?: string; mapping: Record<string, string>; dry_run?: boolean }) =>
    post<Job>(`${base(db)}/import`, body),
  job: (job: string) => get<Job>(`${DATABASES}/jobs/${encodeURIComponent(job)}`),
  cancelJob: (job: string) => post<Job>(`${DATABASES}/jobs/${encodeURIComponent(job)}/cancel`),
  uploadFile: (file: File) => upload<{ path: string }>(`${DATABASES}/uploads`, [file], 'file'),
  exportTo: (db: string, body: { format: ExportFormat; path?: string; hitlist?: number; uids?: string[]; fields?: string[]; v3000?: boolean; structure_as?: 'smiles' | 'inchi' }) =>
    post<{ path: string; written: number; skipped: number; url?: string | null }>(`${base(db)}/export`, body),
  search: (db: string, query: Query, within?: number, name?: string) => post<SearchResult>(`${base(db)}/search`, { query, within, name }),
  hitlists: (db: string) => get<HitList[]>(`${base(db)}/hitlists`),
  updateHitlist: (db: string, id: number, body: { name?: string; saved?: boolean }) => patch<HitList>(`${base(db)}/hitlists/${id}`, body),
  deleteHitlist: (db: string, id: number) => del<{ deleted: number }>(`${base(db)}/hitlists/${id}`),
  combine: (db: string, a: number, b: number, op: 'union' | 'intersect' | 'difference', name?: string) =>
    post<HitList>(`${base(db)}/hitlists/combine`, { a, b, op, name }),
  fromSelection: (db: string, uids: string[], name?: string) => post<HitList>(`${base(db)}/hitlists/from-selection`, { uids, name }),
  queries: (db: string) => get<SavedQuery[]>(`${base(db)}/queries`),
  saveQuery: (db: string, name: string, folder: string, query: Query) => post<SavedQuery>(`${base(db)}/queries`, { name, folder, query }),
  updateQuery: (db: string, id: number, body: Partial<Pick<SavedQuery, 'name' | 'folder' | 'query'>>) => patch<SavedQuery>(`${base(db)}/queries/${id}`, body),
  deleteQuery: (db: string, id: number) => del<{ deleted: number }>(`${base(db)}/queries/${id}`),
  runQuery: (db: string, id: number, within?: number) => post<HitList>(`${base(db)}/queries/${id}/run`, { within }),
  plot: (db: string, x: string, y?: string, hitlist?: number) => get<PlotData>(`${base(db)}/plot${qs({ x, y, hitlist })}`),
  forms: (db: string) => get<Form[]>(`${base(db)}/forms`),
  saveForm: (db: string, form: Form) => put<Form>(`${base(db)}/forms/${form.id}`, form),
  generateForm: (db: string, style: Form['style'], name?: string) => post<Form>(`${base(db)}/forms/generate`, { style, name }),
  entries: (db: string, p: { q?: string; substructure?: string; offset?: number; limit?: number } = {}) =>
    get<{ total: number; rows: EntryRow[] }>(`${base(db)}/entries${qs(p)}`),
  addEntry: (db: string, title: string, template?: string) => post<Entry>(`${base(db)}/entries`, { title, template }),
  entry: (db: string, uid: string) => get<Entry>(`${base(db)}/entries/${encodeURIComponent(uid)}`),
  updateEntry: (db: string, uid: string, body: Partial<Omit<Entry, 'uid' | 'number' | 'hash' | 'versions' | 'attachments' | 'stoichiometry'>>) =>
    patch<Entry>(`${base(db)}/entries/${encodeURIComponent(uid)}`, body),
  signEntry: (db: string, uid: string, by: string) => post<Entry>(`${base(db)}/entries/${encodeURIComponent(uid)}/sign`, { by }),
  entryVersion: (db: string, uid: string, id: number) =>
    get<{ content: unknown; hash: string; at: number; reason: string }>(`${base(db)}/entries/${encodeURIComponent(uid)}/versions/${id}`),
  exportEntry: (db: string, uid: string, format: 'html' | 'json', path: string) =>
    post<{ path: string }>(`${base(db)}/entries/${encodeURIComponent(uid)}/export`, { format, path }),
};
