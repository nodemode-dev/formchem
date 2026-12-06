import { t } from '../i18n';
import { Dialog, segOn, segSet } from '../ui/dialogs';
import { el, inTauri, q, setChecked, setDisabled, setText } from '../ui/dom';
import type { Picture } from './picture';

const HOST_CLASS = 'fc-print-host';
const PAGE_STYLE_ID = 'fc-print-page';
const SVG_NS = 'http://www.w3.org/2000/svg';
const KEY = 'formchem.print';
const OVERLAP = 10;
const SHEET_MARGIN = 18;
const MARK = 12;
const MARK_GAP = 4;
const MAX_SHEETS = 64;
const PREVIEW_W = 460;
const PREVIEW_H = 220;
const SCALE_MIN = 5;
const SCALE_MAX = 2000;

export type Paper = 'page' | 'letter' | 'a4';
export type ScaleMode = 'fit' | 'actual' | 'custom';
export interface PrintChoice { paper: Paper; scaleMode: ScaleMode; scale: number; tile: boolean; cropMarks: boolean }
export interface Sheet { x: number; y: number }
export interface PrintLayout { paperW: number; paperH: number; margin: number; scale: number; drawW: number; drawH: number; cols: number; rows: number; sheets: Sheet[]; overflow: boolean; offsetX: number; offsetY: number; clamped: boolean }

const PAPERS: Record<Exclude<Paper, 'page'>, [number, number]> = { letter: [612, 792], a4: [595.276, 841.89] };
const DEFAULTS: PrintChoice = { paper: 'page', scaleMode: 'actual', scale: 100, tile: false, cropMarks: false };

let host: HTMLDivElement | null = null;
let pageStyle: HTMLStyleElement | null = null;
let url = '';

const pt = (v: number): string => `${Math.round(v * 1000) / 1000}pt`;
const r1 = (v: number): string => String(Math.round(v * 10) / 10);

