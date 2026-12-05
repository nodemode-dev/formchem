import { jobRunning, xtbApi, type ProgramFound, type XtbAsk, type XtbJob, type XtbKind, type XtbMethod, type XtbStatus, type XtbTarget } from '../app/xtb-commands';
import { untilRev } from '../engine/three-api';
import { t } from '../i18n';
import '../styles/view3d.css';
import { Dialog } from './dialogs';
import { el, setAttr, setDisabled, setText } from './dom';
import { toast } from './toast';

type Which = 'xtb' | 'crest';

const SOLVENTS: ReadonlyArray<[string, string]> = [
  ['acetone', 'Acetone'], ['acetonitrile', 'Acetonitrile'], ['aniline', 'Aniline'], ['benzaldehyde', 'Benzaldehyde'], ['benzene', 'Benzene'],
  ['ch2cl2', 'Dichloromethane'], ['chcl3', 'Chloroform'], ['cs2', 'Carbon disulfide'], ['dioxane', '1,4-Dioxane'], ['dmf', 'N,N-Dimethylformamide'],
  ['dmso', 'Dimethyl sulfoxide'], ['ether', 'Diethyl ether'], ['ethylacetate', 'Ethyl acetate'], ['furane', 'Furan'], ['hexandecane', 'Hexadecane'],
  ['hexane', 'n-Hexane'], ['methanol', 'Methanol'], ['nitromethane', 'Nitromethane'], ['octanol', '1-Octanol'], ['woctanol', '1-Octanol (wet)'],
  ['phenol', 'Phenol'], ['toluene', 'Toluene'], ['thf', 'Tetrahydrofuran'], ['water', 'Water'],
];
const LEVELS = ['crude', 'sloppy', 'loose', 'lax', 'normal', 'tight', 'vtight', 'extreme'];
const POLL_MS = 600;

const select = (options: ReadonlyArray<[string, string]>, value: string): HTMLSelectElement => {
  const s = el<HTMLSelectElement>('<select class="fc-input"></select>');
  for (const [v, label] of options) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = label;
    s.appendChild(o);
  }
  s.value = value;
  return s;
};

const numberInput = (value: number | '', min: number, max: number, step: number): HTMLInputElement =>
  el<HTMLInputElement>(`<input class="fc-input" type="number" inputmode="decimal" value="${value}" min="${min}" max="${max}" step="${step}">`);

const read = (input: HTMLInputElement, lo: number, hi: number, fallback: number, whole = false): number => {
  const raw = Number(input.value);
  if (input.value.trim() === '' || !Number.isFinite(raw)) return fallback;
  const v = Math.min(hi, Math.max(lo, raw));
  return whole ? Math.round(v) : v;
};

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

const fmt = (v: number | null | undefined, digits: number): string => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '');

function seconds(s: number): string {
  if (s < 90) return t(`${Math.round(s)} s`);
  const m = Math.floor(s / 60);
  return m < 90 ? t(`${m} min ${Math.round(s - m * 60)} s`) : t(`${Math.floor(m / 60)} h ${m % 60} min`);
}

function endedText(state: XtbJob['state']): string {
  switch (state) {
    case 'failed': return t('The job ended: failed');
    case 'cancelled': return t('The job ended: cancelled');
    case 'timeout': return t('The job ended: timeout');
    default: return t(`The job ended: ${state}`);
  }
}

