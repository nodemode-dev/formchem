import { inTauri } from '../ui/dom';

declare global {
  interface Window { __formchemOpen?: (paths: unknown) => void }
}

const PARAM = 'open';

const pathsOf = (raw: unknown): string[] => (Array.isArray(raw) ? raw : [raw]).filter((p): p is string => typeof p === 'string' && p.trim() !== '');

function takeLaunchPaths(): string[] {
  const url = new URL(location.href);
  const found = url.searchParams.getAll(PARAM);
  if (!found.length) return [];
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
  return found;
}

export function registerSystemOpen(open: (path: string) => Promise<unknown> | void, shown?: () => void): () => void {
  if (!inTauri() && document.documentElement.getAttribute('data-platform') !== 'android') return () => undefined;
  let queue: Promise<void> = Promise.resolve();
  const take = (raw: unknown): void => {
    for (const path of pathsOf(raw)) {
      queue = queue.then(() => open(path)).then((opened) => { if (opened) shown?.(); }, () => undefined);
    }
  };
  take(takeLaunchPaths());
  window.__formchemOpen = take;
  return () => { if (window.__formchemOpen === take) delete window.__formchemOpen; };
}
