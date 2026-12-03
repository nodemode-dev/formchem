import { atomsOfSelection } from '../canvas/tools/common';
import type { CanvasView } from '../canvas/view';
import { findMark, linkOps, spectrumOf, yModeOps } from '../chem/spectrum-ops';
import { commands, type CommandDef } from '../commands/registry';
import type { DocumentClient } from '../engine/client-api';
import { isFragment, type Id, type SpectrumObject } from '../engine/model';
import { spectraApi, type SpectrumExportFormat, type YMode } from '../engine/spectra-api';
import { t } from '../i18n';
import { post } from '../io/api';
import { linkSpectrumMark, openSpectrumEditor, setSpectrumEditorMode, spectrumEditorMark, spectrumEditorRange, spectrumEditorTarget } from '../ui/spectrum-panel';
import { toast } from '../ui/toast';
import { safeFileName, saveFile } from './save-file';
import { importSpectrumFile, type SpectrumImportDeps } from './spectrum-import';

export interface SpectrumCommandDeps extends SpectrumImportDeps {
  view: CanvasView;
  homeOpen(): boolean;
}

const NEED_SPECTRUM = 'Select a spectrum first';
const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));
const fail = (what: string) => (e: unknown): void => { toast(`${t(what)}: ${errText(e)}`, 'error'); };
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const numOf = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);

function chosen(view: CanvasView, params?: Record<string, unknown>): { client: DocumentClient; obj: SpectrumObject } | null {
  const client = view.client;
  if (!client) return null;
  const asked = str(params?.object);
  if (asked) {
    const o = spectrumOf(client.doc, asked);
    if (!o) throw new Error(`no spectrum with id ${asked}`);
    return { client, obj: o };
  }
  const sel = view.selection();
  const picked = [...sel.objects].map((id) => spectrumOf(client.doc, id)).filter((o): o is SpectrumObject => !!o);
  if (picked.length === 1) return { client, obj: picked[0] };
  const open = spectrumOf(client.doc, spectrumEditorTarget());
  if (open) return { client, obj: open };
  if (!picked.length) {
    const page = view.page();
    const all = (page?.order ?? []).map((id) => spectrumOf(client.doc, id)).filter((o): o is SpectrumObject => !!o);
    if (all.length === 1) return { client, obj: all[0] };
  }
  return null;
}

function need(view: CanvasView, params?: Record<string, unknown>): { client: DocumentClient; obj: SpectrumObject } {
  const c = chosen(view, params);
  if (!c) throw new Error(NEED_SPECTRUM);
  return c;
}

function rangeOf(params: Record<string, unknown> | undefined, obj: SpectrumObject): { from: number; to: number } | null {
  const from = numOf(params?.from), to = numOf(params?.to);
  if (from !== undefined && to !== undefined) return { from, to };
  if (spectrumEditorTarget() === obj.id) return spectrumEditorRange();
  const v = obj.view;
  return v?.x_from !== undefined && v.x_to !== undefined ? { from: v.x_from, to: v.x_to } : null;
}

async function pickPeaks(view: CanvasView, params?: Record<string, unknown>): Promise<string> {
  const { client, obj } = need(view, params);
  const done = await spectraApi.pickPeaks(client, obj, rangeOf(params, obj), { threshold: numOf(params?.threshold), replace: params?.replace === true });
  const text = !done.changed ? t('No new peaks in that range.') : done.skipped ? t(`Peaks picked: ${done.count} (already there: ${done.skipped})`) : t(`Peaks picked: ${done.count}`);
  toast(text);
  return text;
}

async function integrate(view: CanvasView, params?: Record<string, unknown>): Promise<string | undefined> {
  const { client, obj } = need(view, params);
  if (obj.technique !== 'nmr') throw new Error('Integrals are for NMR spectra');
  const from = numOf(params?.from), to = numOf(params?.to);
  if (from === undefined || to === undefined) {
    openSpectrumEditor(obj.id);
    setSpectrumEditorMode('integrate');
    toast(t('Drag across a range in the Spectrum editor to integrate it.'));
    return undefined;
  }
  const done = await spectraApi.integrate(client, obj, { from, to }, numOf(params?.value));
  return done.changed ? `Integrated ${from} to ${to}` : 'Nothing to integrate in that range';
}

