import type { MarkushReply } from '../engine/client-api';
import { t } from '../i18n';
import { copyText, Dialog } from './dialogs';
import { el, patchList, q, setHidden, setText } from './dom';
import { toast } from './toast';

type Row = { n: number; smiles: string; formula: string };

let dlg: Dialog | null = null;
let shown: MarkushReply | null = null;

function build(): Dialog {
  const d = new Dialog(t('Enumerate R-Groups'), 560);
  d.body.appendChild(el(`<div class="fc-markush">
<p class="fc-markush-sum"></p>
<div class="fc-markush-list" role="list"></div>
<p class="fc-markush-note fc-note" hidden></p>
</div>`));
  d.button(t('Copy SMILES'), '', () => {
    if (!shown?.structures.length) return;
    void copyText(shown.structures.map((s) => s.smiles).join('\n')).then((ok) => toast(ok ? t('Copied the SMILES of every structure') : t('Could not copy to the clipboard'), ok ? 'info' : 'error'));
  });
  d.button(t('Close'), 'primary', () => d.close());
  return d;
}

export function showMarkushResults(reply: MarkushReply): void {
  const d = (dlg ??= build());
  shown = reply;
  const n = reply.structures.length;
  const sum = `${reply.count} ${reply.count === 1 ? t('structure') : t('structures')}${reply.truncated || n < reply.count ? ` (${t('showing')} ${n})` : ''}`;
  setText(q(d.body, '.fc-markush-sum'), sum);
  const rows: Row[] = reply.structures.map((s, i) => ({ n: i + 1, smiles: s.smiles, formula: s.formula }));
  patchList(q(d.body, '.fc-markush-list'), rows, {
    key: (r) => r.smiles,
    create: (r) => {
      const node = el('<div class="fc-markush-row" role="listitem"><span class="fc-markush-n"></span><span class="fc-markush-formula" translate="no"></span><span class="fc-markush-smiles" translate="no"></span></div>');
      setText(q(node, '.fc-markush-n'), String(r.n));
      setText(q(node, '.fc-markush-formula'), r.formula);
      setText(q(node, '.fc-markush-smiles'), r.smiles);
      return node;
    },
    update: (node, r) => {
      setText(q(node, '.fc-markush-n'), String(r.n));
      setText(q(node, '.fc-markush-formula'), r.formula);
    },
  });
  const note = q(d.body, '.fc-markush-note');
  const warn = [...new Set(reply.warnings.map((w) => w.text))].join(' ');
  setText(note, warn);
  setHidden(note, !warn);
  d.open();
}
