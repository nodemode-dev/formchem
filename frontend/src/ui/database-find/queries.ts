import { databaseApi, type Info, type SavedQuery } from '../../engine/database-api';
import { t } from '../../i18n';
import type { DbContext, DbPane } from '../database/workspace-types';
import { confirmAction, promptName } from '../dialogs';
import { el, patchList, q, setAttr, setClass, setHidden, setHtml, setStyleVar, setText } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { openQueryBuilder } from './query-builder';
import { describeQuery } from './query-text';
import { cleanFolder, foldersOf } from './save-query-dialog';
import { count, errText, onDatabaseChange, when } from './shared';

type Item =
  | { key: string; kind: 'folder'; path: string; name: string; depth: number; open: boolean; size: number }
  | { key: string; kind: 'query'; q: SavedQuery; depth: number };

const OPEN_KEY = 'formchem.dbQueryFolders';

function openFolders(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]') as string[]); } catch { return new Set(); }
}

function keepOpen(s: Set<string>): void {
  try { localStorage.setItem(OPEN_KEY, JSON.stringify([...s])); } catch { return; }
}

export function flatten(list: SavedQuery[], open: Set<string>): Item[] {
  const folders = foldersOf(list);
  const out: Item[] = [];
  const byName = (a: SavedQuery, b: SavedQuery): number => a.name.localeCompare(b.name);
  const walk = (parent: string, depth: number): void => {
    const kids = folders.filter((f) => (parent ? f.startsWith(`${parent}/`) : true) && f.split('/').length === depth + 1);
    for (const f of kids) {
      const isOpen = open.has(f);
      const size = list.filter((s) => s.folder === f || s.folder.startsWith(`${f}/`)).length;
      out.push({ key: `f:${f}`, kind: 'folder', path: f, name: f.split('/').pop() ?? f, depth, open: isOpen, size });
      if (isOpen) walk(f, depth + 1);
    }
    for (const s of list.filter((x) => x.folder === parent).sort(byName)) out.push({ key: `q:${s.id}`, kind: 'query', q: s, depth });
  };
  walk('', 0);
  return out;
}