function linkPeak(view: CanvasView, params?: Record<string, unknown>): string | undefined {
  const { client, obj } = need(view, params);
  const mark = str(params?.peak) ?? str(params?.mark) ?? spectrumEditorMark();
  if (!mark || !findMark(obj, mark)) throw new Error('Select a peak, integral or multiplet in the Spectrum editor first');
  const atoms = Array.isArray(params?.atoms) ? params.atoms.filter((a): a is string => typeof a === 'string') : null;
  let frag = str(params?.fragment);
  if (atoms?.length) {
    if (!frag) frag = Object.values(client.doc.objects).find((o) => isFragment(o) && atoms.every((a) => a in o.atoms))?.id;
    const f = frag ? client.doc.objects[frag] : undefined;
    if (!isFragment(f) || !atoms.every((a) => a in f.atoms)) throw new Error('The atoms must all belong to one structure');
    client.commit(t('Link Peak to Atoms'), linkOps(obj, mark, { object: f.id, atoms }));
    return `Linked ${mark} to ${atoms.length} atoms of ${f.id}`;
  }
  const groups = [...atomsOfSelection(client.doc, view.selection(), false).entries()].filter(([, s]) => s.size);
  if (groups.length === 1) {
    const [fid, set] = groups[0];
    client.commit(t('Link Peak to Atoms'), linkOps(obj, mark, { object: fid, atoms: [...set] }));
    return `Linked ${mark} to ${set.size} atoms of ${fid}`;
  }
  openSpectrumEditor(obj.id);
  linkSpectrumMark(mark);
  return undefined;
}

function unlink(view: CanvasView, params?: Record<string, unknown>): string {
  const { client, obj } = need(view, params);
  const mark = str(params?.peak) ?? str(params?.mark) ?? spectrumEditorMark();
  const found = mark ? findMark(obj, mark) : null;
  if (!mark || !found) throw new Error('Select a peak, integral or multiplet in the Spectrum editor first');
  if (!found.mark.atoms) return 'It was not linked';
  client.commit(t('Unlink Peak'), linkOps(obj, mark, null));
  return `Unlinked ${mark}`;
}

function yMode(view: CanvasView, params?: Record<string, unknown>): string {
  const { client, obj } = need(view, params);
  if (obj.technique !== 'ir' && obj.technique !== 'uvvis' && obj.technique !== 'raman') throw new Error('Only IR, Raman and UV-Vis spectra switch between transmittance and absorbance');
  const asked = params?.mode === 'transmittance' || params?.mode === 'absorbance' ? (params.mode as YMode) : null;
  const now = obj.view?.y_mode ?? (obj.technique === 'ir' ? 'transmittance' : 'absorbance');
  const next: YMode = asked ?? (now === 'transmittance' ? 'absorbance' : 'transmittance');
  const ops = yModeOps(obj, next);
  if (ops.length) client.commit(t('Spectrum Y Axis'), ops);
  return `Y axis: ${next}`;
}

async function exportSpectrum(view: CanvasView, params?: Record<string, unknown>): Promise<string | undefined> {
  const { client, obj } = need(view, params);
  const format: SpectrumExportFormat = params?.format === 'csv' ? 'csv' : 'jdx';
  const file = await spectraApi.exportFile(client.doc, obj, format, params?.original === true);
  const path = str(params?.path);
  if (path) {
    const out = await post<{ path: string }>('/api/files/write', { path, text: file.text });
    return `Exported the spectrum to ${out.path}`;
  }
  const ext = format === 'csv' ? 'csv' : 'jdx';
  const base = safeFileName(file.name.replace(/\.[^.]+$/, '') || client.doc.title || 'Spectrum', 'Spectrum');
  const done = await saveFile({ name: `${base}.${ext}`, mime: file.mime, data: file.text, kind: format === 'csv' ? 'CSV' : 'JCAMP-DX' });
  if (done.saved) toast(t(`Exported: ${done.name}`));
  return done.saved ? `Exported the spectrum as ${done.path ?? done.name}` : undefined;
}

