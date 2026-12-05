import { databaseApi, type HitList, type Info } from '../../engine/database-api';
import { t } from '../../i18n';
import type { DbContext, DbPane } from '../database/workspace-types';
import { confirmAction, promptName } from '../dialogs';
import { el, patchList, q, setAttr, setClass, setHidden, setHtml, setText } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { openCombine } from './combine-dialog';
import { openExport } from './export-dialog';
import { describeQuery } from './query-text';
import { count, errText, onDatabaseChange, when } from './shared';

const ALL = 'all';

type Item = { key: string; list: HitList | null };

export function mountHitlists(host: HTMLElement, ctx: DbContext): DbPane {
  const root = el(`<div class="fc-dbf-side">
    <div class="fc-dbf-side-tools"><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-combine>${icon('layers', 14)}<span></span></button></div>
    <div class="fc-dbf-rows" role="listbox"></div>
    <p class="fc-note fc-dbf-side-empty"></p>
  </div>`);
  const rows = q(root, '.fc-dbf-rows');
  const empty = q(root, '.fc-dbf-side-empty');
  const combine = q<HTMLButtonElement>(root, '[data-combine]');
  setText(q(combine, 'span:not(.icon)'), t('Combine...'));
  setAttr(combine, 'title', t('Combine two hit lists by union, intersection or difference'));
  setAttr(rows, 'aria-label', t('Hit lists'));
  setText(empty, t('Each search makes a hit list here. The newest 20 are kept unless you save them.'));
  host.appendChild(root);

  let info: Info | null = null;
  let lists: HitList[] = [];
  let active: number | null = null;
  let seq = 0;
  let timer = 0;

  const tool = (name: string, ic: string, label: string): string =>
    `<button class="fc-icon-btn fc-dbf-tool" type="button" data-act="${name}" title="${label}" aria-label="${label}" tabindex="-1">${icon(ic, 14)}</button>`;

  const create = (it: Item): HTMLElement => {
    const row = el(`<div class="fc-dbf-row" role="option" tabindex="-1">
      <span class="fc-dbf-row-icon"></span><span class="fc-dbf-row-name"></span><span class="fc-dbf-row-count"></span>
      <span class="fc-dbf-row-tools">${it.list ? tool('rename', 'pen', t('Rename')) + tool('save', 'pin', t('Keep this hit list')) + tool('export', 'download', t('Export...')) + tool('delete', 'delete', t('Delete')) : ''}</span>
    </div>`);
    update(row, it);
    return row;
  };

  const update = (row: HTMLElement, it: Item): void => {
    const l = it.list;
    setHtml(q(row, '.fc-dbf-row-icon'), icon(l ? (l.saved ? 'pin' : 'history') : 'database', 14), l ? (l.saved ? 'pin' : 'history') : 'database');
    setText(q(row, '.fc-dbf-row-name'), l ? l.name : t('All records'));
    setText(q(row, '.fc-dbf-row-count'), count(l ? l.count : info?.count ?? 0));
    const tip = l ? (l.query ? t(`${describeQuery(l.query, info)}. Made ${when(l.created)}.`) : t(`Made ${when(l.created)}.`)) : t('Every record in the database');
    setAttr(row, 'title', tip);
    const on = l ? l.id === active : active === null;
    setClass(row, 'is-active', on);
    setAttr(row, 'aria-selected', String(on));
    setAttr(row, 'tabindex', on ? '0' : '-1');
    setClass(row, 'is-saved', !!l?.saved);
    const save = row.querySelector<HTMLElement>('[data-act="save"]');
    if (save) {
      const label = l?.saved ? t('Stop keeping this hit list') : t('Keep this hit list');
      setAttr(save, 'title', label);
      setAttr(save, 'aria-label', label);
      setClass(save, 'is-active', !!l?.saved);
    }
  };

  const items = (): Item[] => [{ key: ALL, list: null }, ...lists.map((l) => ({ key: String(l.id), list: l }))];
  const render = (): void => {
    patchList(rows, items(), { key: (i) => i.key, create, update });
    setHidden(empty, lists.length > 0 || !info);
  };

  const load = async (): Promise<void> => {
    const db = info?.db;
    const mine = ++seq;
    if (!db) { lists = []; render(); return; }
    try {
      const got = await databaseApi.hitlists(db);
      if (mine !== seq) return;
      lists = got.slice().sort((a, b) => b.created - a.created || b.id - a.id);
      render();
    } catch (e) {
      if (mine === seq) toast(t(`Could not read the hit lists: ${errText(e)}`), 'error');
    }
  };
  const soon = (): void => { window.clearTimeout(timer); timer = window.setTimeout(() => void load(), 120); };

  const byRow = (row: HTMLElement): HitList | null => lists.find((l) => String(l.id) === row.dataset.key) ?? null;

  const act = async (name: string, l: HitList): Promise<void> => {
    const db = info?.db;
    if (!db) return;
    try {
      if (name === 'rename') {
        const next = await promptName(t('Rename Hit List'), l.name, t('Rename'));
        if (next && next !== l.name) await databaseApi.updateHitlist(db, l.id, { name: next });
      } else if (name === 'save') {
        await databaseApi.updateHitlist(db, l.id, { saved: !l.saved });
      } else if (name === 'export') {
        await openExport(ctx, l.id);
        return;
      } else if (name === 'delete') {
        if (!(await confirmAction(t('Delete Hit List'), t(`Delete the hit list "${l.name}"? The records stay in the database.`), t('Delete'), true))) return;
        await databaseApi.deleteHitlist(db, l.id);
        if (active === l.id) ctx.showHitlist(null);
      }
      soon();
    } catch (e) {
      toast(t(`Could not change the hit list: ${errText(e)}`), 'error');
    }
  };

  rows.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const row = target.closest<HTMLElement>('.fc-dbf-row');
    if (!row) return;
    const btn = target.closest<HTMLElement>('[data-act]');
    const l = byRow(row);
    if (btn && l) { void act(btn.dataset.act ?? '', l); return; }
    ctx.showHitlist(l ? l.id : null);
  });
  rows.addEventListener('keydown', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.fc-dbf-row');
    if (!row) return;
    const all = Array.from(rows.children) as HTMLElement[];
    const at = all.indexOf(row);
    const l = byRow(row);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      all[Math.max(0, Math.min(all.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      ctx.showHitlist(l ? l.id : null);
    } else if (e.key === 'F2' && l) {
      e.preventDefault();
      void act('rename', l);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && l) {
      e.preventDefault();
      void act('delete', l);
    }
  });
  combine.addEventListener('click', () => void openCombine(ctx));

  const off = onDatabaseChange(() => info?.db ?? null, ['hitlists', 'records', 'info'], (m) => {
    if (m.change === 'hitlists') soon();
    else render();
  });

  return {
    show: () => setHidden(root, false),
    hide: () => setHidden(root, true),
    setDb: (next) => {
      const changed = next?.db !== info?.db;
      info = next;
      if (changed) { active = null; lists = []; render(); void load(); } else render();
    },
    setHitlist: (id) => {
      active = id;
      if (id !== null && !lists.some((l) => l.id === id)) soon();
      render();
    },
    dispose: () => { off(); window.clearTimeout(timer); root.remove(); },
  };
}
