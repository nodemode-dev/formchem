import { FORCE_FIELDS, methodLabel, type ForceField, type ScanAnswer } from '../engine/three-api';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, q, setDisabled, setText } from './dom';
import { ScanPlot } from './scan-plot';

export interface ConformerAsk { n: number; window: number; method: ForceField }
export interface ScanAsk { start: number; end: number; step: number; method: ForceField; store: boolean }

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
  private readonly n = numberInput(50, 1, 1000, 1);
  private readonly win = numberInput(10, 0.1, 100, 0.5);
  private readonly method = methodSelect('MMFF94');
  private resolve: ((v: ConformerAsk | null) => void) | null = null;

  constructor() {
    super(t('Conformers'), 380);
    this.field(t('Conformers to generate'), this.n);
    this.field(t('Energy window (kcal/mol)'), this.win);
    this.field(t('Force field'), this.method);
    const note = el('<p class="fc-note"></p>');
    setText(note, t('ETKDG embedding with a fixed seed, near duplicates pruned at 0.5 Å heavy-atom RMSD, each minimised; the lowest becomes the shown conformer.'));
    this.body.appendChild(note);
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.button(t('Generate'), 'primary', () => this.finish({ n: Math.round(clampNum(this.n, 1, 1000, 50)), window: clampNum(this.win, 0.1, 100, 10), method: this.method.value as ForceField }));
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
    const box = el('<div class="fc-v3d-scan-plot"></div>');
    box.appendChild(this.plot.svg);
    this.body.appendChild(box);
    this.body.appendChild(this.status);
    this.plot.pick((i) => { if (this.answer && this.host) this.host.show(i, this.answer); });
    this.button(t('Close'), 'ghost', () => this.close());
    this.run = this.button(t('Run Scan'), 'primary', () => void this.go());
    this.onClose = () => { this.abort?.abort(); this.abort = null; };
  }

  openFor(host: ScanHost): void {
    this.host = host;
    this.answer = null;
    setText(this.atoms, host.atoms);
    this.method.value = host.method;
    this.plot.update([]);
    setText(this.status, t('A relaxed scan: at each angle the dihedral is held and everything else is minimised.'));
    setDisabled(this.run, false);
    this.open(this.run);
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
      const a = await host.run({ start, end, step, method: this.method.value as ForceField, store: this.store.checked }, ctl.signal);
      if (ctl.signal.aborted) return;
      this.answer = a;
      this.plot.update(a.points.map((p) => ({ angle: p.angle, energy: p.relative })));
      const lo = a.minimum, hi = a.maximum;
      const parts = [
        lo ? `${t('Minimum')} ${lo.angle.toFixed(0)}°` : '',
        hi && lo ? `${t('barrier')} ${(hi.energy - lo.energy).toFixed(2)} kcal/mol` : '',
        methodLabel(a.method, a.engine),
        ...a.warnings.map((w) => w.text),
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

let scanDialog: ScanDialog | null = null;

export function openScan(host: ScanHost): void {
  scanDialog ??= new ScanDialog();
  scanDialog.openFor(host);
}

export function scanKeepsConformers(): boolean {
  return scanDialog?.keptConformers ?? false;
}