class XtbDialog extends Dialog {
  private readonly program = el('<p class="fc-note fc-v3d-scan-status" aria-live="polite"></p>');
  private readonly home = el<HTMLAnchorElement>('<a class="fc-note" target="_blank" rel="noopener noreferrer" translate="no"></a>');
  private readonly task = select([['optimise', t('Optimise the geometry')], ['single', t('Single point energy')]], 'optimise');
  private readonly method = select([['gfn2', 'GFN2-xTB'], ['gfnff', 'GFN-FF']], 'gfn2');
  private readonly charge = numberInput(0, -20, 20, 1);
  private readonly uhf = numberInput(0, 0, 30, 1);
  private readonly solvent = select([['', t('None (gas phase)')], ...SOLVENTS.map(([v, l]) => [v, t(l)] as [string, string])], '');
  private readonly level = select(LEVELS.map((l) => [l, l] as [string, string]), 'normal');
  private readonly scope = select([['shown', t('The shown conformer')], ['all', t('Every stored conformer')]], 'shown');
  private readonly ewin = numberInput(6, 0.1, 100, 0.5);
  private readonly keep = numberInput(20, 1, 200, 1);
  private readonly threads = numberInput('', 1, 256, 1);
  private readonly limit: HTMLInputElement;
  private readonly status = el('<p class="fc-note fc-v3d-scan-status" aria-live="polite"></p>');
  private readonly bar = el<HTMLProgressElement>('<progress max="1" value="0" style="width: 100%; accent-color: var(--accent-color)"></progress>');
  private readonly log = el('<pre class="fc-dlg-notices-text" tabindex="0" translate="no" style="height: 10.5em"></pre>');
  private readonly run: HTMLButtonElement;
  private readonly stop: HTMLButtonElement;
  private where: XtbTarget | null = null;
  private found: ProgramFound | null = null;
  private job: XtbJob | null = null;
  private poll = 0;
  private asking: AbortController | null = null;

  constructor(private readonly which: Which) {
    super(which === 'xtb' ? t('Optimise with xtb') : t('Conformer Search with CREST'), 480);
    this.limit = numberInput(which === 'crest' ? 3600 : 600, 1, 604800, 60);
    this.body.appendChild(this.program);
    const where = el('<p class="fc-note"></p>');
    where.appendChild(document.createTextNode(which === 'xtb'
      ? t('xtb (LGPL-3.0) is not part of FormChem. It runs as a separate program you install: ')
      : t('CREST (LGPL-3.0) is not part of FormChem. It runs as a separate program you install: ')));
    const url = which === 'xtb' ? 'https://github.com/grimme-lab/xtb' : 'https://github.com/crest-lab/crest';
    this.home.href = url;
    this.home.textContent = url;
    this.home.addEventListener('click', (e) => { e.preventDefault(); window.open(url, '_blank', 'noopener'); });
    where.appendChild(this.home);
    this.body.appendChild(where);
    if (which === 'xtb') this.field(t('Calculation'), this.task);
    this.field(t('Method'), this.method);
    this.field(t('Charge'), this.charge);
    this.field(t('Unpaired electrons'), this.uhf);
    this.field(t('Solvent (ALPB)'), this.solvent);
    if (which === 'xtb') {
      this.field(t('Convergence'), this.level);
      this.field(t('Conformers'), this.scope);
      this.task.addEventListener('change', () => this.paintTask());
    } else {
      this.field(t('Energy window (kcal/mol)'), this.ewin);
      this.field(t('Conformers to keep'), this.keep);
    }
    this.threads.placeholder = t('Automatic');
    this.field(t('Threads'), this.threads);
    this.field(t('Time limit (seconds)'), this.limit);
    const note = el('<p class="fc-note"></p>');
    setText(note, which === 'xtb'
      ? t('The structure keeps only the conformers xtb returns, so every energy in its list comes from one method. One undo step.')
      : t('CREST replaces the structure\'s conformers with its ensemble, lowest first. One undo step. A search can take minutes to hours.'));
    this.body.append(note, this.bar, this.status, this.log);
    this.button(t('Close'), 'ghost', () => this.close());
    this.stop = this.button(t('Cancel Job'), 'danger', () => void this.cancelJob());
    this.run = this.button(t('Run'), 'primary', () => void this.go());
    this.onClose = () => { this.asking?.abort(); this.asking = null; };
  }

  openFor(where: XtbTarget): void {
    this.where = where;
    if (!jobRunning(this.job)) {
      this.charge.value = String(where.charge);
      this.uhf.value = String(where.uhf);
      this.scope.value = 'shown';
      this.idle();
    }
    this.paintTask();
    this.open(jobRunning(this.job) ? this.stop : this.run);
    void this.lookUp();
  }

