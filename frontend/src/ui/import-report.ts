import { t } from '../i18n';
import { el, overlayRoot, patchList, q, setClass, setHidden, setText, setTitle } from './dom';
import { icon } from './icons';
import { toast } from './toast';

export type ReportSeverity = 'info' | 'warn' | 'error';

export interface ReportItem {
  code: string;
  count: number;
  text: string;
  severity: ReportSeverity;
  atoms?: string[];
  bonds?: string[];
  objects?: string[];
}

export interface ImportedMeta { name?: string; format?: string; report?: unknown }

const ORDER: Record<ReportSeverity, number> = { error: 0, warn: 1, info: 2 };
const ICONS: Record<ReportSeverity, string> = { error: 'error', warn: 'warning', info: 'info' };

function clean(raw: unknown): ReportItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ReportItem[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (typeof o.code !== 'string' || typeof o.text !== 'string') continue;
    const sev = o.severity === 'error' || o.severity === 'info' ? o.severity : 'warn';
    out.push({ code: o.code, text: o.text, count: typeof o.count === 'number' ? o.count : 1, severity: sev });
  }
  return out.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}

class ReportPanel {
  readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly note: HTMLElement;
  private readonly list: HTMLElement;
  private readonly counts: Record<ReportSeverity, HTMLElement>;

  constructor() {
    this.root = el(`<section class="fc-popover fc-check-panel fc-import-report" role="dialog" aria-modal="false" hidden tabindex="-1">
<header class="fc-check-head"><span class="fc-check-title"></span>
<span class="fc-check-counts"><span class="fc-check-count is-error">${icon('error', 12)}<b>0</b></span><span class="fc-check-count is-warning">${icon('warning', 12)}<b>0</b></span><span class="fc-check-count is-info">${icon('info', 12)}<b>0</b></span></span>
<span></span><button class="fc-icon-btn is-sm" type="button" data-act="close">${icon('close', 14)}</button></header>
<p class="fc-check-scope fc-note"></p>
<div class="fc-check-items" role="list"></div>
<p class="fc-check-status fc-note"></p>
</section>`);
    this.title = q(this.root, '.fc-check-title');
    this.note = q(this.root, '.fc-check-scope');
    this.list = q(this.root, '.fc-check-items');
    setText(q(this.root, '.fc-check-status'), t('Nothing was changed in the file on disk. Save the drawing to keep it as a FormChem file.'));
    const close = q<HTMLButtonElement>(this.root, '[data-act="close"]');
    setTitle(close, t('Close'));
    close.setAttribute('aria-label', t('Close'));
    close.addEventListener('click', () => this.close());
    this.counts = {
      error: q(this.root, '.fc-check-count.is-error b'),
      warn: q(this.root, '.fc-check-count.is-warning b'),
      info: q(this.root, '.fc-check-count.is-info b'),
    };
    this.root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      this.close();
    });
    overlayRoot().appendChild(this.root);
  }

  show(name: string, format: string, items: ReportItem[]): void {
    setText(this.title, `${t('Import report')}: ${name}`);
    this.root.setAttribute('aria-label', t('Import report'));
    setText(this.note, format ? `${t('Read as')} ${format}` : '');
    setHidden(this.note, !format);
    const n: Record<ReportSeverity, number> = { error: 0, warn: 0, info: 0 };
    for (const r of items) n[r.severity]++;
    for (const s of Object.keys(n) as ReportSeverity[]) {
      setText(this.counts[s], String(n[s]));
      setClass(this.counts[s].parentElement, 'is-zero', n[s] === 0);
    }
    patchList(this.list, items, {
      key: (r) => r.code,
      create: (r) => {
        const item = el(`<div class="fc-check-item" role="listitem"><div class="fc-check-main"><span class="fc-check-icon"></span><span class="fc-check-msg"></span><span class="fc-check-code" translate="no"></span></div></div>`);
        this.paint(item, r);
        return item;
      },
      update: (item, r) => this.paint(item, r),
    });
    setHidden(this.root, false);
  }

  close(): void { setHidden(this.root, true); }

  private paint(item: HTMLElement, r: ReportItem): void {
    const host = q(item, '.fc-check-icon');
    if (host.dataset.sev !== r.severity) {
      host.dataset.sev = r.severity;
      host.innerHTML = icon(ICONS[r.severity], 14);
    }
    setClass(item, 'is-error', r.severity === 'error');
    setClass(item, 'is-warning', r.severity === 'warn');
    setClass(item, 'is-info', r.severity === 'info');
    setText(q(item, '.fc-check-msg'), r.text);
    setText(q(item, '.fc-check-code'), r.count > 1 ? `${r.code} x${r.count}` : r.code);
  }
}

let panel: ReportPanel | null = null;

export function showImportReport(name: string, format: string, raw: unknown, inserted = false): void {
  const items = clean(raw);
  if (!items.length) return;
  const open = (): void => { panel ??= new ReportPanel(); panel.show(name, format, items); };
  const lost = items.filter((r) => r.severity !== 'info').length;
  const text = lost ? `${name}: ${lost === 1 ? t('1 thing was lost or changed on import') : `${lost} ${t('things were lost or changed on import')}`}` : `${name}: ${inserted ? t('imported with notes') : t('opened with notes')}`;
  toast(text, items.some((r) => r.severity === 'error') ? 'error' : 'info', { label: t('Details'), run: open });
}

export function showImportReportOf(name: string, meta: ImportedMeta | undefined | null): void {
  if (!meta || /\.fchem$/i.test(name)) return;
  showImportReport(meta.name || name, meta.format || '', meta.report);
}

export function closeImportReport(): void { panel?.close(); }
