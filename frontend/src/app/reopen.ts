import { session } from '../engine/session';

const KEY = 'formchem.openDrawings';

interface Kept { ids: string[]; active: string | null }

function reloaded(): boolean {
  const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  return !!entry && entry.type !== 'navigate';
}

function kept(): Kept | null {
  if (!reloaded()) return null;
  try {
    const found = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<Kept> | null;
    const ids = Array.isArray(found?.ids) ? found.ids.filter((id): id is string => typeof id === 'string') : [];
    return ids.length ? { ids, active: typeof found?.active === 'string' ? found.active : null } : null;
  } catch { return null; }
}

function keep(): void {
  try { sessionStorage.setItem(KEY, JSON.stringify({ ids: session.documents.map((c) => c.id), active: session.active?.id ?? null })); } catch { return; }
}

export function reopenDrawings(none: () => void): void {
  const found = kept();
  const watch = (): void => { session.onDocuments(keep); session.onActive(keep); };
  if (!found) {
    watch();
    none();
    return;
  }
  void Promise.all(found.ids.map((id) => session.attach(id).then(() => id).catch(() => null))).then((ids) => {
    const open = ids.filter((id): id is string => id !== null);
    if (open.length && !session.active) session.activate(found.active && open.includes(found.active) ? found.active : open[open.length - 1]);
    watch();
    if (!session.active) none();
  });
}