export function registerSpectrumCommands(deps: SpectrumCommandDeps): () => void {
  const { view } = deps;
  const open = (): boolean => !!view.client && !deps.homeOpen();
  const has = (): boolean => {
    if (!open()) return false;
    try { return !!chosen(view); } catch { return false; }
  };
  const run = (what: string, fn: (v: CanvasView, p?: Record<string, unknown>) => unknown) => (params?: Record<string, unknown>): unknown => {
    try {
      const out = fn(view, params);
      if (out instanceof Promise) return out.catch((e: unknown) => { fail(what)(e); throw e; });
      return out;
    } catch (e) {
      fail(what)(e);
      if (params) throw e;
      return undefined;
    }
  };
  const objectParam = { object: { type: 'string' as const, description: 'Spectrum object id; default the selected spectrum or the one open in the Spectrum editor' } };
  const defs: CommandDef[] = [
    {
      id: 'open-spectrum', label: () => t('Spectrum from File...'), group: 'Insert', icon: 'spectrum', mutates: true,
      description: 'Imports a JCAMP-DX spectrum file into the active drawing (one spectrum object per data block, the file kept byte for byte), as one undo step per file. Without path it opens a file dialog.',
      params: { path: { type: 'string', description: 'Absolute path of a .jdx, .dx or .jcamp file' } },
      run: (params) => importSpectrumFile(deps, str(params?.path)).catch((e: unknown) => { fail('Could not import the spectrum')(e); if (params?.path) throw e; return undefined; }),
    },
    {
      id: 'edit-spectrum', label: () => t('Edit Spectrum...'), group: 'Edit', icon: 'spectrum',
      description: 'Opens the Spectrum editor for the selected spectrum (the same as double-clicking it).',
      params: objectParam, when: NEED_SPECTRUM, enabled: has,
      run: run('Could not open the spectrum', (v, p) => { const c = need(v, p); openSpectrumEditor(c.obj.id); return `Opened ${c.obj.id}`; }),
    },
    {
      id: 'pick-peaks', label: () => t('Pick Peaks'), group: 'Spectrum', icon: 'peakPick', mutates: true,
      description: 'Finds the peaks of a spectrum in a range (default the range shown) and adds them to its peak list, skipping peaks already there, as one undo step.',
      params: { ...objectParam, from: { type: 'number', description: 'Range start in the x unit (cm-1, nm, m/z, ppm)' }, to: { type: 'number', description: 'Range end in the x unit' }, threshold: { type: 'number', description: 'Optional detection threshold in y units' }, replace: { type: 'boolean', description: 'Replace the peak list instead of adding to it' } },
      when: NEED_SPECTRUM, enabled: has, run: run('Could not pick peaks', pickPeaks),
    },
    {
      id: 'integrate', label: () => t('Integrate'), group: 'Spectrum', icon: 'integral', mutates: true,
      description: 'Adds an NMR integral over a range, scaled like the existing integrals (or to value, rescaling the rest), as one undo step. Without from and to it switches the Spectrum editor to its integrate tool.',
      params: { ...objectParam, from: { type: 'number', description: 'Range start in ppm' }, to: { type: 'number', description: 'Range end in ppm' }, value: { type: 'number', description: 'Value this integral should read, for example a proton count' } },
      when: NEED_SPECTRUM, enabled: has, run: run('Could not integrate', integrate),
    },
    {
      id: 'link-peak-to-atoms', label: () => t('Link Peak to Atoms'), group: 'Spectrum', icon: 'link', mutates: true,
      description: 'Links a peak, integral or multiplet to atoms of a structure, as one undo step. Without atoms it uses the selected atoms, or waits for the person to click atoms in the drawing.',
      params: { ...objectParam, peak: { type: 'string', description: 'Peak, integral or multiplet id; default the one selected in the Spectrum editor' }, fragment: { type: 'string', description: 'Structure (fragment) id the atoms belong to' }, atoms: { type: 'array', description: 'Atom ids' } },
      when: NEED_SPECTRUM, enabled: has, run: run('Could not link the peak', linkPeak),
    },
    {
      id: 'unlink', label: () => t('Unlink Peak'), group: 'Spectrum', icon: 'unlink', mutates: true,
      description: 'Removes the atom link of a peak, integral or multiplet, as one undo step.',
      params: { ...objectParam, peak: { type: 'string', description: 'Peak, integral or multiplet id; default the one selected in the Spectrum editor' } },
      when: NEED_SPECTRUM, enabled: has, run: run('Could not unlink the peak', unlink),
    },
    {
      id: 'spectrum-y-mode', label: () => t('Transmittance or Absorbance'), group: 'Spectrum',
      description: 'Shows an IR, Raman or UV-Vis spectrum as transmittance or absorbance (toggles without mode), as one undo step.',
      params: { ...objectParam, mode: { type: 'string', enum: ['transmittance', 'absorbance'], description: 'Y axis to show; leave out to toggle' } },
      when: NEED_SPECTRUM, enabled: has, run: run('Could not change the y axis', yMode),
    },
    {
      id: 'export-spectrum', label: () => t('Export Spectrum...'), group: 'Spectrum', icon: 'download',
      description: 'Saves a spectrum as JCAMP-DX (with its peak table when it has peaks) or as CSV of every point, through the engine.',
      params: { ...objectParam, format: { type: 'string', enum: ['jdx', 'csv'], description: 'File format, default jdx' }, original: { type: 'boolean', description: 'With jdx: the original imported file untouched' }, path: { type: 'string', description: 'Absolute path to write; leave out to ask' } },
      when: NEED_SPECTRUM, enabled: has, run: run('Could not export the spectrum', exportSpectrum),
    },
  ];
  return commands.register(...defs);
}

export const SPECTRUM_COMMAND_IDS: readonly Id[] = ['open-spectrum', 'edit-spectrum', 'pick-peaks', 'integrate', 'link-peak-to-atoms', 'unlink', 'spectrum-y-mode', 'export-spectrum'];
