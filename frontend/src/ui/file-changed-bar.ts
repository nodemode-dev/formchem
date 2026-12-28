import '../styles/library.css';
import { session } from '../engine/session';
import { t } from '../i18n';
import { get, post } from '../io/api';
import { live } from '../io/live';
import { el, q, setDisabled, setHidden, setText } from './dom';
import { icon } from './icons';
import { toast } from './toast';

interface Pending { doc: string; path: string; missing: boolean }

const WATCH_URL = '/api/files/watch';
const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path;
const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

export interface FileChangedBar { dispose(): void; pendingFor(doc: string): boolean }

export function mountFileChangedBar(stage: HTMLElement): FileChangedBar {
  const bar = el(`<div class="fc-filebar" role="alert" hidden><span class="fc-filebar-icon">${icon('warning', 16)}</span><span class="fc-filebar-text"></span><span class="fc-filebar-actions"><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-keep></button><button class="fc-btn fc-btn-sm fc-btn-primary" type="button" data-reload></button></span></div>`);
  const text = q(bar, '.fc-filebar-text');
  const reload = q<HTMLButtonElement>(bar, '[data-reload]');
  const keep = q<HTMLButtonElement>(bar, '[data-keep]');
  setText(reload, t('Reload'));
  setText(keep, t('Keep Mine'));
  stage.appendChild(bar);
  const pending = new Map<string, Pending>();
  let busy = false;

  const sync = (): void => {
    const c = session.active;
    const p = c ? pending.get(c.id) : undefined;
    setHidden(bar, !p);
    if (!c || !p) return;
    const name = fileName(p.path);
    const line = p.missing
      ? t(`${name} was moved or deleted outside FormChem.`)
      : c.dirty ? t(`${name} changed on disk outside FormChem. Reload discards your unsaved changes.`) : t(`${name} changed on disk outside FormChem.`);
    setText(text, line);
    setDisabled(reload, busy || p.missing);
    setDisabled(keep, busy);
  };

  const answer = async (choice: 'reload' | 'keep'): Promise<void> => {
    const c = session.active;
    if (!c || !pending.has(c.id) || busy) return;
    busy = true;
    sync();
    try {
      await post(`${WATCH_URL}/${encodeURIComponent(c.id)}/${choice}`);
      pending.delete(c.id);
    } catch (e) {
      toast(choice === 'reload' ? t(`Could not reload the drawing: ${errText(e)}`) : t(`Could not keep the drawing: ${errText(e)}`), 'error');
    } finally {
      busy = false;
      sync();
    }
  };
  reload.addEventListener('click', () => void answer('reload'));
  keep.addEventListener('click', () => void answer('keep'));

  const note = (m: { readonly [k: string]: unknown } | Pending): void => {
    if (typeof m.doc !== 'string') return;
    pending.set(m.doc, { doc: m.doc, path: typeof m.path === 'string' ? m.path : '', missing: m.missing === true });
    sync();
  };
  let dirtyOff: (() => void) | null = null;
  const offs = [
    live.on('file-changed', note),
    live.on('file-resolved', (m) => { if (typeof m.doc === 'string' && pending.delete(m.doc)) sync(); }),
    live.on('closed', (m) => { if (typeof m.doc === 'string' && pending.delete(m.doc)) sync(); }),
    live.onStatus((s) => {
      if (s !== 'open') return;
      void get<{ pending?: Pending[] }>(WATCH_URL).then((r) => { pending.clear(); for (const p of r.pending ?? []) note(p); sync(); }).catch(() => undefined);
    }),
    session.onActive((c) => {
      dirtyOff?.();
      dirtyOff = c ? c.on((e) => { if (e.type === 'dirty') sync(); }) : null;
      sync();
    }),
  ];
  return {
    dispose: () => { for (const off of offs) off(); dirtyOff?.(); bar.remove(); },
    pendingFor: (doc) => pending.has(doc),
  };
}
