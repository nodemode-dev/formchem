import '../styles/home-kept.css';
import { session } from '../engine/session';
import { t } from '../i18n';
import { get, post } from '../io/api';
import { confirmAction } from './dialogs';
import { el, escapeHtml, patchList, q, setHidden, setText, setTitle } from './dom';
import { ago, homeIcon } from './home-cards';
import { toast } from './toast';

interface Copy { id: string; title: string; path: string | null; modified: number }
interface Row { id: string; title: string; path: string | null; when: string }

export interface HomeKept {
  load(): Promise<() => void>;
  sync(): void;
}

const RECOVERY = '/api/documents/recovery';
const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

function rowNode(row: Row, discard: boolean): HTMLElement {
  const node = el(`<div class="fc-kept-row" role="listitem" data-id="${escapeHtml(row.id)}"><span class="fc-kept-icon" aria-hidden="true">${homeIcon('molecule', 18)}</span><span class="fc-kept-text"><span class="fc-kept-name" translate="no"></span><span class="fc-kept-meta"></span></span><span class="fc-kept-actions">${discard ? `<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-kept="discard">${escapeHtml(t('Discard'))}</button>` : ''}<button class="fc-btn fc-btn-sm" type="button" data-kept="open">${escapeHtml(t('Open'))}</button></span></div>`);
  fill(node, row);
  return node;
}

function fill(node: HTMLElement, row: Row): void {
  setText(q(node, '.fc-kept-name'), row.title);
  setText(q(node, '.fc-kept-meta'), [row.when, row.path ?? t('Not saved as a file yet')].filter(Boolean).join(' · '));
  setTitle(node, row.path ?? row.title);
}

export function mountHomeKept(host: HTMLElement): HomeKept {
  const block = (name: string, title: string, sub: string): HTMLElement => {
    const node = el(`<section class="fc-home-block fc-kept" data-kept-list="${name}" aria-label="${escapeHtml(t(title))}" hidden><header class="fc-home-block-head"><h2 class="fc-home-block-title">${escapeHtml(t(title))}</h2><p class="fc-kept-sub">${escapeHtml(t(sub))}</p></header><div class="fc-kept-rows" role="list"></div></section>`);
    host.appendChild(node);
    return node;
  };
  const recovered = block('recovered', 'Recovered drawings', 'FormChem closed before these changes were saved.');
  const open = block('open', 'Unsaved drawings', 'These drawings are still open in FormChem, but not in this window.');
  let copies: Copy[] = [];

  const paint = (node: HTMLElement, rows: Row[], discard: boolean): void => {
    patchList(q(node, '.fc-kept-rows'), rows, { key: (r) => r.id, create: (r) => rowNode(r, discard), update: fill });
    setHidden(node, rows.length === 0);
  };
  const sync = (): void => {
    const elsewhere = session.engineDocuments.filter((d) => d.dirty && !session.get(d.id));
    paint(recovered, copies.map((c) => ({ id: c.id, title: c.title, path: c.path, when: ago(c.modified) })), true);
    paint(open, elsewhere.map((d) => ({ id: d.id, title: d.title, path: d.path, when: '' })), false);
    setHidden(host, !copies.length && !elsewhere.length);
  };
  const load = async (): Promise<() => void> => {
    const [found] = await Promise.all([
      get<{ recovery?: Copy[] }>(RECOVERY).then((r) => r.recovery ?? null).catch(() => null),
      session.list().catch(() => undefined),
    ]);
    return () => { if (found) copies = found; sync(); };
  };

  const act = async (row: HTMLElement, what: string): Promise<void> => {
    const id = row.dataset.id ?? '';
    const title = q(row, '.fc-kept-name').textContent ?? '';
    const fromCrash = recovered.contains(row);
    try {
      if (what === 'discard') {
        if (!(await confirmAction(t('Discard this recovered drawing?'), t(`The unsaved work in ${title} is deleted for good.`), t('Discard'), true))) return;
        await post(`${RECOVERY}/${encodeURIComponent(id)}/discard`);
      } else {
        const doc = fromCrash ? (await post<{ id: string }>(`${RECOVERY}/${encodeURIComponent(id)}`)).id : id;
        await session.attach(doc);
        session.activate(doc);
      }
      if (fromCrash) copies = copies.filter((c) => c.id !== id);
    } catch (e) {
      toast(`${what === 'discard' ? t('Could not update the list:') : `${t('Could not open')} ${title}:`} ${errText(e)}`, 'error');
      (await load())();
      return;
    }
    sync();
  };
  host.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-kept]');
    const row = button?.closest<HTMLElement>('.fc-kept-row');
    if (!button || !row || button.disabled) return;
    button.disabled = true;
    void act(row, button.dataset.kept ?? '').finally(() => { button.disabled = false; });
  });
  return { load, sync };
}
