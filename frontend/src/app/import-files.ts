import { objectBoxById } from '../canvas/render/bounds';
import type { DocumentClient } from '../engine/client-api';
import { resolveStyle, type FormChemDocument, type Page, type Point } from '../engine/model';
import { session } from '../engine/session';
import { t } from '../i18n';
import { post, upload } from '../io/api';
import { onAndroid } from '../ui/android';
import { inTauri } from '../ui/dom';
import { chooseStructureFiles } from '../ui/home';
import { showImportReport } from '../ui/import-report';
import { flashHint } from '../ui/status';
import { toast } from '../ui/toast';
import { clipBounds, clipPage, readClip, CLIP_KIND, type Bounds, type PastePlan } from './clip-data';
import { describeDrawing, type ClipboardApi } from './clipboard';
import { parseClipText } from './clip-formats';
import { dialogOpenPaths, WINDOW_READS } from './documents';

export const IMPORT_LIMIT = 50;
const IMPORT_URL = '/api/documents/import';
const GAP_BONDS = 2;

interface ImportAnswer {
  name: string;
  format: string;
  document: unknown;
  media?: Record<string, string>;
  keep_style?: boolean;
  structures?: number;
  report?: unknown[];
  warnings?: string[];
}

type Source = { name: string; path: string } | { name: string; file: File };

export interface ImportDeps {
  clip: ClipboardApi;
  reveal(client: DocumentClient, box: Bounds): void;
  leaveHome(): void;
}

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const baseName = (path: string): string => path.split(/[\\/]/).pop() || path;

