import '../styles/pages.css';
import { A4, LETTER, type Page, type PageSize } from '../engine/model';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, q, setDisabled, setHidden, setText, setValue } from './dom';

export const POSTER_TILES_MAX = 20;
export const SIDE_MAX = 5000;
export const SIDE_MIN = 36;

export interface PageSetupRequest { page: Page; pages: number; defaultPaper: { w: number; h: number } }
export interface PageSetupAnswer { scope: 'page' | 'all'; size: PageSize; margins: number; header: string; footer: string; name: string }

type Mode = 'page' | 'poster' | 'auto';

const PAPERS: Array<{ id: string; label: string; w: number; h: number }> = [
  { id: 'letter', label: 'US Letter', w: LETTER.w, h: LETTER.h },
  { id: 'a4', label: 'A4', w: A4.w, h: A4.h },
  { id: 'a5', label: 'A5', w: 419.53, h: 595.28 },
  { id: 'a3', label: 'A3', w: 841.89, h: 1190.55 },
  { id: 'legal', label: 'US Legal', w: 612, h: 1008 },
  { id: 'tabloid', label: 'Tabloid', w: 792, h: 1224 },
];

const fmt = (v: number): string => String(Math.round(v * 100) / 100);
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.6;

class PageSetupDialog extends Dialog {
  private readonly scope: HTMLSelectElement;
  private readonly mode: HTMLSelectElement;
  private readonly paper: HTMLSelectElement;
  private readonly orient: HTMLSelectElement;
  private readonly w: HTMLInputElement;
  private readonly h: HTMLInputElement;
  private readonly across: HTMLInputElement;
  private readonly down: HTMLInputElement;
  private readonly margins: HTMLInputElement;
  private readonly header: HTMLInputElement;
  private readonly footer: HTMLInputElement;
  private readonly name: HTMLInputElement;
  private readonly rows: Record<'paper' | 'orient' | 'size' | 'poster', HTMLElement>;
  private readonly result: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private resolve: ((v: PageSetupAnswer | null) => void) | null = null;

