import { databaseApi, type Info, type Rules } from '../../engine/database-api';
import { t } from '../../i18n';
import { Dialog, segOn, segSet } from '../dialogs';
import { el, escapeHtml, setDisabled, setHidden, setText, setValue } from '../dom';
import { errText } from './internal';

const seg = (pairs: Array<[string, string]>): HTMLElement =>
  el(`<div class="fc-seg" role="group">${pairs.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="false">${escapeHtml(l)}</button>`).join('')}</div>`);

class Settings extends Dialog {
  private readonly title = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" maxlength="200">');
  private readonly desc = el<HTMLTextAreaElement>('<textarea class="fc-input" rows="3"></textarea>');
  private readonly stereo = seg([['match', t('Match')], ['ignore', t('Ignore')]]);
  private readonly salts = seg([['strip', t('Strip')], ['keep', t('Keep')]]);
  private readonly onDup = el<HTMLSelectElement>('<select class="fc-input"></select>');
  private readonly path = el('<p class="fc-note fc-db-dlg-note"></p>');
  private readonly ro = el('<p class="fc-note fc-db-dlg-error" hidden></p>');
  private readonly error = el('<p class="fc-note fc-db-dlg-error" role="alert" hidden></p>');
  private readonly ok: HTMLButtonElement;
  private rules: Rules = { stereo: 'match', salts: 'strip', on_duplicate: 'ask' };
  private info: Info | null = null;
  private resolve: ((v: Info | null) => void) | null = null;

  constructor() {
    super(t('Database Settings'), 500);
    this.body.append(this.path, this.ro);
    this.field(t('Title'), this.title);
    const d = this.field(t('Description'), this.desc);
    d.classList.add('is-top');
    this.body.appendChild(el(`<div class="fc-dlg-section-title">${escapeHtml(t('Registration and duplicates'))}</div>`));
    this.field(t('Stereo'), this.stereo);
    this.field(t('Salts'), this.salts);
    for (const [v, l] of [['ask', t('Ask each time')], ['existing', t('Open the existing record')], ['batch', t('Add as a new batch')], ['new', t('Add anyway under a new number')]]) this.onDup.appendChild(new Option(l, v));
    this.field(t('On a duplicate'), this.onDup);
    this.body.appendChild(el(`<p class="fc-note">${escapeHtml(t('A structure counts as a duplicate when its InChIKey matches one already registered: of the parent with salts stripped, and of the connectivity only when stereo is ignored.'))}</p>`));
    this.body.appendChild(this.error);
    segOn(this.stereo, (v) => { this.rules = { ...this.rules, stereo: v as Rules['stereo'] }; });
    segOn(this.salts, (v) => { this.rules = { ...this.rules, salts: v as Rules['salts'] }; });
    this.onDup.addEventListener('change', () => { this.rules = { ...this.rules, on_duplicate: this.onDup.value as Rules['on_duplicate'] }; });
    this.title.addEventListener('input', () => setDisabled(this.ok, !this.title.value.trim() || !!this.info?.readonly));
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('Save'), 'primary', () => void this.save());
    this.onClose = () => this.finish(null);
  }

  ask(info: Info): Promise<Info | null> {
    this.resolve?.(null);
    this.info = info;
    this.rules = { ...info.rules };
    this.title.value = info.title;
    this.desc.value = info.description ?? '';
    segSet(this.stereo, this.rules.stereo);
    segSet(this.salts, this.rules.salts);
    setValue(this.onDup, this.rules.on_duplicate);
    setText(this.path, info.path);
    setText(this.ro, info.readonly ? t('This database is open read-only, so its settings cannot be changed here.') : '');
    setHidden(this.ro, !info.readonly);
    setHidden(this.error, true);
    for (const n of [this.title, this.desc, this.onDup]) n.disabled = info.readonly;
    for (const b of Array.from(this.body.querySelectorAll<HTMLButtonElement>('.fc-seg button'))) b.disabled = info.readonly;
    setDisabled(this.ok, info.readonly);
    this.open(this.title);
    return new Promise((r) => { this.resolve = r; });
  }

  private async save(): Promise<void> {
    const info = this.info;
    if (!info) return;
    setDisabled(this.ok, true);
    try {
      this.finish(await databaseApi.update(info.db, { title: this.title.value.trim(), description: this.desc.value, rules: this.rules }));
    } catch (e) {
      setText(this.error, t(`The settings were not saved: ${errText(e)}`));
      setHidden(this.error, false);
      setDisabled(this.ok, false);
    }
  }

  private finish(v: Info | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let dialog: Settings | null = null;

export function databaseSettingsDialog(info: Info): Promise<Info | null> {
  dialog ??= new Settings();
  return dialog.ask(info);
}
