import { fragmentsTouched, isEmpty } from '../canvas/selection';
import type { RenderDisplay } from '../canvas/types';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import { isFragment, type FormChemDocument, type Id, type Page } from '../engine/model';
import { t } from '../i18n';
import { get, post } from '../io/api';
import { askExport, type ExportChoice, type ExportScope, type PictureFormat } from '../ui/export-dialog';
import { toast } from '../ui/toast';
import { sourceText, subsetDocument, type SourceScope } from './embedded-source';
import { pictureSvg, picturePng, type Picture } from './picture';
import { printPicture } from './print';
import { safeFileName, saveFiles, type SaveFileRequest } from './save-file';

export interface ExportCommandDeps {
  view: CanvasView;
  homeOpen(): boolean;
  display(): RenderDisplay;
}

type ChemFormat = 'cdxml' | 'molfile' | 'smiles';

interface Job { doc: FormChemDocument; name: string; scope: SourceScope }
interface ChemAnswer { format: string; filename: string; mime: string; binary: boolean; text: string | null; base64: string | null; report?: { severity?: string; text?: string }[] }

const NEED_DRAWING = 'Open or create a drawing with something on the page first';
const PICTURE_MIME: Record<PictureFormat, string> = { svg: 'image/svg+xml', png: 'image/png', pdf: 'application/pdf', eps: 'application/postscript' };
const pictureKind = (f: PictureFormat): string => (f === 'svg' ? t('SVG picture') : f === 'png' ? t('PNG picture') : f === 'pdf' ? t('PDF document') : t('EPS picture'));
const CHEM_KIND: Record<ChemFormat, string> = { cdxml: 'CDXML', molfile: 'MDL molfile', smiles: 'SMILES' };

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

