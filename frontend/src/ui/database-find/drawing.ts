import { fragmentsTouched, isEmpty } from '../../canvas/selection';
import type { Selection } from '../../canvas/types';
import type { StructureInput } from '../../engine/database-api';
import { session } from '../../engine/session';
import { t } from '../../i18n';
import { get } from '../../io/api';

export interface DrawingSource {
  readonly client: { id: string } | null;
  page(): { id: string } | null;
  selection(): Selection;
}

export interface DrawnStructure { structure: StructureInput; scope: 'selection' | 'page'; atoms: number }

let source: DrawingSource | null = null;

export function setFindDrawing(view: DrawingSource | null): void { source = view; }

const atomCount = (molfile: string): number => {
  const counts = molfile.split('\n')[3] ?? '';
  if (/V3000/.test(counts)) {
    const m = /M {2}V30 COUNTS (\d+)/.exec(molfile);
    return m ? Number(m[1]) : 0;
  }
  return Number(counts.slice(0, 3)) || 0;
};

export async function drawingStructure(): Promise<DrawnStructure | null> {
  const client = source?.client ?? session.active;
  if (!client) return null;
  const page = source?.page() ?? null;
  const sel = source?.selection();
  const ids = sel && !isEmpty(sel) ? [...new Set([...fragmentsTouched(sel), ...sel.objects])] : [];
  const q = new URLSearchParams({ format: 'molfile', scope: ids.length ? 'selection' : 'page', as: 'json' });
  if (page) q.set('page', page.id);
  if (ids.length) q.set('ids', ids.join(','));
  const out = await get<{ text: string | null }>(`/api/documents/${encodeURIComponent(client.id)}/export?${q.toString()}`);
  const molfile = out.text ?? '';
  const atoms = atomCount(molfile);
  if (!molfile.trim() || !atoms) return null;
  return { structure: { molfile }, scope: ids.length ? 'selection' : 'page', atoms };
}

export const drawnLabel = (d: DrawnStructure): string =>
  d.scope === 'selection' ? t(`The selection in the drawing (${d.atoms} atoms)`) : t(`The whole drawing (${d.atoms} atoms)`);
