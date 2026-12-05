import { fragmentsTouched, isEmpty } from '../canvas/selection';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import { docUrl } from '../engine/client';
import type { DocumentClient } from '../engine/client-api';
import type { Id } from '../engine/model';
import { untilRev } from '../engine/three-api';
import { t } from '../i18n';
import { get, post } from '../io/api';
import { live } from '../io/live';
import { toast } from '../ui/toast';

export type XtbKind = 'optimise' | 'single' | 'crest';
export type XtbMethod = 'gfn2' | 'gfnff';
export type JobState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'timeout';

export interface ProgramFound {
  program: string;
  title: string;
  path: string | null;
  how: string;
  state: 'runs' | 'broken' | 'missing' | 'bad_setting';
  version: string | null;
  banner: string;
  message: string;
  home: string;
  licence: string;
  looked: string[];
}

export interface XtbSettings { xtb: string; crest: string; threads: number | null; threadsUsed: number }
export interface XtbStatus {
  xtb: ProgramFound;
  crest: ProgramFound;
  settings: XtbSettings;
  solvents: Array<{ id: string; label: string }>;
  methods: Array<{ id: XtbMethod; label: string }>;
  levels: string[];
  limits: { xtb: number; crest: number; max: number };
}

export interface XtbConformer {
  id: Id;
  energy: number | null;
  relative: number | null;
  energy_eh: number | null;
  gap_ev: number | null;
  converged: boolean | null;
  population: number | null;
  label: string;
}

export interface XtbWarning { code?: string; text: string }
export interface XtbJob {
  id: string;
  kind: XtbKind;
  title: string;
  state: JobState;
  doc: Id;
  object: Id;
  label: string;
  elapsed: number;
  limit: number;
  stage: string;
  cycle: number | null;
  step: number;
  steps: number;
  tail: string[];
  error: string;
  folder: string | null;
  command: string;
  conformers: XtbConformer[];
  report: { warnings?: XtbWarning[]; kept?: number; found?: number; built?: boolean; seconds?: number };
  changed?: boolean;
  rev?: number;
}

export interface XtbAsk {
  method: XtbMethod;
  charge: number;
  uhf: number;
  solvent: string;
  level?: string;
  scope?: 'shown' | 'all';
  ewin?: number;
  keep?: number;
  threads?: number;
  limit: number;
}

const withClient = (body: Record<string, unknown>): Record<string, unknown> => (live.clientId ? { ...body, client: live.clientId } : body);

export const xtbApi = {
  status: (fresh = false, signal?: AbortSignal): Promise<XtbStatus> => get<XtbStatus>(`/api/xtb/status${fresh ? '?fresh=true' : ''}`, signal),
  saveSettings: (patch: Partial<Pick<XtbSettings, 'xtb' | 'crest' | 'threads'>>): Promise<XtbStatus> => post<XtbStatus>('/api/xtb/settings', patch),
  start: (doc: Id, kind: XtbKind, object: Id, ask: XtbAsk): Promise<XtbJob> =>
    post<XtbJob>(docUrl(doc, `xtb/${kind}`), withClient({ object, ...ask, solvent: ask.solvent || 'none' })),
  job: (id: string, signal?: AbortSignal): Promise<XtbJob> => get<XtbJob>(`/api/xtb/jobs/${encodeURIComponent(id)}`, signal),
  cancel: (id: string): Promise<XtbJob> => post<XtbJob>(`/api/xtb/jobs/${encodeURIComponent(id)}/cancel`, {}),
};

export const jobRunning = (job: XtbJob | null): boolean => !!job && (job.state === 'queued' || job.state === 'running');

export interface XtbTarget { client: DocumentClient; object: Id; conformers: number; charge: number; uhf: number }

export interface XtbDeps { view: CanvasView; homeOpen(): boolean }

export const XTB_COMMAND_IDS: readonly string[] = ['xtb-optimise', 'crest-conformers'];