  private paintTask(): void {
    if (this.which !== 'xtb') return;
    const single = this.task.value === 'single';
    setDisabled(this.level, single);
    if (single && document.activeElement !== this.scope) this.scope.value = 'all';
    this.paintButtons();
  }

  private idle(): void {
    this.bar.value = 0;
    setText(this.status, this.where && !this.where.conformers
      ? t('The structure has no 3D coordinates yet: ETKDGv3 and MMFF94 build a start geometry first.')
      : t('Ready.'));
    setText(this.log, '');
  }

  private async lookUp(): Promise<void> {
    this.asking?.abort();
    const ctl = new AbortController();
    this.asking = ctl;
    if (!this.found) setText(this.program, this.which === 'xtb' ? t('Looking for xtb...') : t('Looking for CREST...'));
    try {
      const s: XtbStatus = await xtbApi.status(false, ctl.signal);
      if (ctl.signal.aborted) return;
      this.found = this.which === 'xtb' ? s.xtb : s.crest;
      if (!this.threads.value && s.settings.threads) this.threads.value = String(s.settings.threads);
      this.threads.placeholder = t(`Automatic (${s.settings.threadsUsed})`);
      this.paintProgram();
    } catch (e) {
      if (!ctl.signal.aborted) setText(this.program, t(`The engine could not look for the program: ${errText(e)}`));
    } finally {
      if (this.asking === ctl) this.asking = null;
      this.paintButtons();
    }
  }

  private paintProgram(): void {
    const f = this.found;
    if (!f) return;
    const text = f.state === 'runs' ? t(`${f.title} ${f.version ?? ''} at ${f.path ?? ''}`)
      : f.state === 'broken' ? t(`${f.title} at ${f.path ?? ''} does not start; see Preferences > 3D.`)
        : f.state === 'bad_setting' ? t(`The ${f.title} path in Preferences > 3D is not a program that can run.`)
          : t(`${f.title} was not found on PATH or at a path in Preferences > 3D.`);
    setText(this.program, text);
    setAttr(this.program, 'title', f.state === 'runs' ? f.banner || null : t(f.message));
  }

  private paintButtons(): void {
    const busy = jobRunning(this.job);
    setDisabled(this.run, busy || this.found?.state !== 'runs' || !this.where);
    setDisabled(this.stop, !busy);
  }

  private ask(): XtbAsk {
    const crest = this.which === 'crest';
    const threads = this.threads.value.trim() ? read(this.threads, 1, 256, 1, true) : undefined;
    return {
      method: this.method.value as XtbMethod, charge: read(this.charge, -20, 20, 0, true), uhf: read(this.uhf, 0, 30, 0, true), solvent: this.solvent.value,
      limit: read(this.limit, 1, 604800, crest ? 3600 : 600), ...(threads ? { threads } : {}),
      ...(crest ? { ewin: read(this.ewin, 0.1, 100, 6), keep: read(this.keep, 1, 200, 20, true) } : { level: this.level.value, scope: this.scope.value as 'shown' | 'all' }),
    };
  }

  private async go(): Promise<void> {
    const where = this.where;
    if (!where || jobRunning(this.job)) return;
    const kind: XtbKind = this.which === 'crest' ? 'crest' : (this.task.value as XtbKind);
    setDisabled(this.run, true);
    setText(this.status, t('Starting...'));
    setText(this.log, '');
    this.bar.removeAttribute('value');
    try {
      this.job = await xtbApi.start(where.client.id, kind, where.object, this.ask());
      this.paintJob(this.job, true);
      this.schedule();
    } catch (e) {
      this.bar.value = 0;
      setText(this.status, t(`Could not start: ${errText(e)}`));
    } finally {
      this.paintButtons();
    }
  }

  private schedule(): void {
    window.clearTimeout(this.poll);
    this.poll = window.setTimeout(() => void this.tick(), POLL_MS);
  }

  private async tick(): Promise<void> {
    const job = this.job;
    if (!job) return;
    try {
      const next = await xtbApi.job(job.id);
      if (this.job?.id !== job.id) return;
      this.job = next;
      if (jobRunning(next)) {
        this.paintJob(next);
        this.schedule();
        return;
      }
      await this.ended(next);
    } catch (e) {
      setText(this.status, t(`Lost the job: ${errText(e)}`));
      this.bar.value = 0;
      this.job = null;
    }
    this.paintButtons();
  }

