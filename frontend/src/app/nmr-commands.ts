import { objectBounds } from '../canvas/hit';
import { fragmentsTouched, isEmpty, makeSelection } from '../canvas/selection';
import type { CanvasView } from '../canvas/view';
import { spectrumOf } from '../chem/spectrum-ops';
import { commands, type CommandDef } from '../commands/registry';
import type { DocumentClient } from '../engine/client-api';
import { isFragment, type Id, type SpectrumObject } from '../engine/model';
import { nmrApi, type NmrNucleus, type NmrPrediction } from '../engine/nmr-api';
import { t } from '../i18n';
import { spectrumEditorTarget } from '../ui/spectrum-panel';
import { toast } from '../ui/toast';

export interface NmrCommandDeps {
  view: CanvasView;
  homeOpen(): boolean;
}

const NEED_STRUCTURE = 'Select one structure first';
const NEED_PREDICTED = 'Select a predicted spectrum first';
const ARRIVE_MS = 3000;
const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

function structureOf(view: CanvasView, params?: Record<string, unknown>): Id | null {
  const doc = view.client?.doc;
  if (!doc) return null;
  const asked = str(params?.object);
  if (asked) return isFragment(doc.objects[asked]) ? asked : null;
  const sel = view.selection();
  if (!isEmpty(sel)) {
    const ids = new Set<Id>(fragmentsTouched(sel));
    for (const id of sel.objects) {
      const o = doc.objects[id];
      if (isFragment(o)) ids.add(id);
      else if (o?.kind === 'spectrum' && 'predicted' in o.source && isFragment(doc.objects[o.source.predicted.fragment])) ids.add(o.source.predicted.fragment);
    }
    if (ids.size) return ids.size === 1 ? [...ids][0] : null;
  }
  const all = (view.page()?.order ?? []).filter((id) => { const o = doc.objects[id]; return isFragment(o) && Object.keys(o.atoms).length > 0; });
  return all.length === 1 ? all[0] : null;
}

const isPredicted = (o: SpectrumObject | null): o is SpectrumObject => !!o && 'predicted' in o.source;

function predictedOf(view: CanvasView, params?: Record<string, unknown>): SpectrumObject | null {
  const doc = view.client?.doc;
  if (!doc) return null;
  const asked = str(params?.object);
  if (asked) { const o = spectrumOf(doc, asked); return isPredicted(o) ? o : null; }
  const picked = [...view.selection().objects].map((id) => spectrumOf(doc, id)).filter(isPredicted);
  if (picked.length === 1) return picked[0];
  const open = spectrumOf(doc, spectrumEditorTarget());
  return isPredicted(open) ? open : null;
}

function arrived(client: DocumentClient, id: Id): Promise<boolean> {
  if (client.doc.objects[id]) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => { off(); resolve(false); }, ARRIVE_MS);
    const off = client.on(() => {
      if (!client.doc.objects[id]) return;
      window.clearTimeout(timer);
      off();
      resolve(true);
    });
  });
}

const how = (p: NmrPrediction): string => `${p.method} ${p.version}`;

async function predict(view: CanvasView, nucleus: NmrNucleus, params?: Record<string, unknown>): Promise<string> {
  const client = view.client;
  const frag = structureOf(view, params);
  if (!client || !frag) throw new Error(NEED_STRUCTURE);
  const frequency = typeof params?.frequency === 'number' && Number.isFinite(params.frequency) ? params.frequency : undefined;
  const done = await nmrApi.predictSpectrum(client.id, frag, nucleus, frequency);
  if (view.client === client && await arrived(client, done.id)) {
    view.setSelection(makeSelection([], [], [done.id]));
    const box = objectBounds(client.doc, done.id);
    if (box) view.reveal(box);
  }
  const p = done.prediction;
  toast(nucleus === '1H' ? t(`Predicted 1H NMR spectrum added (${how(p)})`) : t(`Predicted 13C NMR spectrum added (${how(p)})`));
  return [`Added predicted ${nucleus} NMR spectrum ${done.id} for ${frag} (${how(p)}, ${p.frequency} MHz).`, p.journal, ...p.warnings.map((w) => `Note: ${w.text}`)].join('\n');
}

async function refresh(view: CanvasView, params?: Record<string, unknown>): Promise<string> {
  const client = view.client;
  const obj = predictedOf(view, params);
  if (!client || !obj) throw new Error(NEED_PREDICTED);
  const done = await nmrApi.refresh(client.id, obj.id);
  const text = done.changed ? t(`Predicted spectrum refreshed (${how(done.prediction)})`) : t('The predicted spectrum is up to date.');
  toast(text);
  return done.changed ? `Refreshed ${obj.id} (${how(done.prediction)}).\n${done.prediction.journal}` : `${obj.id} was already up to date.`;
}

export function registerNmrCommands(deps: NmrCommandDeps): () => void {
  const { view } = deps;
  const open = (): boolean => !!view.client && !deps.homeOpen();
  const run = (what: string, fn: (p?: Record<string, unknown>) => Promise<string>) => (params?: Record<string, unknown>): Promise<string | undefined> =>
    fn(params).catch((e: unknown) => {
      toast(`${t(what)}: ${errText(e)}`, 'error');
      if (params) throw e;
      return undefined;
    });
  const params = {
    object: { type: 'string' as const, description: 'Fragment id of the structure; default the selected structure, or the only one on the page' },
    frequency: { type: 'number' as const, description: 'Spectrometer frequency in MHz (default 400 for 1H, 100 for 13C)' },
  };
  const predictDef = (nucleus: NmrNucleus, id: string, label: string): CommandDef => ({
    id, label: () => t(label), group: 'Analysis', icon: 'spectrum', mutates: true,
    description: nucleus === '1H'
      ? 'Adds a predicted 1H NMR spectrum of the selected structure beside it, as one undo step: a spectrum object computed by FormChem\'s own increment rules (no shift database), whose multiplets and integrals are linked to the structure\'s atoms, titled with the method, version and frequency. The curve is recomputed from the structure, never stored.'
      : 'Adds a predicted 13C NMR spectrum of the selected structure beside it, as one undo step: a spectrum object computed by FormChem\'s own increment rules (no shift database), whose peaks are linked to the structure\'s atoms, titled with the method, version and frequency. The curve is recomputed from the structure, never stored.',
    params, when: NEED_STRUCTURE, enabled: () => open() && !!structureOf(view),
    run: run('Could not predict the spectrum', (p) => predict(view, nucleus, p)),
  });
  const defs: CommandDef[] = [
    predictDef('1H', 'predict-nmr-1h', 'Predict 1H NMR Spectrum'),
    predictDef('13C', 'predict-nmr-13c', 'Predict 13C NMR Spectrum'),
    {
      id: 'nmr-refresh', label: () => t('Refresh Predicted Spectrum'), group: 'Analysis', icon: 'refresh', mutates: true,
      description: 'Recomputes the multiplets, integrals or peaks of a predicted spectrum after its structure changed, with the running predictor version, as one undo step; nothing changes when it is up to date.',
      params: { object: { type: 'string', description: 'Predicted spectrum id; default the selected one or the one open in the Spectrum editor' } },
      when: NEED_PREDICTED, enabled: () => open() && !!predictedOf(view),
      run: run('Could not refresh the spectrum', (p) => refresh(view, p)),
    },
  ];
  return commands.register(...defs);
}
