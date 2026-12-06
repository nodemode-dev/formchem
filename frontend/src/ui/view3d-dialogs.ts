import { FORCE_FIELDS, methodLabel, type ForceField, type ScanAnswer } from '../engine/three-api';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, q, setDisabled, setText } from './dom';
import { ScanPlot } from './scan-plot';

export interface ConformerAsk { n: number; window: number; method: ForceField; seed?: number; threads?: number }
export interface ScanAsk { start: number; end: number; step: number; method: ForceField; store: boolean; relaxed: boolean }
export const CONFORMER_MAX = 5000;
export const DEFAULT_SEED = 61453;

const methodSelect = (value: ForceField): HTMLSelectElement => {
  const s = el<HTMLSelectElement>(`<select class="fc-input">${FORCE_FIELDS.map((m) => `<option value="${m}">${m}</option>`).join('')}</select>`);
  s.value = value;
  return s;
};

const numberInput = (value: number, min: number, max: number, step: number): HTMLInputElement =>
  el<HTMLInputElement>(`<input class="fc-input" type="number" inputmode="decimal" value="${value}" min="${min}" max="${max}" step="${step}">`);

const clampNum = (input: HTMLInputElement, lo: number, hi: number, fallback: number): number => {
  const v = Number(input.value);
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
};

class ConformersDialog extends Dialog {
  private readonly n = numberInput(50, 1, CONFORMER_MAX, 1);
  private readonly win = numberInput(10, 0.1, 100, 0.5);
  private readonly method = methodSelect('MMFF94');
  private readonly seed = numberInput(DEFAULT_SEED, 0, 2147483647, 1);
  private readonly threads = numberInput(0, 0, 64, 1);
  private resolve: ((v: ConformerAsk | null) => void) | null = null;

