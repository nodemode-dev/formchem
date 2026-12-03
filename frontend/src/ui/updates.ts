import { t } from '../i18n';
import { VERSION } from '../version';
import { Dialog } from './dialogs';
import { el, inTauri, setHidden, setText } from './dom';
import { SKIPPED_UPDATE_KEY, errText, loadSettings, local, pref, setLocal } from './prefs/store';
import { toast } from './toast';

export interface UpdateReport { status: 'current' | 'available' | 'unconfigured' | 'failed'; version: string | null; message: string; notes?: string | null }
type Choice = 'install' | 'later' | 'skip';

const DOWNLOADS = 'https://formai.tools/download/?utm_source=github';
const MISSING = /not found|unknown command|not allowed|isn't a command|did not find/i;

class UpdateDialog extends Dialog {
  private readonly line = el('<p class="fc-text"></p>');
  private readonly notes = el<HTMLElement>('<pre class="fc-sysinfo" tabindex="0" hidden></pre>');
  private resolve: ((v: Choice) => void) | null = null;

  constructor() {
    super(t('Update available'), 480);
    this.notes.setAttribute('aria-label', t('Release notes'));
    this.body.append(this.line, this.notes);
    this.button(t('Skip this version'), 'ghost', () => this.finish('skip')).classList.add('fc-btn-apart');
    this.button(t('Later'), 'ghost', () => this.finish('later'));
    this.button(t('Restart and update'), 'primary', () => this.finish('install'));
    this.onClose = () => this.finish('later');
  }

  ask(message: string, notes: string | null): Promise<Choice> {
    this.resolve?.('later');
    setText(this.line, message);
    setText(this.notes, notes ?? '');
    setHidden(this.notes, !notes);
    this.open();
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: Choice): void {
    const done = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    done?.(v);
  }
}

let dialog: UpdateDialog | null = null;
let beforeInstall: (() => Promise<boolean>) | null = null;
let running: Promise<string> | null = null;

export function setBeforeInstall(fn: (() => Promise<boolean>) | null): void { beforeInstall = fn; }

async function shell<T>(cmd: string): Promise<T | 'missing'> {
  const { invoke } = await import('@tauri-apps/api/core');
  try {
    return await invoke<T>(cmd, {});
  } catch (e) {
    if (MISSING.test(errText(e))) return 'missing';
    throw e;
  }
}

function say(text: string, kind: 'info' | 'error', quiet: boolean): string {
  if (!quiet) toast(text, kind);
  return text;
}

async function run(quiet: boolean): Promise<string> {
  if (!inTauri()) {
    const text = t('Updates are checked by the desktop app. This window runs in a browser; new versions are on formai.tools/download.');
    if (!quiet) toast(text, 'info', { label: t('Downloads'), run: () => { window.open(DOWNLOADS, '_blank', 'noopener'); } });
    return text;
  }
  let report: UpdateReport | 'missing';
  try { report = await shell<UpdateReport>('check_for_update'); } catch (e) { return say(`${t('Could not check for updates:')} ${t(errText(e))}`, 'error', quiet); }
  if (report === 'missing') return say(t('This desktop build cannot check for updates from the window yet. New versions are on formai.tools/download.'), 'info', quiet);
  if (report.status !== 'available') return say(report.message || t('FormChem {0} is the newest version.').replace('{0}', VERSION), report.status === 'failed' ? 'error' : 'info', quiet);
  const again = !!report.version && local(SKIPPED_UPDATE_KEY) === report.version;
  if (quiet && again) return report.message;
  dialog ??= new UpdateDialog();
  const choice = await dialog.ask(`${report.message}${again ? ` ${t('You skipped this version earlier.')}` : ''} ${t('Restart and update FormChem?')}`, report.notes ?? null);
  if (choice === 'skip') {
    if (report.version) setLocal(SKIPPED_UPDATE_KEY, report.version);
    toast(`${t('Skipped version')} ${report.version ?? ''}. ${t('Help > Check for Updates offers it again.')}`);
    return report.message;
  }
  if (choice === 'later') return report.message;
  if (beforeInstall && !(await beforeInstall())) return report.message;
  try {
    const done = await shell<void>('install_update');
    if (done === 'missing') toast(t('This desktop build cannot install updates from the window yet.'), 'error');
  } catch (e) {
    toast(`${t('Could not install the update:')} ${t(errText(e))}`, 'error');
  }
  return report.message;
}

export function checkForUpdates(quiet = false): Promise<string> {
  running ??= run(quiet).finally(() => { running = null; });
  return running;
}

export async function checkUpdatesAtStart(): Promise<void> {
  await loadSettings();
  if (pref('checkUpdates') !== true || !inTauri()) return;
  await checkForUpdates(true);
}
