import type { DocumentClient } from '../engine/client-api';
import { session } from '../engine/session';
import { resolveStyle } from '../engine/model';
import { t } from '../i18n';
import { post, upload } from '../io/api';
import { inTauri } from '../ui/dom';
import { showImportReport } from '../ui/import-report';
import { flashHint } from '../ui/status';
import { toast } from '../ui/toast';
import { clipBounds, clipPage, readClip, CLIP_KIND, type Bounds } from './clip-data';
import type { ClipboardApi } from './clipboard';
import { freeSpot } from './import-files';

export interface SpectrumImportDeps {
  clip: ClipboardApi;
  reveal(client: DocumentClient, box: Bounds): void;
  leaveHome(): void;
}

interface ImportAnswer { name?: string; format?: string; document?: unknown; media?: Record<string, string>; keep_style?: boolean; report?: unknown[] }

const IMPORT_URL = '/api/documents/import';
export const SPECTRUM_EXTENSIONS = ['jdx', 'dx', 'jcamp'];
const ACCEPT = SPECTRUM_EXTENSIONS.map((e) => `.${e}`).join(',');

const baseName = (path: string): string => path.split(/[\\/]/).pop() || path;

function chooseInBrowser(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ACCEPT;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

async function chooseInDesktop(): Promise<string | null> {
  const { invoke } = await import('@tauri-apps/api/core');
  const found = await invoke<string | string[] | null>('plugin:dialog|open', {
    options: { multiple: false, directory: false, title: t('Insert Spectrum from File'), filters: [{ name: 'JCAMP-DX', extensions: SPECTRUM_EXTENSIONS }] },
  });
  return (Array.isArray(found) ? found[0] : found) || null;
}

export async function importSpectrumFile(deps: SpectrumImportDeps, given?: string): Promise<string | undefined> {
  if (given !== undefined && !/^(\/|[A-Za-z]:[\\/]|~[\\/])/.test(given.trim())) throw new Error(t('Give the absolute path of the file to import.'));
  let source: { name: string; path: string } | { name: string; file: File } | null = null;
  if (given) source = { name: baseName(given.trim()), path: given.trim() };
  else if (inTauri()) { const p = await chooseInDesktop(); if (p) source = { name: baseName(p), path: p }; }
  else { const f = await chooseInBrowser(); if (f) source = { name: f.name, file: f }; }
  if (!source) return undefined;
  deps.leaveHome();
  const target = session.active;
  const bond = target ? resolveStyle(target.doc).bond_length : undefined;
  const opts = { limit: 50, ...(bond ? { bond_length: bond } : {}) };
  const answer = 'path' in source
    ? await post<ImportAnswer>(IMPORT_URL, { path: source.path, ...opts })
    : await upload<ImportAnswer>(`${IMPORT_URL}?${new URLSearchParams(Object.entries(opts).map(([k, v]) => [k, String(v)]))}`, [source.file], 'file');
  const doc = readClip(JSON.stringify(answer.document ?? null));
  const page = doc ? clipPage(doc) : null;
  if (!doc || !page || !page.order.some((id) => doc.objects[id]?.kind === 'spectrum')) throw new Error(t('The file holds no spectrum FormChem can draw'));
  if (answer.media && Object.keys(answer.media).length) doc.meta = { ...doc.meta, clipboard: { kind: CLIP_KIND, from: '', page: page.id, media: answer.media } };
  const name = answer.name || source.name;
  const got = await deps.clip.insert(doc, { label: `${t('Insert Spectrum')} ${name}`, keepStyle: !!answer.keep_style, spot: freeSpot });
  if (!got) throw new Error(t('the drawing did not accept it'));
  const box = clipBounds(got.client.doc, { id: '', size: 'auto', order: got.plan.top });
  if (box) deps.reveal(got.client, box);
  showImportReport(name, answer.format ?? 'JCAMP-DX', answer.report, true);
  const n = got.plan.objects.filter((id) => got.client.doc.objects[id]?.kind === 'spectrum').length;
  flashHint(`${t('Inserted spectra')}: ${n}`);
  if (!n) toast(t('The spectrum could not be placed: its file did not reach the drawing.'), 'error');
  return `Inserted ${n} spectrum object${n === 1 ? '' : 's'} from ${name} into "${got.client.doc.title || 'Untitled'}" (${got.client.id}), one undo step`;
}
