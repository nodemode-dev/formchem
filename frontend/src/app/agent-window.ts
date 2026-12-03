import { fragmentsTouched } from '../canvas/selection';
import type { RenderDisplay } from '../canvas/types';
import type { CanvasView } from '../canvas/view';
import type { Derived, FormChemDocument, Id } from '../engine/model';
import { session } from '../engine/session';
import type { ToolResult } from '../extensions/host';
import { subsetDocument } from './embedded-source';
import { pictureSvg, pngSize, type Picture, type PictureOptions } from './picture';
import { toBase64 } from './save-file';
import { addWindowTool } from './window-tools';

export interface AgentWindowDeps {
  view: CanvasView;
  display(): RenderDisplay;
  hideHome(): void;
}

const DEFAULT_DPI = 144;
const DPI_RANGE: [number, number] = [18, 1200];
const MARGIN = 6;
const SECOND_PAINT_MS = 30;

const ok = (text: string, data: Record<string, unknown>): ToolResult => ({ content: [{ type: 'text', text }], structuredContent: data });
const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });
const positive = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function selected(view: CanvasView): { doc: Id | null; page: Id | null; ids: Id[]; atoms: string[]; bonds: string[] } {
  const s = view.selection();
  return {
    doc: view.client?.id ?? null,
    page: view.page()?.id ?? null,
    ids: [...new Set([...fragmentsTouched(s), ...s.objects])],
    atoms: [...s.atoms],
    bonds: [...s.bonds],
  };
}

async function rasterise(pic: Picture, dpi: number, white: boolean): Promise<{ data: Uint8Array; w: number; h: number }> {
  const { w, h } = pngSize(pic, dpi);
  const url = URL.createObjectURL(new Blob([pic.svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('the window cannot draw pictures');
    const paint = (): void => {
      ctx.clearRect(0, 0, w, h);
      if (white) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
      ctx.drawImage(img, 0, 0, w, h);
    };
    paint();
    await new Promise((r) => window.setTimeout(r, SECOND_PAINT_MS));
    paint();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('the window could not encode the PNG');
    return { data: new Uint8Array(await blob.arrayBuffer()), w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function render(deps: AgentWindowDeps, args: Record<string, unknown>): Promise<ToolResult> {
  const doc = args.doc as FormChemDocument | undefined;
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.pages) || !doc.objects) return fail('The engine sent no drawing to render.');
  const derived = (args.derived && typeof args.derived === 'object' ? args.derived : null) as Derived | null;
  const pageId = typeof args.page === 'string' ? args.page : doc.pages[0]?.id;
  if (!pageId) return fail('The drawing has no page to render.');
  let pick: Id[] | null = Array.isArray(args.ids) ? args.ids.filter((x): x is Id => typeof x === 'string' && !!doc.objects[x]) : null;
  if (args.selection === true) {
    const s = selected(deps.view);
    if (s.doc !== doc.id) return fail(`The drawing ${doc.id} is not the one shown in the FormChem window, so it has no selection there. Give ids, or scope page.`);
    if (!s.ids.length) return fail('Nothing is selected in the FormChem window. Ask the person to select what to render, or give ids.');
    pick = s.ids;
  }
  if (pick && !pick.length) pick = null;
  const sub = subsetDocument(doc, pageId, pick, pick ? 'selection' : 'page');
  const fmt = args.format === 'svg' ? 'svg' : 'png';
  const white = args.background !== 'transparent';
  const base: Omit<PictureOptions, 'scale'> = {
    margin: positive(args.margin) ?? MARGIN, background: white ? 'white' : 'transparent', embedSource: false, fonts: 'subset', display: deps.display(),
  };
  let pic: Picture;
  try {
    pic = await pictureSvg(sub, derived, { scale: 1, ...base });
  } catch (e) {
    return fail(`The window could not draw it: ${errText(e)}.`);
  }
  const width = positive(args.width), height = positive(args.height);
  const fit = Math.min(width ? width / pic.width : Infinity, height ? height / pic.height : Infinity);
  const drawn = sub.pages[0]?.order ?? [];
  if (fmt === 'svg') {
    if (Number.isFinite(fit)) pic = await pictureSvg(sub, derived, { scale: fit, ...base });
    return ok(`Drew ${drawn.length} object${drawn.length === 1 ? '' : 's'} as SVG in the window.`,
      { format: 'svg', svg: pic.svg, width: Math.round(pic.width), height: Math.round(pic.height), warnings: pic.warnings, ids: drawn });
  }
  const asked = positive(args.dpi);
  let dpi = asked ?? DEFAULT_DPI;
  if (Number.isFinite(fit)) dpi = asked ? Math.min(asked, 72 * fit) : 72 * fit;
  dpi = Math.min(DPI_RANGE[1], Math.max(DPI_RANGE[0], dpi));
  try {
    const png = await rasterise(pic, dpi, white);
    return ok(`Drew ${drawn.length} object${drawn.length === 1 ? '' : 's'} as a ${png.w} x ${png.h} PNG in the window.`,
      { format: 'png', base64: toBase64(png.data), width: png.w, height: png.h, dpi: Math.round(dpi), warnings: pic.warnings, ids: drawn });
  } catch (e) {
    return fail(`The window could not make the PNG: ${errText(e)}.`);
  }
}

async function show(deps: AgentWindowDeps, args: Record<string, unknown>): Promise<ToolResult> {
  const id = typeof args.doc === 'string' ? args.doc : '';
  if (!id) return fail('Give doc, the drawing to show.');
  const had = !!session.get(id);
  try {
    const c = await session.attach(id);
    if (!had || args.focus === true) {
      deps.hideHome();
      session.activate(c.id);
    }
  } catch (e) {
    return fail(`The window could not open the drawing ${id}: ${errText(e)}.`);
  }
  return ok(had ? `The drawing ${id} was already open in the window.` : `Opened the drawing ${id} in the window.`, { doc: id, opened: !had, active: session.active?.id === id });
}

export function registerAgentWindow(deps: AgentWindowDeps): () => void {
  const offs = [
    addWindowTool('render', (args) => render(deps, args)),
    addWindowTool('selection', async () => { const s = selected(deps.view); return ok(`${s.ids.length} object${s.ids.length === 1 ? '' : 's'} selected.`, s); }),
    addWindowTool('show', (args) => show(deps, args)),
  ];
  return () => { for (const off of offs) off(); };
}
