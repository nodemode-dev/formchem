import type { AgentCall, AgentCalls, CallsEvent } from '../app/agent-calls';
import { t } from '../i18n';
import { el, escapeHtml, patchList, q, setAttr, setClass, setHidden, setText, setTitle } from './dom';
import { icon } from './icons';
import { toast } from './toast';

export const ACTIVITY_OPEN_KEY = 'formchem.agentActivityOpen';
const SHOWN = 200;
const STATUS_WORDS: Record<string, string> = { running: 'Running', ok: 'Done', error: 'Error', refused: 'Refused' };

export interface ActivityHooks {
  title(doc: string): string | null;
  reveal(call: AgentCall): void;
}

const h = (s: string): string => escapeHtml(t(s));
const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

function duration(c: AgentCall): string {
  if (c.status === 'running' || c.ms === null) return t('running');
  if (c.ms < 1) return '<1 ms';
  return c.ms < 1000 ? `${c.ms} ms` : `${(c.ms / 1000).toFixed(c.ms < 10_000 ? 1 : 0)} s`;
}

function clock(ms: number): string {
  try { return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch { return ''; }
}

function readOpen(): boolean {
  try { return localStorage.getItem(ACTIVITY_OPEN_KEY) === '1'; } catch { return false; }
}

function saveOpen(on: boolean): void {
  try { localStorage.setItem(ACTIVITY_OPEN_KEY, on ? '1' : '0'); } catch { return; }
}

export class AgentActivityPanel {
  readonly root: HTMLElement;
  private readonly list: HTMLOListElement;
  private readonly filterEl: HTMLSelectElement;
  private readonly empty: HTMLElement;
  private readonly count: HTMLElement;
  private readonly stoppedList: HTMLElement;
  private readonly clearBtn: HTMLButtonElement;
  private filter = '';
  private open = false;
  private raf = 0;
  private readonly fns = new Set<(open: boolean) => void>();

  constructor(host: HTMLElement, private readonly store: AgentCalls, private readonly hooks: ActivityHooks) {
    this.root = el(`<section class="fc-aa" role="region" aria-label="${h('Agent activity')}" hidden>
<header class="fc-aa-head"><span class="fc-aa-title">${icon('agent', 14)}<span>${h('Agent activity')}</span></span>
<select class="fc-input fc-aa-filter" aria-label="${h('Show calls from')}"></select>
<button type="button" class="fc-btn fc-btn-sm fc-aa-clear">${h('Clear')}</button>
<button type="button" class="fc-icon-btn is-sm fc-aa-close" title="${h('Close')}" aria-label="${h('Close')}">${icon('close', 14)}</button></header>
<ul class="fc-aa-stopped" aria-label="${h('Stopped agents')}"></ul>
<ol class="fc-aa-list" aria-label="${h('Agent calls, newest first')}"></ol>
<p class="fc-aa-empty fc-note">${h('No agent calls yet. When Claude Code, Codex, Cursor or another agent uses FormChem, each call shows here with its result.')}</p>
<footer class="fc-aa-foot"><span class="fc-aa-count" aria-live="polite"></span></footer>
</section>`);
    this.list = q<HTMLOListElement>(this.root, '.fc-aa-list');
    this.filterEl = q<HTMLSelectElement>(this.root, '.fc-aa-filter');
    this.empty = q(this.root, '.fc-aa-empty');
    this.count = q(this.root, '.fc-aa-count');
    this.stoppedList = q(this.root, '.fc-aa-stopped');
    this.clearBtn = q<HTMLButtonElement>(this.root, '.fc-aa-clear');
    host.appendChild(this.root);

    q(this.root, '.fc-aa-close').addEventListener('click', () => this.toggle(false));
    this.clearBtn.addEventListener('click', () => { void this.store.clear().catch((e) => toast(`${t('Could not clear the agent log:')} ${errText(e)}`, 'error')); });
    this.filterEl.addEventListener('change', () => { this.filter = this.filterEl.value; this.sync(); });
    this.list.addEventListener('click', (e) => this.onClick(e));
    this.list.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = (e.target as HTMLElement).closest<HTMLElement>('.fc-aa-row');
      if (!row || (e.target as HTMLElement).closest('button')) return;
      e.preventDefault();
      const call = this.store.get(row.dataset.key ?? '');
      if (call) this.hooks.reveal(call);
    });
    this.stoppedList.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-allow]');
      const agent = b?.dataset.allow ?? '';
      if (agent) void this.store.allow(agent).then(() => toast(t('{agent} may use FormChem again. Its next change asks you first.').replace('{agent}', agent))).catch((err) => toast(`${t('Could not allow the agent again:')} ${errText(err)}`, 'error'));
    });
    this.root.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.toggle(false); } });
    this.store.on((e) => this.changed(e));
    this.toggle(readOpen(), false);
  }

  isOpen(): boolean { return this.open; }

  onToggle(fn: (open: boolean) => void): () => void {
    this.fns.add(fn);
    return () => { this.fns.delete(fn); };
  }

  toggle(on = !this.open, remember = true): boolean {
    if (on === this.open && !this.root.hidden === on) return on;
    this.open = on;
    if (remember) saveOpen(on);
    if (on) this.sync();
    setHidden(this.root, !on);
    for (const fn of [...this.fns]) fn(on);
    return on;
  }

  private changed(e: CallsEvent): void {
    if (!this.open) return;
    if (e.kind === 'call' && !e.fresh && this.raf === 0) {
      const row = this.list.querySelector<HTMLElement>(`.fc-aa-row[data-key="${CSS.escape(e.call.id)}"]`);
      if (row) { this.fill(row, e.call); return; }
    }
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.sync(); });
  }

  private onClick(e: MouseEvent): void {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.fc-aa-row');
    const call = row ? this.store.get(row.dataset.key ?? '') : undefined;
    if (!call) return;
    if ((e.target as HTMLElement).closest('.fc-aa-undo')) {
      void this.store.undo(call.id).then(() => toast(t('Undid {tool} by {agent}.').replace('{tool}', call.tool).replace('{agent}', call.agent)))
        .catch((err) => toast(`${t('Could not undo that call:')} ${errText(err)}`, 'error'));
      return;
    }
    this.hooks.reveal(call);
  }

  private syncFilter(): void {
    const agents = this.store.agents();
    if (this.filter && !agents.includes(this.filter)) agents.push(this.filter);
    const items = [{ key: '', label: t('All agents') }, ...agents.map((a) => ({ key: `a:${a}`, label: a }))];
    patchList(this.filterEl, items, {
      key: (i) => i.key || 'all',
      create: (i) => { const o = document.createElement('option'); o.value = i.key ? i.key.slice(2) : ''; o.textContent = i.label; return o; },
      update: (node, i) => setText(node, i.label),
    });
    if (this.filterEl.value !== this.filter) this.filterEl.value = this.filter;
  }

  private syncStopped(): void {
    patchList(this.stoppedList, this.store.stopped(), {
      key: (a) => a,
      create: (a) => {
        const li = el(`<li class="fc-aa-stop-row"><span class="fc-aa-stop-text"></span><button type="button" class="fc-btn fc-btn-sm">${h('Allow again')}</button></li>`);
        q(li, 'button').dataset.allow = a;
        setText(q(li, '.fc-aa-stop-text'), t('{agent} is stopped: its calls are refused.').replace('{agent}', a));
        return li;
      },
      update: () => undefined,
    });
    setHidden(this.stoppedList, !this.store.stopped().length);
  }

  private sync(): void {
    if (!this.open) return;
    this.syncFilter();
    this.syncStopped();
    const all = this.store.list();
    const mine = this.filter ? all.filter((c) => c.agent === this.filter) : all;
    const rows = mine.slice(0, SHOWN);
    patchList(this.list, rows, { key: (c) => c.id, create: (c) => this.make(c), update: (node, c) => this.fill(node, c) });
    setHidden(this.empty, rows.length > 0);
    setHidden(this.list, rows.length === 0);
    this.clearBtn.disabled = all.length === 0;
    setText(this.count, mine.length > rows.length ? t('Showing the newest {n} of {total} calls').replace('{n}', String(rows.length)).replace('{total}', String(mine.length))
      : mine.length === 1 ? t('1 call') : t('{n} calls').replace('{n}', String(mine.length)));
  }

  private make(c: AgentCall): HTMLElement {
    const li = el(`<li class="fc-aa-row" tabindex="0">
<span class="fc-aa-dot" aria-hidden="true"></span>
<span class="fc-aa-tool" translate="no"></span><span class="fc-aa-dur"></span>
<button type="button" class="fc-btn fc-btn-sm fc-aa-undo" hidden>${icon('undo', 12)}<span>${h('Undo')}</span></button>
<span class="fc-aa-args" translate="no"></span>
<span class="fc-aa-meta"><span class="fc-aa-agent" translate="no"></span><span class="fc-aa-doc"></span><span class="fc-aa-when"></span><span class="fc-aa-state"></span></span>
</li>`);
    this.fill(li, c);
    return li;
  }

  private fill(li: HTMLElement, c: AgentCall): void {
    setAttr(li, 'data-status', c.status);
    setClass(li, 'is-undone', c.undone);
    setClass(li, 'is-write', c.writes);
    setText(q(li, '.fc-aa-tool'), c.tool);
    setText(q(li, '.fc-aa-dur'), duration(c));
    setText(q(li, '.fc-aa-args'), c.args);
    setHidden(q(li, '.fc-aa-args'), !c.args);
    setText(q(li, '.fc-aa-agent'), c.agent);
    const title = c.doc ? this.hooks.title(c.doc) ?? c.doc : '';
    setText(q(li, '.fc-aa-doc'), title);
    setHidden(q(li, '.fc-aa-doc'), !title);
    setText(q(li, '.fc-aa-when'), clock(c.started));
    setText(q(li, '.fc-aa-state'), c.undone ? t('Undone') : t(STATUS_WORDS[c.status] ?? c.status));
    setHidden(q<HTMLElement>(li, '.fc-aa-undo'), !this.store.undoable(c));
    setTitle(li, [c.note, c.objects.length ? t('Click to select what it changed.') : ''].filter(Boolean).join('\n'));
  }
}
