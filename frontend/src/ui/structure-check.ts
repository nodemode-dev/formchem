import type { Severity } from '../engine/analysis-api';
import type { Id } from '../engine/model';
import { t } from '../i18n';
import { el, overlayRoot, patchList, pendingClass, q, setClass, setDisabled, setHidden, setText, setTitle } from './dom';
import { icon } from './icons';

export interface CheckRow {
  key: string;
  frag: Id;
  severity: Severity;
  code: string;
  text: string;
  atoms: Id[];
  bonds: Id[];
  fixable: boolean;
}

export interface CheckPanelHost {
  run(): Promise<CheckRow[]>;
  select(row: CheckRow): void;
  fix?(row: CheckRow): Promise<void> | void;
  scopeLabel?(): string;
}

const ORDER: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
const ICONS: Record<Severity, string> = { error: 'error', warning: 'warning', info: 'info' };

class CheckPanel {
  readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly status: HTMLElement;
  private readonly scope: HTMLElement;
  private readonly refresh: HTMLButtonElement;
  private readonly counts: Record<Severity, HTMLElement>;
  private host: CheckPanelHost | null = null;
  private rows: CheckRow[] = [];
  private ticket = 0;
  private active: string | null = null;

  constructor() {
    this.root = el(`<section class="fc-popover fc-check-panel" role="dialog" aria-modal="false" hidden tabindex="-1">
<header class="fc-check-head"><span class="fc-check-title"></span>
<span class="fc-check-counts"><span class="fc-check-count is-error">${icon('error', 12)}<b>0</b></span><span class="fc-check-count is-warning">${icon('warning', 12)}<b>0</b></span><span class="fc-check-count is-info">${icon('info', 12)}<b>0</b></span></span>
<button class="fc-icon-btn is-sm" type="button" data-act="refresh">${icon('refresh', 14)}</button><button class="fc-icon-btn is-sm" type="button" data-act="close">${icon('close', 14)}</button></header>
<p class="fc-check-scope fc-note"></p>
<div class="fc-check-items" role="list"></div>
<p class="fc-check-status fc-note" aria-live="polite"></p>
</section>`);
    setText(q(this.root, '.fc-check-title'), t('Check Structure'));
    this.root.setAttribute('aria-label', t('Check Structure'));
    this.list = q(this.root, '.fc-check-items');
    this.status = q(this.root, '.fc-check-status');
    this.scope = q(this.root, '.fc-check-scope');
    this.refresh = q<HTMLButtonElement>(this.root, '[data-act="refresh"]');
    const close = q<HTMLButtonElement>(this.root, '[data-act="close"]');
    setTitle(this.refresh, t('Check Again'));
    this.refresh.setAttribute('aria-label', t('Check Again'));
    setTitle(close, t('Close'));
    close.setAttribute('aria-label', t('Close'));
    this.counts = {
      error: q(this.root, '.fc-check-count.is-error b'),
      warning: q(this.root, '.fc-check-count.is-warning b'),
      info: q(this.root, '.fc-check-count.is-info b'),
    };
    this.refresh.addEventListener('click', () => void this.run());
    close.addEventListener('click', () => this.close());
    this.list.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const item = target.closest<HTMLElement>('.fc-check-item');
      const row = this.rows.find((r) => r.key === item?.dataset.key);
      if (!row || !this.host) return;
      if (target.closest('[data-act="fix"]')) {
        void Promise.resolve(this.host.fix?.(row)).then(() => this.run());
        return;
      }
      this.active = row.key;
      this.host.select(row);
      this.paintActive();
    });
    this.root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      this.close();
    });
    overlayRoot().appendChild(this.root);
  }

  get isOpen(): boolean { return !this.root.hidden; }

  show(host: CheckPanelHost): void {
    this.host = host;
    setHidden(this.root, false);
    void this.run();
  }

  close(): void {
    setHidden(this.root, true);
    this.host = null;
    this.ticket++;
  }

  async run(): Promise<void> {
    const host = this.host;
    if (!host) return;
    const ticket = ++this.ticket;
    setText(this.scope, host.scopeLabel?.() ?? '');
    setHidden(this.scope, !this.scope.textContent);
    setDisabled(this.refresh, true);
    setClass(this.root, 'is-stale', true);
    const done = pendingClass(this.status, 200, 250);
    setText(this.status, t('Checking...'));
    let rows: CheckRow[] | null = null;
    let failed = '';
    try {
      rows = await host.run();
    } catch (e) {
      failed = e instanceof Error ? e.message : String(e);
    }
    done();
    if (ticket !== this.ticket) return;
    setDisabled(this.refresh, false);
    setClass(this.root, 'is-stale', false);
    if (rows) this.setRows(rows);
    setText(this.status, failed ? `${t('The check could not run')}: ${failed}` : rows && !rows.length ? t('No problems found.') : '');
    setClass(this.status, 'is-error', !!failed);
  }

  private setRows(rows: CheckRow[]): void {
    this.rows = [...rows].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
    const n: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
    for (const r of this.rows) n[r.severity]++;
    for (const s of Object.keys(n) as Severity[]) {
      setText(this.counts[s], String(n[s]));
      setClass(this.counts[s].parentElement, 'is-zero', n[s] === 0);
    }
    if (this.active && !this.rows.some((r) => r.key === this.active)) this.active = null;
    patchList(this.list, this.rows, {
      key: (r) => r.key,
      create: (r) => {
        const item = el(`<div class="fc-check-item" role="listitem"><button class="fc-check-main" type="button"><span class="fc-check-icon"></span><span class="fc-check-msg"></span><span class="fc-check-code" translate="no"></span></button><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="fix"></button></div>`);
        setText(q(item, '[data-act="fix"]'), t('Fix'));
        this.paintRow(item, r);
        return item;
      },
      update: (item, r) => this.paintRow(item, r),
    });
    this.paintActive();
  }

  private paintRow(item: HTMLElement, r: CheckRow): void {
    const iconHost = q(item, '.fc-check-icon');
    if (iconHost.dataset.sev !== r.severity) {
      iconHost.dataset.sev = r.severity;
      iconHost.innerHTML = icon(ICONS[r.severity], 14);
    }
    for (const s of ['error', 'warning', 'info'] as Severity[]) setClass(item, `is-${s}`, r.severity === s);
    setText(q(item, '.fc-check-msg'), r.text);
    setText(q(item, '.fc-check-code'), r.code);
    const main = q<HTMLButtonElement>(item, '.fc-check-main');
    setDisabled(main, !r.atoms.length && !r.bonds.length);
    setTitle(main, r.atoms.length || r.bonds.length ? t('Select on the canvas') : '');
    setHidden(q(item, '[data-act="fix"]'), !r.fixable || !this.host?.fix);
  }

  private paintActive(): void {
    for (const item of Array.from(this.list.children) as HTMLElement[]) setClass(item, 'is-active', item.dataset.key === this.active);
  }
}

let panel: CheckPanel | null = null;

export function showStructureCheck(host: CheckPanelHost): void {
  panel ??= new CheckPanel();
  panel.show(host);
}

export function refreshStructureCheck(): void { if (panel?.isOpen) void panel.run(); }

export function closeStructureCheck(): void { panel?.close(); }

export const structureCheckOpen = (): boolean => !!panel?.isOpen;