function union(boxes: (Bounds | null)[]): Bounds | null {
  const found = boxes.filter((b): b is Bounds => !!b);
  if (!found.length) return null;
  const x0 = Math.min(...found.map((b) => b.x)), y0 = Math.min(...found.map((b) => b.y));
  const x1 = Math.max(...found.map((b) => b.x + b.w)), y1 = Math.max(...found.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function freeSpot(doc: FormChemDocument, page: Page, clip: FormChemDocument): Point {
  const src = clipPage(clip);
  const box = (src ? clipBounds(clip, src) : null) ?? { x: 0, y: 0, w: 0, h: 0 };
  const margin = page.margins ?? 36;
  const step = resolveStyle(doc).bond_length;
  const gap = GAP_BONDS * step;
  const at = (x: number, y: number): Point => [x + box.w / 2, y + box.h / 2];
  const there = clipBounds(doc, page);
  if (!there) return at(margin, margin);
  const right = there.x + there.w + gap, below = there.y + there.h + gap;
  if (page.size === 'auto') return at(right, there.y);
  const maxX = page.size.w - margin, maxY = page.size.h - margin;
  const taken = page.order.map((id) => objectBoxById(doc, id)).filter((b): b is Bounds => !!b);
  const free = (x: number, y: number): boolean => x >= margin - 1e-6 && y >= margin - 1e-6 && x + box.w <= maxX && y + box.h <= maxY
    && !taken.some((b) => x < b.x + b.w + gap && b.x < x + box.w + gap && y < b.y + b.h + gap && b.y < y + box.h + gap);
  const left = Math.max(margin, Math.min(there.x, maxX - box.w));
  if (free(right, there.y)) return at(right, there.y);
  if (free(left, below)) return at(left, below);
  for (let y = margin; y + box.h <= maxY; y += step) for (let x = margin; x + box.w <= maxX; x += step) if (free(x, y)) return at(x, y);
  return at(left, below);
}

export function mountImport(deps: ImportDeps): { run(path?: string): Promise<string | undefined> } {
  const choose = async (): Promise<Source[]> => {
    if (inTauri()) {
      const paths = await dialogOpenPaths(true, t('Import into the Drawing')).catch((e: unknown) => {
        toast(`${t('Could not import')}: ${errText(e)}`, 'error');
        return [] as string[];
      });
      return paths.map((path) => ({ name: baseName(path), path }));
    }
    return (await chooseStructureFiles(true)).map((file) => ({ name: file.name, file }));
  };

  const read = async (src: Source, bondLength: number | undefined): Promise<ImportAnswer> => {
    const opts = { limit: IMPORT_LIMIT, ...(bondLength ? { bond_length: bondLength } : {}) };
    if ('path' in src) return post<ImportAnswer>(IMPORT_URL, { path: src.path, ...opts });
    if (onAndroid() && WINDOW_READS.test(src.name)) {
      const clip = await parseClipText(await src.file.text(), bondLength ? { bondLength } : {});
      if (!clip || clip.reaction) throw new Error(t('it holds nothing FormChem can draw'));
      return { name: src.name, format: clip.format, document: clip.doc, warnings: clip.notes };
    }
    const query = new URLSearchParams(Object.entries(opts).map(([k, v]) => [k, String(v)]));
    return upload<ImportAnswer>(`${IMPORT_URL}?${query}`, [src.file], 'file');
  };

  const run = async (given?: string): Promise<string | undefined> => {
    const fromAgent = typeof given === 'string';
    if (fromAgent && !/^(\/|[A-Za-z]:[\\/]|~[\\/])/.test(given.trim())) {
      const text = t('Give the absolute path of the file to import.');
      toast(text, 'error');
      throw new Error(text);
    }
    const sources = fromAgent ? [{ name: baseName(given.trim()), path: given.trim() }] : await choose();
    if (!sources.length) return undefined;
    deps.leaveHome();
    const plans: PastePlan[] = [];
    const done: string[] = [];
    const failed: string[] = [];
    let client: DocumentClient | null = null;
    for (const src of sources) {
      const target: DocumentClient | null = session.active;
      let answer: ImportAnswer;
      try {
        answer = await read(src, target ? resolveStyle(target.doc).bond_length : undefined);
      } catch (e) {
        failed.push(`${src.name}: ${errText(e)}`);
        toast(`${t('Could not import')} ${src.name}: ${errText(e)}`, 'error');
        continue;
      }
      const doc = readClip(JSON.stringify(answer.document ?? null));
      const page = doc ? clipPage(doc) : null;
      if (!doc || !page) {
        failed.push(`${src.name}: ${t('it holds nothing FormChem can draw')}`);
        toast(`${t('Could not import')} ${src.name}: ${t('it holds nothing FormChem can draw')}`, 'error');
        continue;
      }
      if (answer.media && Object.keys(answer.media).length) doc.meta = { ...doc.meta, clipboard: { kind: CLIP_KIND, from: '', page: page.id, media: answer.media } };
      const got = await deps.clip.insert(doc, { label: `${t('Import')} ${answer.name || src.name}`, keepStyle: !!answer.keep_style, spot: freeSpot, alsoSelect: client === session.active ? plans : [] });
      if (!got) { failed.push(`${src.name}: ${t('the drawing did not accept it')}`); continue; }
      if (client !== got.client) plans.length = 0;
      client = got.client;
      plans.push(got.plan);
      const what = describeDrawing(doc);
      done.push(`${answer.name || src.name} (${what}${answer.format ? `, ${answer.format}` : ''})`);
      showImportReport(answer.name || src.name, answer.format, answer.report, true);
      flashHint(`${t('Imported')}: ${what}`);
    }
    if (client && plans.length) {
      const box = clipBounds(client.doc, { id: '', size: 'auto', order: plans.flatMap((p) => p.top) });
      if (box) deps.reveal(client, box);
    }
    if (fromAgent && !done.length) throw new Error(failed[0] ?? t('Nothing was imported.'));
    if (!done.length) return undefined;
    const into = client ? `"${client.doc.title || 'Untitled'}" (${client.id})` : 'the drawing';
    return `Imported ${done.join('; ')} into ${into}, one undo step per file${failed.length ? `; failed: ${failed.join('; ')}` : ''}`;
  };

  return { run };
}