  private paintJob(job: XtbJob, first = false): void {
    if (job.state === 'queued') {
      setText(this.status, first ? t('Starting...') : t('Waiting for another xtb or CREST job to finish...'));
    } else {
      const step = job.steps > 1 ? t(`Conformer ${job.step} of ${job.steps}`) : '';
      const cycle = job.cycle !== null ? t(`cycle ${job.cycle}`) : '';
      const time = t(`${seconds(job.elapsed)} of ${seconds(job.limit)}`);
      setText(this.status, [step, cycle, time, t(job.stage).slice(0, 60)].filter(Boolean).join(' · '));
    }
    if (job.steps > 1) { this.bar.max = job.steps; this.bar.value = Math.max(0, job.step - 1); } else this.bar.removeAttribute('value');
    setText(this.log, job.tail.join('\n'));
    this.log.scrollTop = this.log.scrollHeight;
  }

  private async ended(job: XtbJob): Promise<void> {
    this.bar.max = 1;
    this.bar.value = job.state === 'done' ? 1 : 0;
    if (job.state !== 'done') {
      const lines = job.tail.length ? job.tail.join('\n') : t('The program wrote nothing.');
      const kept = job.folder ? t(`Its files are kept in ${job.folder}`) : '';
      setText(this.log, kept ? `${lines}\n\n${kept}` : lines);
      setText(this.status, t(job.error) || endedText(job.state));
      if (!this.isOpen) toast(`${t(job.title)}: ${t(job.error)}`, 'error');
      return;
    }
    if (this.where && typeof job.rev === 'number') await untilRev(this.where.client, job.rev);
    const c = job.conformers[0];
    const head = job.kind === 'crest'
      ? t(`Done in ${seconds(job.elapsed)}: ${job.conformers.length} conformers kept, lowest ${fmt(c?.energy_eh, 8)} Eh · ${job.label}`)
      : c?.gap_ev !== null && c?.gap_ev !== undefined
        ? t(`Done in ${seconds(job.elapsed)}: ${fmt(c.energy_eh, 8)} Eh (${fmt(c.energy, 2)} kcal/mol), HOMO-LUMO gap ${fmt(c.gap_ev, 3)} eV · ${job.label}`)
        : t(`Done in ${seconds(job.elapsed)}: ${fmt(c?.energy_eh, 8)} Eh (${fmt(c?.energy, 2)} kcal/mol) · ${job.label}`);
    const notes = (job.report.warnings ?? []).map((w) => t(w.text));
    setText(this.status, head);
    setText(this.log, [...notes, ...job.conformers.map((r, i) => {
      const conv = r.converged === false ? t('not converged') : r.converged ? t('converged') : '';
      const rel = job.kind === 'crest' || job.conformers.length > 1 ? t(`+${fmt(r.relative, 2)} kcal/mol, ${fmt((r.population ?? 0) * 100, 1)}%`) : '';
      return [`${i + 1}. ${fmt(r.energy_eh, 8)} Eh`, rel, r.gap_ev !== null ? t(`gap ${fmt(r.gap_ev, 3)} eV`) : '', conv].filter(Boolean).join('  ');
    })].join('\n'));
    if (!this.isOpen) toast(head);
  }

  private async cancelJob(): Promise<void> {
    const job = this.job;
    if (!jobRunning(job) || !job) return;
    setDisabled(this.stop, true);
    setText(this.status, t('Cancelling...'));
    try {
      await xtbApi.cancel(job.id);
      window.clearTimeout(this.poll);
      await this.tick();
    } catch (e) {
      setText(this.status, t(`Could not cancel: ${errText(e)}`));
      this.paintButtons();
    }
  }
}

const dialogs: Partial<Record<Which, XtbDialog>> = {};

export function openXtbDialog(which: Which, where: XtbTarget): void {
  const d = (dialogs[which] ??= new XtbDialog(which));
  d.openFor(where);
}