  constructor() {
    super(t('Page Setup'), 480);
    const box = el(`<div class="fc-pagesetup">
<div class="fc-pagesetup-row"><span>${t('Apply to')}</span><select class="fc-input" data-k="scope"><option value="page">${t('This page')}</option><option value="all">${t('All pages')}</option></select></div>
<div class="fc-pagesetup-row"><span>${t('Page name')}</span><input class="fc-input" data-k="name" type="text" spellcheck="false"></div>
<div class="fc-pagesetup-row"><span>${t('Layout')}</span><select class="fc-input" data-k="mode"><option value="page">${t('Fixed page')}</option><option value="poster">${t('Poster (several pages)')}</option><option value="auto">${t('Auto-grow canvas')}</option></select></div>
<div class="fc-pagesetup-row" data-row="paper"><span>${t('Paper')}</span><select class="fc-input" data-k="paper">${PAPERS.map((p) => `<option value="${p.id}">${t(p.label)}</option>`).join('')}<option value="custom">${t('Custom')}</option></select></div>
<div class="fc-pagesetup-row" data-row="orient"><span>${t('Orientation')}</span><select class="fc-input" data-k="orient"><option value="portrait">${t('Portrait')}</option><option value="landscape">${t('Landscape')}</option></select></div>
<div class="fc-pagesetup-row" data-row="poster"><span>${t('Pages across, down')}</span><span class="fc-pagesetup-pair"><input class="fc-input" data-k="across" type="number" min="1" max="${POSTER_TILES_MAX}" step="1" aria-label="${t('Pages across')}"><input class="fc-input" data-k="down" type="number" min="1" max="${POSTER_TILES_MAX}" step="1" aria-label="${t('Pages down')}"></span></div>
<div class="fc-pagesetup-row" data-row="size"><span>${t('Width, height (pt)')}</span><span class="fc-pagesetup-pair"><input class="fc-input" data-k="w" type="number" min="${SIDE_MIN}" max="${SIDE_MAX}" step="any" aria-label="${t('Width')}"><input class="fc-input" data-k="h" type="number" min="${SIDE_MIN}" max="${SIDE_MAX}" step="any" aria-label="${t('Height')}"></span></div>
<p class="fc-pagesetup-note" data-k="result"></p>
<div class="fc-pagesetup-row"><span>${t('Margins (pt)')}</span><input class="fc-input" data-k="margins" type="number" min="0" max="288" step="any"></div>
<div class="fc-pagesetup-row"><span>${t('Header')}</span><input class="fc-input" data-k="header" type="text" spellcheck="false"></div>
<div class="fc-pagesetup-row"><span>${t('Footer')}</span><input class="fc-input" data-k="footer" type="text" spellcheck="false"></div>
<p class="fc-pagesetup-note">${t('Header and footer fields: {page}, {pages}, {file} and {date}.')}</p>
</div>`);
    const k = <T extends HTMLElement>(key: string): T => q<T>(box, `[data-k="${key}"]`);
    this.scope = k('scope');
    this.mode = k('mode');
    this.paper = k('paper');
    this.orient = k('orient');
    this.w = k('w');
    this.h = k('h');
    this.across = k('across');
    this.down = k('down');
    this.margins = k('margins');
    this.header = k('header');
    this.footer = k('footer');
    this.name = k('name');
    this.result = k('result');
    const row = (r: string): HTMLElement => q(box, `[data-row="${r}"]`);
    this.rows = { paper: row('paper'), orient: row('orient'), size: row('size'), poster: row('poster') };
    this.body.appendChild(box);
    for (const s of [this.mode, this.paper, this.orient]) s.addEventListener('change', () => this.fromPaper());
    for (const i of [this.across, this.down]) i.addEventListener('input', () => this.fromPaper());
    for (const i of [this.w, this.h]) i.addEventListener('input', () => this.fromSize());
    this.margins.addEventListener('input', () => this.sync());
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing && e.target instanceof HTMLInputElement) { e.preventDefault(); if (!this.ok.disabled) this.ok.click(); }
    });
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Apply'), 'primary', () => this.finish(this.answer()));
    this.onClose = () => this.finish(null);
  }

  ask(req: PageSetupRequest): Promise<PageSetupAnswer | null> {
    this.resolve?.(null);
    const p = req.page;
    setValue(this.scope, 'page');
    setDisabled(this.scope, req.pages < 2);
    setValue(this.name, p.name ?? '');
    setValue(this.margins, fmt(p.margins ?? 36));
    setValue(this.header, p.header ?? '');
    setValue(this.footer, p.footer ?? '');
    setValue(this.across, '1');
    setValue(this.down, '1');
    if (p.size === 'auto') {
      setValue(this.mode, 'auto');
      this.setPaper(req.defaultPaper.w, req.defaultPaper.h);
    } else {
      setValue(this.mode, 'page');
      this.setPaper(p.size.w, p.size.h);
      const base = this.base();
      if (base && (p.size.w > base.w + 1 || p.size.h > base.h + 1)) {
        const nx = Math.round(p.size.w / base.w), ny = Math.round(p.size.h / base.h);
        if (nx >= 1 && ny >= 1 && near(nx * base.w, p.size.w) && near(ny * base.h, p.size.h)) {
          setValue(this.mode, 'poster');
          setValue(this.across, String(nx));
          setValue(this.down, String(ny));
        }
      }
    }
    this.sync();
    this.open(this.mode);
    return new Promise((r) => { this.resolve = r; });
  }

  private setPaper(w: number, h: number): void {
    const land = w > h;
    const lo = Math.min(w, h), hi = Math.max(w, h);
    const found = PAPERS.find((p) => near(p.w, lo) && near(p.h, hi));
    setValue(this.paper, found ? found.id : 'custom');
    setValue(this.orient, land ? 'landscape' : 'portrait');
    setValue(this.w, fmt(w));
    setValue(this.h, fmt(h));
  }

  private base(): { w: number; h: number } | null {
    const paper = PAPERS.find((p) => p.id === this.paper.value);
    if (!paper) return null;
    return this.orient.value === 'landscape' ? { w: paper.h, h: paper.w } : { w: paper.w, h: paper.h };
  }

  private tiles(input: HTMLInputElement): number {
    const n = Math.round(Number(input.value));
    return Number.isFinite(n) ? Math.min(POSTER_TILES_MAX, Math.max(1, n)) : 1;
  }

  private fromPaper(): void {
    const base = this.base();
    if (base) {
      const poster = this.mode.value === 'poster';
      const nx = poster ? this.tiles(this.across) : 1, ny = poster ? this.tiles(this.down) : 1;
      setValue(this.w, fmt(Math.min(SIDE_MAX, base.w * nx)));
      setValue(this.h, fmt(Math.min(SIDE_MAX, base.h * ny)));
    }
    this.sync();
  }

  private fromSize(): void {
    const w = Number(this.w.value), h = Number(this.h.value);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 && this.mode.value !== 'poster') {
      const lo = Math.min(w, h), hi = Math.max(w, h);
      const found = PAPERS.find((p) => near(p.w, lo) && near(p.h, hi));
      setValue(this.paper, found ? found.id : 'custom');
      setValue(this.orient, w > h ? 'landscape' : 'portrait');
    }
    this.sync();
  }

  private size(): { w: number; h: number } | null {
    const w = Number(this.w.value), h = Number(this.h.value);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < SIDE_MIN || h < SIDE_MIN || w > SIDE_MAX || h > SIDE_MAX) return null;
    return { w, h };
  }

  private sync(): void {
    const mode = this.mode.value as Mode;
    setHidden(this.rows.paper, mode === 'auto');
    setHidden(this.rows.orient, mode === 'auto' || this.paper.value === 'custom');
    setHidden(this.rows.size, mode === 'auto');
    setHidden(this.rows.poster, mode !== 'poster' || this.paper.value === 'custom');
    const s = this.size();
    const capped = mode === 'poster' && !!this.base() && (this.base()!.w * this.tiles(this.across) > SIDE_MAX || this.base()!.h * this.tiles(this.down) > SIDE_MAX);
    let note = '';
    if (mode === 'auto') note = t('The page grows to the drawing plus the margin on every side. Objects never move.');
    else if (!s) note = t(`Width and height go from ${SIDE_MIN} to ${SIDE_MAX} pt.`);
    else if (capped) note = t(`The poster is held at ${SIDE_MAX} pt on its longest side.`);
    else note = t(`${fmt(s.w)} x ${fmt(s.h)} pt (${fmt(s.w / 72 * 25.4)} x ${fmt(s.h / 72 * 25.4)} mm)`);
    setText(this.result, note);
    const m = Number(this.margins.value);
    setDisabled(this.ok, (mode !== 'auto' && !s) || !Number.isFinite(m) || m < 0 || m > 288);
  }

  private answer(): PageSetupAnswer | null {
    const mode = this.mode.value as Mode;
    const s = this.size();
    if (mode !== 'auto' && !s) return null;
    return {
      scope: this.scope.value === 'all' ? 'all' : 'page',
      size: mode === 'auto' ? 'auto' : s!,
      margins: Number(this.margins.value),
      header: this.header.value.trim(),
      footer: this.footer.value.trim(),
      name: this.name.value.trim(),
    };
  }

  private finish(v: PageSetupAnswer | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: PageSetupDialog | null = null;

export function askPageSetup(req: PageSetupRequest): Promise<PageSetupAnswer | null> {
  dialog ??= new PageSetupDialog();
  return dialog.ask(req);
}