  constructor() {
    super(t('Conformers'), 380);
    this.field(t('Conformers to generate'), this.n);
    this.field(t('Energy window (kcal/mol)'), this.win);
    this.field(t('Force field'), this.method);
    this.field(t('Random seed'), this.seed);
    this.field(t('Threads (0 for every core)'), this.threads);
    const note = el('<p class="fc-note"></p>');
    setText(note, t(`ETKDG embedding (the same seed gives the same conformers), near duplicates pruned at 0.5 Å heavy-atom RMSD, each minimised; up to ${CONFORMER_MAX}, cancellable from the 3D View with the conformers made so far kept; the lowest becomes the shown conformer.`));
    this.body.appendChild(note);
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.button(t('Generate'), 'primary', () => {
      const threads = Math.round(clampNum(this.threads, 0, 64, 0));
      this.finish({ n: Math.round(clampNum(this.n, 1, CONFORMER_MAX, 50)), window: clampNum(this.win, 0.1, 100, 10), method: this.method.value as ForceField,
        seed: Math.round(clampNum(this.seed, 0, 2147483647, DEFAULT_SEED)), threads: threads || undefined });
    });
    this.onClose = () => this.finish(null);
    this.body.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); q<HTMLButtonElement>(this.foot, '.fc-btn-primary').click(); } });
  }

  ask(method: ForceField): Promise<ConformerAsk | null> {
    this.resolve?.(null);
    this.method.value = method;
    this.open(this.n);
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: ConformerAsk | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let conformersDialog: ConformersDialog | null = null;

export function askConformers(method: ForceField): Promise<ConformerAsk | null> {
  conformersDialog ??= new ConformersDialog();
  return conformersDialog.ask(method);
}

export interface ScanHost {
  atoms: string;
  method: ForceField;
  run(ask: ScanAsk, signal: AbortSignal): Promise<ScanAnswer>;
  show(index: number, answer: ScanAnswer): void;
}

class ScanDialog extends Dialog {
  private readonly atoms = el('<p class="fc-v3d-scan-atoms" translate="no"></p>');
  private readonly start = numberInput(-180, -180, 180, 5);
  private readonly end = numberInput(180, -180, 180, 5);
  private readonly step = numberInput(10, 1, 90, 1);
  private readonly method = methodSelect('MMFF94');
  private readonly store = el<HTMLInputElement>('<input type="checkbox">');
  private readonly rigid = el<HTMLInputElement>('<input type="checkbox">');
  private csvBtn: HTMLButtonElement | null = null;
  private readonly plot = new ScanPlot(t('Dihedral scan energy profile'));
  private readonly status = el('<p class="fc-note fc-v3d-scan-status" aria-live="polite"></p>');
  private readonly run: HTMLButtonElement;
  private host: ScanHost | null = null;
  private abort: AbortController | null = null;
  private answer: ScanAnswer | null = null;

  constructor() {
    super(t('Dihedral Scan'), 480);
    this.body.appendChild(this.atoms);
    const row = el('<div class="fc-v3d-scan-row"></div>');
    this.body.appendChild(row);
    for (const [label, input] of [[t('From (degrees)'), this.start], [t('To (degrees)'), this.end], [t('Step (degrees)'), this.step]] as const) {
      const f = el('<label class="fc-field"><span></span></label>');
      setText(q(f, 'span'), label);
      f.appendChild(input);
      row.appendChild(f);
    }
    this.field(t('Force field'), this.method);
    const keep = el('<label class="fc-check"><span></span></label>');
    keep.prepend(this.store);
    setText(q(keep, 'span'), t('Keep each point as a conformer (one undo step)'));
    this.body.appendChild(keep);
    const rigid = el('<label class="fc-check"><span></span></label>');
    rigid.prepend(this.rigid);
    setText(q(rigid, 'span'), t('Rigid: turn the bond only, no minimisation at each angle'));
    this.body.appendChild(rigid);
    const box = el('<div class="fc-v3d-scan-plot"></div>');
    box.appendChild(this.plot.svg);
    this.body.appendChild(box);
    this.body.appendChild(this.status);
    this.plot.pick((i) => { if (this.answer && this.host) this.host.show(i, this.answer); });
    this.button(t('Close'), 'ghost', () => this.close());
    this.csvBtn = this.button(t('Export CSV...'), 'ghost', () => void this.saveCsv());
    this.run = this.button(t('Run Scan'), 'primary', () => void this.go());
    this.onClose = () => { this.abort?.abort(); this.abort = null; };
  }

  openFor(host: ScanHost): void {
    this.host = host;
    this.answer = null;
    setText(this.atoms, host.atoms);
    this.method.value = host.method;
    this.plot.update([]);
    setText(this.status, t('A relaxed scan holds the dihedral at each angle and minimises everything else; a rigid scan only turns the bond.'));
    setDisabled(this.run, false);
    if (this.csvBtn) setDisabled(this.csvBtn, true);
    this.open(this.run);
  }

  private async saveCsv(): Promise<void> {
    const a = this.answer;
    if (!a?.csv) return;
    try {
      const { saveFile } = await import('../app/save-file');
      const r = await saveFile({ name: 'dihedral-scan.csv', mime: 'text/csv', data: a.csv, kind: 'CSV' });
      if (r.saved) setText(this.status, t(`Exported ${r.name}`));
    } catch (e) {
      setText(this.status, `${t('Export failed')}: ${t(e instanceof Error ? e.message : String(e))}`);
    }
  }

  private async go(): Promise<void> {
    const host = this.host;
    if (!host) return;
    const start = clampNum(this.start, -180, 180, -180), end = clampNum(this.end, -180, 180, 180), step = clampNum(this.step, 1, 90, 10);
    if (end <= start) { setText(this.status, t('The end angle must be greater than the start angle.')); return; }
    this.abort?.abort();
    const ctl = new AbortController();
    this.abort = ctl;
    setDisabled(this.run, true);
    setText(this.status, t('Scanning...'));
    try {
      const a = await host.run({ start, end, step, method: this.method.value as ForceField, store: this.store.checked, relaxed: !this.rigid.checked }, ctl.signal);
      if (ctl.signal.aborted) return;
      this.answer = a;
      if (this.csvBtn) setDisabled(this.csvBtn, !a.csv);
      this.plot.update(a.points.map((p) => ({ angle: p.angle, energy: p.relative })));
      const lo = a.minimum, hi = a.maximum;
      const parts = [
        lo ? t(`Minimum ${lo.angle.toFixed(0)}°`) : '',
        hi && lo ? t(`barrier ${(hi.energy - lo.energy).toFixed(2)} kcal/mol`) : '',
        a.relaxed ? t('relaxed') : t('rigid'),
        methodLabel(a.method, a.engine),
        ...a.warnings.map((w) => t(w.text)),
      ].filter(Boolean);
      setText(this.status, parts.join(' · '));
    } catch (e) {
      if (!ctl.signal.aborted) setText(this.status, `${t('Scan failed')}: ${t(e instanceof Error ? e.message : String(e))}`);
    } finally {
      if (this.abort === ctl) this.abort = null;
      setDisabled(this.run, false);
    }
  }

  get keptConformers(): boolean { return this.store.checked; }
}

export interface PngAsk { width: number; height: number; transparent: boolean; stereo: 'none' | 'cross' | 'parallel'; separation: number }

class PngDialog extends Dialog {
  private readonly w = numberInput(2000, 64, 8192, 100);
  private readonly h = numberInput(2000, 64, 8192, 100);
  private readonly clear = el<HTMLInputElement>('<input type="checkbox" checked>');
  private readonly stereo = el<HTMLSelectElement>('<select class="fc-input"></select>');
  private readonly sep = numberInput(5, 1, 15, 0.5);
  private resolve: ((v: PngAsk | null) => void) | null = null;

  constructor() {
    super(t('Export 3D View as PNG'), 380);
    this.field(t('Width (pixels)'), this.w);
    this.field(t('Height (pixels)'), this.h);
    for (const [v, label] of [['none', t('Single image')], ['cross', t('Stereo pair, cross-eyed')], ['parallel', t('Stereo pair, parallel (wall-eyed)')]] as const) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = label;
      this.stereo.appendChild(o);
    }
    this.field(t('Layout'), this.stereo);
    this.field(t('Stereo angle (degrees)'), this.sep);
    const keep = el('<label class="fc-check"><span></span></label>');
    keep.prepend(this.clear);
    setText(q(keep, 'span'), t('Transparent background'));
    this.body.appendChild(keep);
    const note = el('<p class="fc-note"></p>');
    setText(note, t('The picture is drawn in one pass at the full size (no tiles), with the current camera, style, labels and surface.'));
    this.body.appendChild(note);
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.button(t('Export'), 'primary', () => this.finish({
      width: Math.round(clampNum(this.w, 64, 8192, 2000)), height: Math.round(clampNum(this.h, 64, 8192, 2000)), transparent: this.clear.checked,
      stereo: this.stereo.value as PngAsk['stereo'], separation: clampNum(this.sep, 1, 15, 5),
    }));
    this.onClose = () => this.finish(null);
  }

  ask(): Promise<PngAsk | null> {
    this.resolve?.(null);
    this.open(this.w);
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: PngAsk | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

class PdbDialog extends Dialog {
  private readonly code = el<HTMLInputElement>('<input class="fc-input" type="text" maxlength="4" spellcheck="false" autocomplete="off" placeholder="1CRN">');
  private readonly format = el<HTMLSelectElement>('<select class="fc-input"><option value="cif">mmCIF</option><option value="pdb">PDB</option></select>');
  private readonly status = el('<p class="fc-note" aria-live="polite"></p>');
  private resolve: ((v: { id: string; format: 'cif' | 'pdb' } | null) => void) | null = null;

  constructor() {
    super(t('Open from the Protein Data Bank'), 400);
    this.field(t('PDB identifier'), this.code);
    this.field(t('File format'), this.format);
    const note = el('<p class="fc-note"></p>');
    setText(note, t('Downloading sends the four-character identifier to RCSB PDB (files.rcsb.org) and nothing else. FormChem connects only when you press Download.'));
    this.body.append(note, this.status);
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.button(t('Download'), 'primary', () => {
      const id = this.code.value.trim().toUpperCase();
      if (!/^[0-9][A-Z0-9]{3}$/.test(id)) { setText(this.status, t('A PDB identifier is four characters: a digit then three letters or digits, such as 1CRN.')); return; }
      this.finish({ id, format: this.format.value === 'pdb' ? 'pdb' : 'cif' });
    });
    this.onClose = () => this.finish(null);
    this.body.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); q<HTMLButtonElement>(this.foot, '.fc-btn-primary').click(); } });
  }

  ask(): Promise<{ id: string; format: 'cif' | 'pdb' } | null> {
    this.resolve?.(null);
    setText(this.status, '');
    this.open(this.code);
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: { id: string; format: 'cif' | 'pdb' } | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let pdbDialog: PdbDialog | null = null;

export function askPdbId(): Promise<{ id: string; format: 'cif' | 'pdb' } | null> {
  pdbDialog ??= new PdbDialog();
  return pdbDialog.ask();
}

let pngDialog: PngDialog | null = null;

export function askPng(): Promise<PngAsk | null> {
  pngDialog ??= new PngDialog();
  return pngDialog.ask();
}

let scanDialog: ScanDialog | null = null;

export function openScan(host: ScanHost): void {
  scanDialog ??= new ScanDialog();
  scanDialog.openFor(host);
}

export function scanKeepsConformers(): boolean {
  return scanDialog?.keptConformers ?? false;
}
