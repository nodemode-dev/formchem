import { fragmentsTouched, isEmpty } from '../canvas/selection';
import { commands } from '../commands/registry';
import type { FormChemDocument, Id } from '../engine/model';
import { STANDARDISE_STEPS, standardiseApi, type StandardiseResult } from '../engine/standardise-api';
import { language, t } from '../i18n';
import { askStandardise } from '../ui/standardise-dialog';
import { toast } from '../ui/toast';
import type { ChemHost } from './chem-commands';

export interface StandardiseDeps { host: ChemHost; homeOpen(): boolean }

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

function fragmentsIn(doc: FormChemDocument, ids: Iterable<Id>, out: Id[] = [], seen = new Set<Id>()): Id[] {
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const o = doc.objects[id];
    if (o?.kind === 'fragment' && Object.keys(o.atoms).length) out.push(id);
    else if (o?.kind === 'group') fragmentsIn(doc, o.children, out, seen);
  }
  return out;
}

function targets(host: ChemHost): { ids: Id[]; page: boolean } {
  const doc = host.client?.doc;
  if (!doc) return { ids: [], page: true };
  const sel = host.selection();
  if (!isEmpty(sel)) {
    const ids = fragmentsIn(doc, [...fragmentsTouched(sel), ...sel.objects]);
    if (ids.length) return { ids, page: false };
  }
  return { ids: fragmentsIn(doc, host.page()?.order ?? []), page: true };
}

function stepsOf(v: unknown): string[] | null {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,]+/) : null;
  const out = list?.filter((s): s is string => typeof s === 'string' && s.trim() !== '').map((s) => s.trim()) ?? [];
  return out.length ? out : null;
}

function summary(res: StandardiseResult): string {
  const changed = res.steps.filter((s) => s.changed).map((s) => (language() === 'en' ? s.label.toLowerCase() : t(s.label)));
  return `${t('Standardised')}: ${changed.join(', ')}`;
}

let busy = false;

async function apply(host: ChemHost, steps: string[] | null, ids: Id[]): Promise<boolean> {
  const client = host.client;
  if (!client || !ids.length || busy) return false;
  busy = true;
  const asked = new Map(ids.map((id) => [id, client.doc.objects[id]]));
  let res: StandardiseResult;
  try {
    res = await standardiseApi.run(client.id, ids, steps);
  } catch (e) {
    toast(`${t('Standardise')}: ${errText(e)}`, 'error');
    return false;
  } finally {
    busy = false;
  }
  if (host.client !== client || [...asked].some(([id, o]) => client.doc.objects[id] !== o)) {
    toast(t('The drawing changed while the engine worked; try again.'), 'error');
    return false;
  }
  if (!res.tx?.ops.length) {
    toast(t('Already standard: nothing to change.'));
    return true;
  }
  if (!client.commit(t('Standardise'), res.tx.ops)) return false;
  toast(summary(res));
  return true;
}

export async function standardiseWithDialog(host: ChemHost): Promise<void> {
  const client = host.client;
  const { ids, page } = targets(host);
  if (!client || !ids.length) { toast(t('Draw or select a structure to standardise.')); return; }
  let steps: string[] | null;
  try {
    steps = await askStandardise({ page, count: ids.length, preview: (chosen, signal) => standardiseApi.run(client.id, ids, chosen, signal) });
  } catch (e) {
    toast(`${t('Standardise')}: ${errText(e)}`, 'error');
    return;
  }
  if (steps) await apply(host, steps, ids);
  host.focus();
}

export function registerStandardiseCommand(deps: StandardiseDeps): () => void {
  const { host } = deps;
  const open = (): boolean => !!host.client && !deps.homeOpen();
  return commands.register({
    id: 'standardise',
    label: () => t('Standardise...'),
    group: 'Structure',
    icon: 'magic',
    mutates: true,
    description: 'Standardises the selected structures (or every structure on the page) together as one undo step: clean-up, functional group normalisation, salt and solvent removal, neutralisation and the other chosen steps. Without steps a dialog shows each step and the SMILES before and after.',
    params: { steps: { type: 'array', description: `Steps to run, from ${STANDARDISE_STEPS.join(', ')}, or default for the default set; they always run in that order. Leave out to open the dialog.`, example: '["salts", "neutralise"]' } },
    when: 'Open or create a drawing first',
    enabled: open,
    run: (p) => {
      const steps = stepsOf(p?.steps);
      if (!steps) return standardiseWithDialog(host);
      return apply(host, steps, targets(host).ids);
    },
  });
}
