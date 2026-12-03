import type { Choice } from '../app/clipboard';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, q, setText } from './dom';

let dlg: Dialog | null = null;
let shown: Choice[] = [];
let settle: ((c: Choice | null) => void) | null = null;

function finish(c: Choice | null): void {
  const done = settle;
  settle = null;
  dlg?.close();
  done?.(c);
}

function picked(): Choice | null {
  const on = dlg?.body.querySelector<HTMLInputElement>('input[name="fc-paste-as"]:checked');
  return on ? shown[Number(on.value)] ?? null : null;
}

function build(): Dialog {
  const d = new Dialog(t('Paste Special'), 520);
  d.body.appendChild(el(`<div class="fc-paste-special">
<p class="fc-note fc-paste-special-lead"></p>
<div class="fc-paste-special-list" role="radiogroup"></div>
<p class="fc-note fc-paste-special-types" translate="no"></p>
</div>`));
  setText(q(d.body, '.fc-paste-special-lead'), t('Paste the clipboard as:'));
  const list = q(d.body, '.fc-paste-special-list');
  list.addEventListener('dblclick', (e) => {
    if ((e.target as HTMLElement).closest('label')) finish(picked());
  });
  list.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(picked()); }
  });
  d.button(t('Cancel'), 'ghost', () => finish(null));
  d.button(t('Paste'), 'primary', () => finish(picked()));
  d.onClose = () => { if (settle) finish(null); };
  return d;
}

export function askPasteSpecial(choices: Choice[], types: string[]): Promise<Choice | null> {
  const d = (dlg ??= build());
  if (settle) finish(null);
  shown = choices;
  const list = q(d.body, '.fc-paste-special-list');
  list.replaceChildren(...choices.map((c, i) => {
    const row = el<HTMLLabelElement>(`<label class="fc-paste-special-row"><input type="radio" name="fc-paste-as" value="${i}"${i === 0 ? ' checked' : ''}><span class="fc-paste-special-name"></span><span class="fc-paste-special-detail" translate="no"></span></label>`);
    setText(q(row, '.fc-paste-special-name'), c.label);
    setText(q(row, '.fc-paste-special-detail'), c.detail);
    return row;
  }));
  setText(q(d.body, '.fc-paste-special-types'), `${t('On the clipboard')}: ${[...new Set(types)].join(', ')}`);
  return new Promise((resolve) => {
    settle = resolve;
    d.open(list.querySelector<HTMLInputElement>('input:checked'));
  });
}