export function mountQueries(host: HTMLElement, ctx: DbContext): DbPane {
  const root = el(`<div class="fc-dbf-side">
    <div class="fc-dbf-side-tools"><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-new>${icon('plus', 14)}<span></span></button></div>
    <div class="fc-dbf-rows" role="tree"></div>
    <p class="fc-note fc-dbf-side-empty"></p>
  </div>`);
  const rows = q(root, '.fc-dbf-rows');
  const empty = q(root, '.fc-dbf-side-empty');
  const add = q<HTMLButtonElement>(root, '[data-new]');
  setText(q(add, 'span'), t('New Query...'));
  setAttr(add, 'title', t('Build a query in Advanced Search and save it'));
  setAttr(rows, 'aria-label', t('Saved queries'));
  setText(empty, t('Saved queries appear here. Use Save Query in Advanced Search.'));
  host.appendChild(root);

  let info: Info | null = null;
  let list: SavedQuery[] = [];
  const open = openFolders();
  let seq = 0;
  let timer = 0;

  const tool = (name: string, ic: string, label: string): string =>
    `<button class="fc-icon-btn fc-dbf-tool" type="button" data-act="${name}" title="${label}" aria-label="${label}" tabindex="-1">${icon(ic, 14)}</button>`;

  const create = (it: Item): HTMLElement => {
    const row = it.kind === 'folder'
      ? el(`<div class="fc-dbf-row is-folder" role="treeitem" tabindex="-1"><span class="fc-dbf-row-chev"></span><span class="fc-dbf-row-icon">${icon('folder', 14)}</span><span class="fc-dbf-row-name"></span><span class="fc-dbf-row-count"></span></div>`)
      : el(`<div class="fc-dbf-row is-query" role="treeitem" tabindex="-1"><span class="fc-dbf-row-icon">${icon('find', 14)}</span><span class="fc-dbf-row-text"><span class="fc-dbf-row-name"></span><span class="fc-dbf-row-meta"></span></span>
        <span class="fc-dbf-row-tools">${tool('run', 'play', t('Run'))}${tool('edit', 'pen', t('Open in Advanced Search'))}${tool('rename', 'spelling', t('Rename'))}${tool('move', 'folder', t('Move to a folder'))}${tool('delete', 'delete', t('Delete'))}</span></div>`);
    update(row, it);
    return row;
  };

  const update = (row: HTMLElement, it: Item): void => {
    setStyleVar(row, '--depth', String(it.depth));
    if (it.kind === 'folder') {
      setHtml(q(row, '.fc-dbf-row-chev'), icon(it.open ? 'cursor' : 'play', 10), it.open ? 'open' : 'shut');
      setClass(row, 'is-open', it.open);
      setAttr(row, 'aria-expanded', String(it.open));
      setText(q(row, '.fc-dbf-row-name'), it.name);
      setText(q(row, '.fc-dbf-row-count'), String(it.size));
      setAttr(row, 'title', it.path);
      return;
    }
    const s = it.q;
    setText(q(row, '.fc-dbf-row-name'), s.name);
    setText(q(row, '.fc-dbf-row-meta'), s.last_run ? t(`${count(s.last_count ?? 0)} records, ${when(s.last_run)}`) : t('Not run yet'));
    setAttr(row, 'title', t(`${describeQuery(s.query, info)}. Saved ${when(s.created)}.`));
  };

  const render = (): void => {
    patchList(rows, flatten(list, open), { key: (i) => i.key, create, update });
    setHidden(empty, list.length > 0 || !info);
    if (!rows.querySelector('[tabindex="0"]')) rows.firstElementChild?.setAttribute('tabindex', '0');
  };

  const load = async (): Promise<void> => {
    const db = info?.db;
    const mine = ++seq;
    if (!db) { list = []; render(); return; }
    try {
      const got = await databaseApi.queries(db);
      if (mine === seq) { list = got; render(); }
    } catch (e) {
      if (mine === seq) toast(t(`Could not read the saved queries: ${errText(e)}`), 'error');
    }
  };
  const soon = (): void => { window.clearTimeout(timer); timer = window.setTimeout(() => void load(), 120); };

  const run = async (s: SavedQuery): Promise<void> => {
    const db = info?.db;
    if (!db) return;
    try {
      const hl = await databaseApi.runQuery(db, s.id);
      ctx.showHitlist(hl.id);
      toast(t(`${s.name}: ${count(hl.count)} records`));
      soon();
    } catch (e) {
      toast(t(`Could not run the query: ${errText(e)}`), 'error');
    }
  };

  const act = async (name: string, s: SavedQuery): Promise<void> => {
    const db = info?.db;
    if (!db) return;
    try {
      if (name === 'run') { await run(s); return; }
      if (name === 'edit') { openQueryBuilder(ctx, s.query); return; }
      if (name === 'rename') {
        const next = await promptName(t('Rename Query'), s.name, t('Rename'));
        if (next && next !== s.name) await databaseApi.updateQuery(db, s.id, { name: next });
      } else if (name === 'move') {
        const next = await promptName(t('Move Query'), s.folder, t('Move'), t('Folder'));
        if (next !== null && cleanFolder(next) !== s.folder) {
          const folder = cleanFolder(next);
          await databaseApi.updateQuery(db, s.id, { folder });
          for (const part of folder.split('/').map((_, i, a) => a.slice(0, i + 1).join('/'))) if (part) open.add(part);
          keepOpen(open);
        }
      } else if (name === 'delete') {
        if (!(await confirmAction(t('Delete Query'), t(`Delete the saved query "${s.name}"?`), t('Delete'), true))) return;
        await databaseApi.deleteQuery(db, s.id);
      }
      soon();
    } catch (e) {
      toast(t(`Could not change the query: ${errText(e)}`), 'error');
    }
  };

  const itemOf = (row: HTMLElement): Item | undefined => flatten(list, open).find((i) => i.key === row.dataset.key);
  const toggle = (path: string, to?: boolean): void => {
    const on = to ?? !open.has(path);
    if (on) open.add(path); else open.delete(path);
    keepOpen(open);
    render();
  };

  rows.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const row = target.closest<HTMLElement>('.fc-dbf-row');
    const it = row ? itemOf(row) : undefined;
    if (!row || !it) return;
    for (const r of Array.from(rows.children)) setAttr(r, 'tabindex', r === row ? '0' : '-1');
    if (it.kind === 'folder') { toggle(it.path); return; }
    const btn = target.closest<HTMLElement>('[data-act]');
    if (btn) void act(btn.dataset.act ?? '', it.q);
  });
  rows.addEventListener('dblclick', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.fc-dbf-row');
    const it = row ? itemOf(row) : undefined;
    if (it?.kind === 'query' && !(e.target as HTMLElement).closest('[data-act]')) void run(it.q);
  });
  rows.addEventListener('keydown', (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('.fc-dbf-row');
    const it = row ? itemOf(row) : undefined;
    if (!row || !it) return;
    const all = Array.from(rows.children) as HTMLElement[];
    const at = all.indexOf(row);
    const move = (to: number): void => {
      const next = all[Math.max(0, Math.min(all.length - 1, to))];
      if (!next) return;
      for (const r of all) setAttr(r, 'tabindex', r === next ? '0' : '-1');
      next.focus();
    };
    if (e.key === 'ArrowDown') { e.preventDefault(); move(at + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(at - 1); }
    else if (e.key === 'ArrowRight' && it.kind === 'folder') { e.preventDefault(); toggle(it.path, true); }
    else if (e.key === 'ArrowLeft' && it.kind === 'folder') { e.preventDefault(); toggle(it.path, false); }
    else if (e.key === 'Enter') { e.preventDefault(); if (it.kind === 'folder') toggle(it.path); else void run(it.q); }
    else if (e.key === 'F2' && it.kind === 'query') { e.preventDefault(); void act('rename', it.q); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && it.kind === 'query') { e.preventDefault(); void act('delete', it.q); }
  });
  add.addEventListener('click', () => openQueryBuilder(ctx));

  const off = onDatabaseChange(() => info?.db ?? null, ['queries'], soon);

  return {
    show: () => setHidden(root, false),
    hide: () => setHidden(root, true),
    setDb: (next) => {
      const changed = next?.db !== info?.db;
      info = next;
      if (changed) { list = []; render(); void load(); } else render();
    },
    dispose: () => { off(); window.clearTimeout(timer); root.remove(); },
  };
}