function bytesOf(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function topLevel(doc: FormChemDocument, page: Page): Id[] {
  return page.order.filter((id) => doc.objects[id] && !doc.objects[id].hidden);
}

function structures(doc: FormChemDocument, page: Page): Id[] {
  const out: Id[] = [];
  const walk = (ids: readonly Id[]): void => {
    for (const id of ids) {
      const o = doc.objects[id];
      if (!o || o.hidden) continue;
      if (o.kind === 'group') walk(o.children);
      else if (isFragment(o) && Object.keys(o.atoms).length) out.push(id);
    }
  };
  walk(page.order);
  return out;
}

function noteOf(warnings: string[]): string {
  const first = warnings.find((w) => w);
  return first ? ` (${first})` : '';
}

export function registerExportCommands(deps: ExportCommandDeps): () => void {
  const { view } = deps;
  const ready = (): boolean => !!view.client && !deps.homeOpen() && !!view.page() && topLevel(view.doc, view.page()!).length > 0;
  const hasSelection = (): boolean => !isEmpty(view.selection());
  const baseName = (): string => safeFileName(view.doc.title || t('Untitled'));

  const jobsFor = (scope: ExportScope): Job[] => {
    const doc = view.doc, page = view.page();
    if (!page) return [];
    if (scope === 'selection' && hasSelection()) return [{ doc: subsetDocument(doc, page.id, view.selection(), 'selection'), name: baseName(), scope: 'selection' }];
    if (scope === 'each') {
      const ids = structures(doc, page);
      const used = new Set<string>();
      return ids.map((id, i) => {
        const f = doc.objects[id];
        let name = safeFileName(isFragment(f) && f.name ? f.name : `${baseName()} ${i + 1}`);
        while (used.has(name.toLowerCase())) name = `${name} ${i + 1}`;
        used.add(name.toLowerCase());
        return { doc: subsetDocument(doc, page.id, [id], 'structure'), name, scope: 'structure' as const };
      });
    }
    return [{ doc: subsetDocument(doc, page.id, null, 'page'), name: baseName(), scope: 'page' }];
  };

  const sizeOf = (scope: ExportScope): { w: number; h: number } | null => {
    const r = view.renderer as unknown as { objectBox?: (id: Id) => { x: number; y: number; w: number; h: number } | null };
    const page = view.page();
    if (!r.objectBox || !page) return null;
    const box = (ids: Id[]): { w: number; h: number } | null => {
      const boxes = ids.map((id) => r.objectBox!(id)).filter((b): b is NonNullable<typeof b> => !!b);
      if (!boxes.length) return null;
      const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
      return { w: Math.max(...boxes.map((b) => b.x + b.w)) - x0, h: Math.max(...boxes.map((b) => b.y + b.h)) - y0 };
    };
    if (scope === 'each') {
      const all = structures(view.doc, page).map((id) => box([id])).filter((b): b is NonNullable<typeof b> => !!b);
      return all.length ? all.reduce((p, q) => (q.w * q.h > p.w * p.h ? q : p)) : null;
    }
    if (scope === 'selection') {
      const s = view.selection();
      return box([...new Set([...fragmentsTouched(s), ...s.objects])]);
    }
    return box(topLevel(view.doc, page));
  };

  async function render(job: Job, choice: ExportChoice): Promise<SaveFileRequest & { warnings: string[] }> {
    const vector = choice.format === 'pdf' || choice.format === 'eps';
    const pic: Picture = await pictureSvg(job.doc, view.client?.derived ?? null, {
      scale: choice.scale / 100, margin: choice.margin, background: choice.background,
      embedSource: choice.embed && !vector, fonts: vector ? 'none' : 'subset', display: deps.display(),
    });
    const name = `${job.name}.${choice.format}`;
    const base = { name, mime: PICTURE_MIME[choice.format], kind: pictureKind(choice.format) };
    if (choice.format === 'svg') return { ...base, data: pic.svg, warnings: pic.warnings };
    if (choice.format === 'png') {
      const data = await picturePng(pic, choice.dpi, choice.background, choice.embed ? job.doc : null);
      return { ...base, data, warnings: pic.warnings };
    }
    const out = await post<{ base64: string; warnings?: string[] }>('/api/pictures/convert', {
      format: choice.format, svg: pic.svg, title: job.doc.title, source: choice.embed ? sourceText(job.doc) : null,
    });
    return { ...base, data: bytesOf(out.base64), warnings: [...pic.warnings, ...(out.warnings ?? [])] };
  }

  async function exportPicture(format?: PictureFormat): Promise<void> {
    const page = view.page();
    if (!ready() || !page) { toast(t('There is nothing on the page to export.')); return; }
    const choice = await askExport({ format, hasSelection: hasSelection(), structures: structures(view.doc, page).length, sizeOf });
    if (!choice) return;
    const jobs = jobsFor(choice.scope);
    if (!jobs.length) { toast(t('There is nothing on the page to export.')); return; }
    const files: SaveFileRequest[] = [];
    const warnings: string[] = [];
    for (const job of jobs) {
      const made = await render(job, choice);
      warnings.push(...made.warnings);
      files.push(made);
    }
    const saved = (await saveFiles(files)).filter((r) => r.saved);
    if (!saved.length) return;
    toast(`${saved.length === 1 ? `${t('Exported')} ${saved[0].name}` : `${t('Exported')} ${saved.length} ${t('files')}`}${noteOf(warnings)}`);
  }

  async function exportChem(format: ChemFormat, ext: string): Promise<void> {
    const c = view.client, page = view.page();
    if (!c || !page || !ready()) { toast(t('There is nothing on the page to export.')); return; }
    const s = view.selection();
    const ids = isEmpty(s) ? [] : [...new Set([...fragmentsTouched(s), ...s.objects])];
    const query = new URLSearchParams({ format, scope: ids.length ? 'selection' : 'page', page: page.id, as: 'json' });
    if (ids.length) query.set('ids', ids.join(','));
    const out = await get<ChemAnswer>(`/api/documents/${encodeURIComponent(c.id)}/export?${query.toString()}`);
    const data = out.binary && out.base64 ? bytesOf(out.base64) : out.text ?? '';
    const name = safeFileName(out.filename || `${baseName()}.${ext}`);
    const done = (await saveFiles([{ name, mime: out.mime || 'text/plain', data, kind: CHEM_KIND[format] }]))[0];
    if (!done?.saved) return;
    const lost = (out.report ?? []).filter((r) => r.severity === 'warn' || r.severity === 'error').map((r) => r.text ?? '');
    toast(`${t('Exported')} ${done.name}${noteOf(lost)}`);
  }

  async function print(): Promise<void> {
    const page = view.page();
    if (!ready() || !page) { toast(t('There is nothing on the page to print.')); return; }
    const sel = hasSelection();
    const doc = subsetDocument(view.doc, page.id, sel ? view.selection() : null, sel ? 'selection' : 'page');
    const fixed = page.size !== 'auto';
    const pic = await pictureSvg(doc, view.client?.derived ?? null, {
      scale: 1, margin: fixed ? 0 : page.margins ?? 36, background: 'white', embedSource: false, fonts: 'subset', crop: !fixed, display: deps.display(),
    });
    await printPicture(pic);
  }

  const failed = (what: () => string) => (e: unknown): void => toast(`${what()}: ${errText(e)}`, 'error');
  const picture = (format?: PictureFormat) => (): void => { void exportPicture(format).catch(failed(() => t('Could not export the picture'))); };
  const chem = (format: ChemFormat, ext: string) => (): void => { void exportChem(format, ext).catch(failed(() => t('Could not export the drawing'))); };
  const describe = (what: string): string => `Opens the Export Picture dialog set to ${what}: the whole page, the selection or each structure, at a chosen scale, margin, resolution (PNG) and background, with the editable drawing kept inside the file; the desktop app asks where to save, a browser downloads.`;

  const defs: CommandDef[] = [
    { id: 'export-picture', label: () => t('Export Picture...'), group: 'File', icon: 'fileImage', description: describe('the last used format'), when: NEED_DRAWING, enabled: ready, run: picture() },
    { id: 'export-png', label: () => t('Export as PNG...'), group: 'File', icon: 'fileImage', description: describe('PNG (300 dpi by default, transparent or white)'), when: NEED_DRAWING, enabled: ready, run: picture('png') },
    { id: 'export-svg', label: () => t('Export as SVG...'), group: 'File', description: describe('SVG with the label fonts embedded'), when: NEED_DRAWING, enabled: ready, run: picture('svg') },
    { id: 'export-pdf', label: () => t('Export as PDF...'), group: 'File', icon: 'filePdf', description: describe('PDF'), when: NEED_DRAWING, enabled: ready, run: picture('pdf') },
    { id: 'export-eps', label: () => t('Export as EPS...'), group: 'File', description: describe('EPS'), when: NEED_DRAWING, enabled: ready, run: picture('eps') },
    { id: 'export-cdxml', label: () => t('Export as CDXML...'), group: 'File', description: 'Saves the selection, or the whole page, as a CDXML file and reports what the format cannot keep.', when: NEED_DRAWING, enabled: ready, run: chem('cdxml', 'cdxml') },
    { id: 'export-mol', label: () => t('Export as Molfile...'), group: 'File', description: 'Saves the selected structures, or every structure on the page, as an MDL molfile (V3000 when V2000 cannot hold them) and reports what the format cannot keep.', when: NEED_DRAWING, enabled: ready, run: chem('molfile', 'mol') },
    { id: 'export-smiles', label: () => t('Export as SMILES...'), group: 'File', description: 'Saves the selected structures, or every structure on the page, as a SMILES file.', when: NEED_DRAWING, enabled: ready, run: chem('smiles', 'smi') },
    { id: 'print', label: () => t('Print...'), group: 'File', keys: ['Mod+P'], description: 'Prints the page, or only the selection in its place on the page, at real size on paper the size of the page; the dark page view never prints.', when: NEED_DRAWING, enabled: ready, run: () => { void print().catch(failed(() => t('Could not print'))); } },
  ];
  return commands.register(...defs);
}
