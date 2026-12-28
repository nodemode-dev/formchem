import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, setText } from './dom';

export type ExistingChoice = 'replace' | 'number' | 'cancel';

const SHOWN = 6;

class ExistingFiles extends Dialog {
  private readonly names = el('<p class="fc-note fc-confirm-text" translate="no"></p>');
  private readonly both: HTMLButtonElement;
  private resolve: ((v: ExistingChoice) => void) | null = null;

  constructor() {
    super(t('Some Files Already Exist'), 440);
    const text = el('<p class="fc-note fc-confirm-text"></p>');
    setText(text, t('The folder already has files with these names. Keep Both adds a number to the new ones.'));
    this.body.append(text, this.names);
    this.button(t('Cancel'), 'ghost', () => this.finish('cancel'));
    this.button(t('Replace'), 'danger', () => this.finish('replace'));
    this.both = this.button(t('Keep Both'), 'primary', () => this.finish('number'));
    this.onClose = () => this.finish('cancel');
  }

  ask(names: readonly string[]): Promise<ExistingChoice> {
    this.resolve?.('cancel');
    setText(this.names, names.slice(0, SHOWN).join(', ') + (names.length > SHOWN ? ` ... (+${names.length - SHOWN})` : ''));
    this.open(this.both);
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: ExistingChoice): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: ExistingFiles | null = null;

export function askExistingFiles(names: readonly string[]): Promise<ExistingChoice> {
  dialog ??= new ExistingFiles();
  return dialog.ask(names);
}