export function registerXtbCommands(deps: XtbDeps): () => void {
  const { view } = deps;
  const open = (): boolean => !!view.client && !deps.homeOpen();

  const target = (): XtbTarget | null => {
    const client = view.client;
    if (!client) return null;
    const doc = view.doc;
    const sel = view.selection();
    let fid: Id | null = null;
    if (!isEmpty(sel)) {
      for (const id of [...fragmentsTouched(sel), ...sel.objects]) {
        const o = doc.objects[id];
        if (o?.kind === 'fragment' && Object.keys(o.atoms).length) { fid = id; break; }
        if (o?.kind === 'model3d' && 'fragment' in o.source) { fid = o.source.fragment; break; }
      }
    }
    if (!fid) {
      const frags = (view.page()?.order ?? []).filter((id) => doc.objects[id]?.kind === 'fragment');
      fid = frags.length === 1 ? frags[0] : null;
    }
    const frag = fid ? doc.objects[fid] : null;
    if (!fid || frag?.kind !== 'fragment') return null;
    let charge = 0, uhf = 0;
    for (const a of Object.values(frag.atoms)) {
      charge += a.charge ?? 0;
      uhf += a.radical === 'doublet' ? 1 : a.radical === 'triplet' ? 2 : 0;
    }
    return { client, object: fid, conformers: frag.conformers?.length ?? 0, charge, uhf };
  };

  const dialog = (kind: 'xtb' | 'crest') => async (params?: Record<string, unknown>): Promise<unknown> => {
    const where = target();
    if (!where) { toast(t('Select a structure first.')); return null; }
    const m = await import('../ui/xtb-dialog');
    if (params && Object.keys(params).length) return runDirect(where, kind === 'crest' ? 'crest' : params.single_point === true ? 'single' : 'optimise', params);
    m.openXtbDialog(kind, where);
    return null;
  };

  async function runDirect(where: XtbTarget, kind: XtbKind, params: Record<string, unknown>): Promise<unknown> {
    const num = (k: string, d: number): number => (typeof params[k] === 'number' && Number.isFinite(params[k]) ? params[k] as number : d);
    const ask: XtbAsk = {
      method: params.method === 'gfnff' ? 'gfnff' : 'gfn2', charge: num('charge', where.charge), uhf: num('uhf', where.uhf),
      solvent: typeof params.solvent === 'string' ? params.solvent : '', limit: num('limit', kind === 'crest' ? 3600 : 600),
      ...(kind === 'crest' ? { ewin: num('ewin', 6), keep: num('keep', 20) } : { level: typeof params.level === 'string' ? params.level : 'normal' }),
    };
    try {
      let job = await xtbApi.start(where.client.id, kind, where.object, ask);
      while (jobRunning(job)) {
        await new Promise((r) => window.setTimeout(r, 700));
        job = await xtbApi.job(job.id);
      }
      if (job.state !== 'done') return { state: job.state, error: job.error, tail: job.tail };
      if (typeof job.rev === 'number') await untilRev(where.client, job.rev);
      return { state: job.state, label: job.label, conformers: job.conformers, warnings: (job.report.warnings ?? []).map((w) => w.text) };
    } catch (e) {
      toast(t(e instanceof Error ? e.message : String(e)), 'error');
      throw e;
    }
  }

  const need = 'Open a drawing and select a structure';
  const defs: CommandDef[] = [
    {
      id: 'xtb-optimise', label: () => t('Optimise with xtb...'), group: '3D', icon: 'model3d', mutates: true,
      description: 'Optimises the selected structure\'s shown conformer with xtb (GFN2-xTB or GFN-FF, optional ALPB implicit solvent), or computes a single point energy, and stores the result as its conformers in one undo step. xtb is not part of FormChem: it runs when installed on PATH or at the path set in Preferences > 3D. With parameters it runs without the dialog and waits for the result.',
      params: {
        method: { type: 'string', enum: ['gfn2', 'gfnff'], description: 'GFN2-xTB or GFN-FF' },
        single_point: { type: 'boolean', description: 'Energy only, no optimisation' },
        charge: { type: 'integer', min: -20, max: 20, description: 'Total charge' },
        uhf: { type: 'integer', min: 0, max: 30, description: 'Unpaired electrons' },
        solvent: { type: 'string', description: 'ALPB solvent such as water, or none', example: 'water' },
        level: { type: 'string', enum: ['crude', 'sloppy', 'loose', 'lax', 'normal', 'tight', 'vtight', 'extreme'], description: 'Optimisation level' },
        limit: { type: 'number', min: 1, max: 604800, description: 'Time limit in seconds' },
      },
      when: need, enabled: open, run: dialog('xtb'),
    },
    {
      id: 'crest-conformers', label: () => t('Conformer Search with CREST...'), group: '3D', icon: 'model3d', mutates: true,
      description: 'Searches conformers of the selected structure with CREST (GFN2-xTB or GFN-FF metadynamics, optional ALPB implicit solvent) and replaces its conformers with the ensemble within the energy window, as one undo step. CREST is not part of FormChem: it runs when installed on PATH or at the path set in Preferences > 3D. With parameters it runs without the dialog and waits for the result.',
      params: {
        method: { type: 'string', enum: ['gfn2', 'gfnff'], description: 'GFN2-xTB or GFN-FF' },
        charge: { type: 'integer', min: -20, max: 20, description: 'Total charge' },
        uhf: { type: 'integer', min: 0, max: 30, description: 'Unpaired electrons' },
        solvent: { type: 'string', description: 'ALPB solvent such as water, or none', example: 'water' },
        ewin: { type: 'number', min: 0.1, max: 100, description: 'Energy window in kcal/mol' },
        keep: { type: 'integer', min: 1, max: 200, description: 'Most conformers kept' },
        limit: { type: 'number', min: 1, max: 604800, description: 'Time limit in seconds' },
      },
      when: need, enabled: open, run: dialog('crest'),
    },
  ];
  return commands.register(...defs);
}