function remembered(): PrintChoice {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PrintChoice>;
    return {
      paper: raw.paper === 'letter' || raw.paper === 'a4' ? raw.paper : 'page',
      scaleMode: raw.scaleMode === 'fit' || raw.scaleMode === 'custom' ? raw.scaleMode : 'actual',
      scale: Number.isFinite(raw.scale) && raw.scale! >= SCALE_MIN && raw.scale! <= SCALE_MAX ? raw.scale! : 100,
      tile: raw.tile === true,
      cropMarks: raw.cropMarks === true,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function printLayout(w: number, h: number, c: PrintChoice): PrintLayout {
  let paperW = w, paperH = h, margin = 0;
  if (c.paper !== 'page') {
    const [a, b] = PAPERS[c.paper];
    [paperW, paperH] = w > h ? [b, a] : [a, b];
    margin = SHEET_MARGIN;
  }
  const areaW = paperW - 2 * margin, areaH = paperH - 2 * margin;
  const scale = c.scaleMode === 'fit' ? Math.min(areaW / w, areaH / h) : c.scaleMode === 'custom' ? c.scale / 100 : 1;
  const drawW = w * scale, drawH = h * scale;
  const fits = drawW <= areaW + 0.01 && drawH <= areaH + 0.01;
  if (fits || !c.tile) {
    const offsetX = fits ? margin + (areaW - drawW) / 2 : margin;
    const offsetY = fits ? margin + (areaH - drawH) / 2 : margin;
    return { paperW, paperH, margin, scale, drawW, drawH, cols: 1, rows: 1, sheets: [{ x: 0, y: 0 }], overflow: !fits, offsetX, offsetY, clamped: false };
  }
  const stepW = areaW - OVERLAP, stepH = areaH - OVERLAP;
  let cols = Math.max(1, Math.ceil((drawW - OVERLAP) / stepW));
  let rows = Math.max(1, Math.ceil((drawH - OVERLAP) / stepH));
  const clamped = cols * rows > MAX_SHEETS;
  if (clamped) { cols = Math.min(cols, 8); rows = Math.min(rows, 8); }
  const sheets: Sheet[] = [];
  for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) sheets.push({ x: col * stepW, y: r * stepH });
  return { paperW, paperH, margin, scale, drawW, drawH, cols, rows, sheets, overflow: clamped, offsetX: margin, offsetY: margin, clamped };
}

function marks(paperW: number, paperH: number, margin: number): string {
  const m = Math.max(margin, MARK + MARK_GAP);
  const x0 = m, y0 = m, x1 = paperW - m, y1 = paperH - m;
  const seg = (ax: number, ay: number, bx: number, by: number): string => `<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}"/>`;
  const lines = [
    seg(x0 - MARK_GAP - MARK, y0, x0 - MARK_GAP, y0), seg(x0, y0 - MARK_GAP - MARK, x0, y0 - MARK_GAP),
    seg(x1 + MARK_GAP, y0, x1 + MARK_GAP + MARK, y0), seg(x1, y0 - MARK_GAP - MARK, x1, y0 - MARK_GAP),
    seg(x0 - MARK_GAP - MARK, y1, x0 - MARK_GAP, y1), seg(x0, y1 + MARK_GAP, x0, y1 + MARK_GAP + MARK),
    seg(x1 + MARK_GAP, y1, x1 + MARK_GAP + MARK, y1), seg(x1, y1 + MARK_GAP, x1, y1 + MARK_GAP + MARK),
  ];
  return `<svg xmlns="${SVG_NS}" width="${pt(paperW)}" height="${pt(paperH)}" viewBox="0 0 ${paperW} ${paperH}" style="position:absolute;left:0;top:0" stroke="#000" stroke-width="0.5" fill="none">${lines.join('')}</svg>`;
}

function ensureHost(): { host: HTMLDivElement; style: HTMLStyleElement } {
  if (!host || !host.isConnected) {
    host = document.createElement('div');
    host.className = HOST_CLASS;
    host.setAttribute('aria-hidden', 'true');
    document.body.appendChild(host);
  }
  if (!pageStyle || !pageStyle.isConnected) {
    pageStyle = document.createElement('style');
    pageStyle.id = PAGE_STYLE_ID;
    pageStyle.media = 'print';
    document.head.appendChild(pageStyle);
  }
  return { host, style: pageStyle };
}

async function send(pic: Picture, c: PrintChoice): Promise<void> {
  const parts = ensureHost();
  const next = URL.createObjectURL(new Blob([pic.svg], { type: 'image/svg+xml' }));
  const lay = printLayout(pic.width, pic.height, c);
  const sheets = document.createDocumentFragment();
  const decoding: Promise<void>[] = [];
  lay.sheets.forEach((s, i) => {
    const sheet = document.createElement('div');
    sheet.style.cssText = `position:relative;overflow:hidden;width:${pt(lay.paperW)};height:${pt(lay.paperH)};${i < lay.sheets.length - 1 ? 'break-after:page;' : ''}`;
    const clip = document.createElement('div');
    const areaW = lay.paperW - 2 * lay.margin, areaH = lay.paperH - 2 * lay.margin;
    const tiled = lay.sheets.length > 1;
    clip.style.cssText = tiled ? `position:absolute;overflow:hidden;left:${pt(lay.margin)};top:${pt(lay.margin)};width:${pt(areaW)};height:${pt(areaH)}` : 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden';
    const img = document.createElement('img');
    img.alt = '';
    img.src = next;
    img.style.cssText = `position:absolute;left:${pt(tiled ? -s.x : lay.offsetX)};top:${pt(tiled ? -s.y : lay.offsetY)};width:${pt(lay.drawW)};height:${pt(lay.drawH)}`;
    clip.appendChild(img);
    sheet.appendChild(clip);
    if (c.cropMarks || tiled) sheet.insertAdjacentHTML('beforeend', marks(lay.paperW, lay.paperH, lay.margin));
    sheets.appendChild(sheet);
    decoding.push(img.decode().catch(() => undefined));
  });
  parts.host.replaceChildren(sheets);
  if (url) URL.revokeObjectURL(url);
  url = next;
  await Promise.all(decoding);
  parts.style.textContent = `@page { size: ${pt(lay.paperW)} ${pt(lay.paperH)}; margin: 0; }`;
  if (inTauri()) {
    const [{ invoke }, { getCurrentWindow }] = await Promise.all([import('@tauri-apps/api/core'), import('@tauri-apps/api/window')]);
    await invoke('print_window', { label: getCurrentWindow().label });
    return;
  }
  window.print();
}

class PrintDialog extends Dialog {
  private readonly paper: HTMLElement;
  private readonly mode: HTMLElement;
  private readonly scale: HTMLInputElement;
  private readonly tile: HTMLInputElement;
  private readonly crop: HTMLInputElement;
  private readonly svg: SVGSVGElement;
  private readonly sheetsG: SVGGElement;
  private readonly image: SVGImageElement;
  private readonly summary: HTMLElement;
  private readonly flag: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private choice: PrintChoice = { ...DEFAULTS };
  private pic: Picture | null = null;
  private previewUrl = '';
  private resolve: ((c: PrintChoice | null) => void) | null = null;

  constructor() {
    super(t('Print'), 520);
    const seg = (items: [string, string][]): HTMLElement => {
      const s = el('<div class="fc-seg" role="group"></div>');
      for (const [v, label] of items) {
        const b = el<HTMLButtonElement>(`<button type="button" data-v="${v}" aria-pressed="false"></button>`);
        b.textContent = label;
        s.appendChild(b);
      }
      return s;
    };
    this.paper = seg([['page', t('Drawing page')], ['letter', t('Letter')], ['a4', 'A4']]);
    this.field(t('Paper'), this.paper);
    this.mode = seg([['fit', t('Fit to paper')], ['actual', '100%'], ['custom', t('Custom')]]);
    const scaleBox = el(`<span class="fc-scale-num"><input class="fc-input" type="number" inputmode="decimal" min="${SCALE_MIN}" max="${SCALE_MAX}" step="any"><span class="fc-scale-unit">%</span></span>`);
    this.scale = q<HTMLInputElement>(scaleBox, 'input');
    this.scale.style.width = '64px';
    const scaleRow = el('<span style="display:flex;gap:8px;align-items:center"></span>');
    scaleRow.appendChild(this.mode);
    scaleRow.appendChild(scaleBox);
    this.field(t('Scale'), scaleRow);
    const check = (label: string): HTMLInputElement => {
      const input = el<HTMLInputElement>('<input type="checkbox">');
      const box = el('<label class="fc-check"></label>');
      box.appendChild(input);
      box.appendChild(document.createTextNode(label));
      this.body.appendChild(box);
      return input;
    };
    this.tile = check(t('Tile a large drawing across sheets with a 10 pt overlap'));
    this.crop = check(t('Crop marks'));
    const frame = el(`<div class="fc-print-preview" style="width:${PREVIEW_W}px;height:${PREVIEW_H}px;margin-top:8px;border-radius:6px;background:var(--fc-surface-2, rgba(127,127,127,0.12))"></div>`);
    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('width', String(PREVIEW_W));
    this.svg.setAttribute('height', String(PREVIEW_H));
    this.sheetsG = document.createElementNS(SVG_NS, 'g');
    this.image = document.createElementNS(SVG_NS, 'image');
    this.image.setAttribute('preserveAspectRatio', 'none');
    this.svg.appendChild(this.sheetsG);
    this.svg.appendChild(this.image);
    frame.appendChild(this.svg);
    this.body.appendChild(frame);
    this.summary = el('<p class="fc-note" style="height:2.8em;margin:4px 0 0;overflow:hidden"></p>');
    this.flag = el('<p class="fc-note fc-note-warn" style="height:2.8em;margin:0;overflow:hidden"></p>');
    this.body.appendChild(this.summary);
    this.body.appendChild(this.flag);

    segOn(this.paper, (v) => { this.choice.paper = v as Paper; this.sync(); });
    segOn(this.mode, (v) => { this.choice.scaleMode = v as ScaleMode; this.sync(); });
    this.scale.addEventListener('input', () => { const n = Number.parseFloat(this.scale.value); if (Number.isFinite(n) && n >= SCALE_MIN && n <= SCALE_MAX) { this.choice.scale = n; this.choice.scaleMode = 'custom'; } this.sync(); });
    this.tile.addEventListener('change', () => { this.choice.tile = this.tile.checked; this.sync(); });
    this.crop.addEventListener('change', () => { this.choice.cropMarks = this.crop.checked; this.sync(); });
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Print'), 'primary', () => this.finish({ ...this.choice }));
    this.onClose = () => this.finish(null);
  }

  ask(pic: Picture): Promise<PrintChoice | null> {
    this.resolve?.(null);
    this.pic = pic;
    this.choice = remembered();
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl);
    this.previewUrl = URL.createObjectURL(new Blob([pic.svg], { type: 'image/svg+xml' }));
    this.image.setAttribute('href', this.previewUrl);
    this.scale.value = r1(this.choice.scale);
    setChecked(this.tile, this.choice.tile);
    setChecked(this.crop, this.choice.cropMarks);
    this.sync();
    this.open(this.ok);
    return new Promise((r) => { this.resolve = r; });
  }

  private sync(): void {
    const pic = this.pic;
    if (!pic) return;
    segSet(this.paper, this.choice.paper);
    segSet(this.mode, this.choice.scaleMode);
    const lay = printLayout(pic.width, pic.height, this.choice);
    if (this.choice.scaleMode !== 'custom' && document.activeElement !== this.scale) this.scale.value = r1(lay.scale * 100);
    const fitsOne = lay.drawW <= lay.paperW - 2 * lay.margin + 0.01 && lay.drawH <= lay.paperH - 2 * lay.margin + 0.01;
    setDisabled(this.tile, fitsOne);
    const tiled = lay.sheets.length > 1;
    const extentW = tiled ? lay.sheets[lay.sheets.length - 1].x + lay.paperW : lay.paperW;
    const extentH = tiled ? lay.sheets[lay.sheets.length - 1].y + lay.paperH : lay.paperH;
    const pad = 8;
    const k = Math.min((PREVIEW_W - 2 * pad) / extentW, (PREVIEW_H - 2 * pad) / extentH);
    const ox = (PREVIEW_W - extentW * k) / 2, oy = (PREVIEW_H - extentH * k) / 2;
    const rects = Array.from(this.sheetsG.children) as SVGRectElement[];
    lay.sheets.forEach((s, i) => {
      let rect = rects[i];
      if (!rect) {
        rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('fill', '#ffffff');
        rect.setAttribute('stroke', 'currentColor');
        rect.setAttribute('stroke-opacity', '0.5');
        rect.setAttribute('stroke-width', '1');
        this.sheetsG.appendChild(rect);
      }
      const set = (n: string, v: number): void => { const s2 = String(Math.round(v * 10) / 10); if (rect.getAttribute(n) !== s2) rect.setAttribute(n, s2); };
      set('x', ox + s.x * k);
      set('y', oy + s.y * k);
      set('width', lay.paperW * k);
      set('height', lay.paperH * k);
      if (rect.style.display) rect.style.display = '';
    });
    for (let i = lay.sheets.length; i < rects.length; i++) if (rects[i].style.display !== 'none') rects[i].style.display = 'none';
    const ix = tiled ? lay.margin : lay.offsetX, iy = tiled ? lay.margin : lay.offsetY;
    const put = (n: string, v: number): void => { const s2 = String(Math.round(v * 10) / 10); if (this.image.getAttribute(n) !== s2) this.image.setAttribute(n, s2); };
    put('x', ox + ix * k);
    put('y', oy + iy * k);
    put('width', lay.drawW * k);
    put('height', lay.drawH * k);
    const size = `${r1(lay.paperW)} x ${r1(lay.paperH)} pt`;
    const count = lay.sheets.length;
    setText(this.summary, count === 1
      ? t(`One sheet of ${size} at ${r1(lay.scale * 100)}%.`)
      : t(`${count} sheets of ${size} (${lay.cols} across, ${lay.rows} down) at ${r1(lay.scale * 100)}%, overlapping by 10 pt.`));
    setText(this.flag, lay.clamped
      ? t(`Tiling stops at 64 sheets; part of the drawing outside them will not print.`)
      : lay.overflow ? t('The drawing is larger than the printable area; part of it will not print. Fit it to the paper or tile it across sheets.') : '');
  }

  private finish(v: PrintChoice | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { void 0; } }
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: PrintDialog | null = null;

export async function printPicture(pic: Picture): Promise<void> {
  dialog ??= new PrintDialog();
  const choice = await dialog.ask(pic);
  if (!choice) return;
  await send(pic, choice);
}
