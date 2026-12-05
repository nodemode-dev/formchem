import { databaseApi, type EntryVersion } from '../../engine/database-api';
import { locale, t } from '../../i18n';
import { Dialog } from '../dialogs';
import { el, patchList, q, qa, setHtml, setText } from '../dom';
import { toast } from '../toast';
import { dayText } from './entry-list';
import { markupHtml } from './markup';
import type { EntryContent } from './notebook-api';
import { schemePicture } from './scheme-view';

export function timeText(seconds: number | null): string {
  if (!seconds) return '';
  return new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(seconds * 1000));
}

function reasonText(r: string): string {
  return r === 'signed' ? t('Signed') : t('Signed content kept when the entry was changed');
}

const numText = (v: number | null | undefined): string => (v === null || v === undefined ? '' : String(v));

class VersionDialog extends Dialog {
  private readonly picture: HTMLElement;
  private readonly procedure: HTMLElement;
  private readonly observations: HTMLElement;
  private readonly products: HTMLElement;
  private seq = 0;

  constructor() {
    super(t('Signed Version'), 760);
    this.frame.classList.add('fc-nb-version-dlg');
    this.body.appendChild(el(`<div class="fc-nb-version">
<dl class="fc-nb-version-meta">
  <dt data-k="title"></dt><dd data-v="title"></dd>
  <dt data-k="reason"></dt><dd data-v="reason"></dd>
  <dt data-k="at"></dt><dd data-v="at"></dd>
  <dt data-k="date"></dt><dd data-v="date"></dd>
  <dt data-k="author"></dt><dd data-v="author"></dd>
  <dt data-k="hash"></dt><dd data-v="hash" class="fc-nb-mono"></dd>
</dl>
<div class="fc-nb-scheme-paper fc-nb-version-pic"></div>
<h4 data-h="procedure"></h4><div class="fc-nb-preview" data-part="procedure"></div>
<h4 data-h="observations"></h4><div class="fc-nb-preview" data-part="observations"></div>
<h4 data-h="products"></h4>
<div class="fc-nb-table-wrap"><table class="fc-nb-table is-readonly"><thead><tr><th></th><th></th><th></th><th></th><th></th></tr></thead><tbody></tbody></table></div>
</div>`));
    this.picture = q(this.body, '.fc-nb-version-pic');
    this.procedure = q(this.body, '[data-part="procedure"]');
    this.observations = q(this.body, '[data-part="observations"]');
    this.products = q(this.body, 'tbody');
    const labels: Record<string, string> = { title: t('Title'), reason: t('Kept because'), at: t('Kept at'), date: t('Experiment date'), author: t('Author'), hash: t('Hash') };
    for (const dt of qa(this.body, 'dt')) setText(dt, labels[dt.dataset.k ?? ''] ?? '');
    setText(q(this.body, '[data-h="procedure"]'), t('Procedure'));
    setText(q(this.body, '[data-h="observations"]'), t('Observations'));
    setText(q(this.body, '[data-h="products"]'), t('Products'));
    const heads = [t('Product'), t('Sample'), t('Mass (g)'), t('Yield (%)'), t('Purity (%)')];
    qa(this.body, 'thead th').forEach((th, i) => setText(th, heads[i]));
    this.button(t('Close'), 'primary', () => this.close());
  }

  private put(key: string, text: string): void { setText(q(this.body, `[data-v="${key}"]`), text); }

  async show(db: string, uid: string, v: EntryVersion): Promise<void> {
    const seq = ++this.seq;
    let found: { content: unknown; hash: string; at: number; reason: string };
    try { found = await databaseApi.entryVersion(db, uid, v.id); } catch (e) { toast(t(`Could not read the version: ${e instanceof Error ? e.message : String(e)}`), 'error'); return; }
    if (seq !== this.seq) return;
    const c = found.content as EntryContent;
    this.setTitle(t(`Entry ${c.number}, version ${v.id} (read-only)`));
    this.put('title', c.title);
    this.put('reason', reasonText(found.reason));
    this.put('at', timeText(found.at));
    this.put('date', dayText(c.date));
    this.put('author', c.author ?? '');
    this.put('hash', found.hash);
    setHtml(this.procedure, markupHtml(c.procedure), c.procedure);
    setHtml(this.observations, markupHtml(c.observations), c.observations);
    patchList(this.products, (c.products ?? []).map((p, i) => ({ p, i })), {
      key: (x) => String(x.i),
      create: () => el<HTMLElement>('<table><tbody><tr><td></td><td></td><td></td><td></td><td></td></tr></tbody></table>').querySelector('tr') as HTMLElement,
      update: () => undefined,
    });
    (c.products ?? []).forEach((p, i) => {
      const cells = [p.name, p.sample, numText(p.mass_g), numText(p.yield_pct), numText(p.purity_pct)];
      qa(this.products.children[i] as HTMLElement, 'td').forEach((td, k) => setText(td, cells[k] ?? ''));
    });
    this.picture.hidden = !c.scheme;
    this.open();
    const svg = c.scheme ? await schemePicture(c.scheme) : null;
    if (seq !== this.seq) return;
    if (svg) setHtml(this.picture, svg, `${uid}:${v.id}`);
    else this.picture.replaceChildren();
  }
}

let dialog: VersionDialog | null = null;

export function showVersion(db: string, uid: string, v: EntryVersion): void {
  if (!dialog) dialog = new VersionDialog();
  void dialog.show(db, uid, v);
}

export function patchVersions(list: HTMLElement, items: EntryVersion[]): void {
  patchList(list, [...items].reverse(), {
    key: (v) => String(v.id),
    create: (v) => {
      const li = el(`<li class="fc-nb-ver"><span class="fc-nb-ver-when"></span><span class="fc-nb-ver-why"></span><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="view"></button></li>`);
      setText(q(li, '[data-act="view"]'), t('View'));
      setText(q(li, '.fc-nb-ver-when'), timeText(v.at));
      setText(q(li, '.fc-nb-ver-why'), reasonText(v.reason));
      return li;
    },
    update: () => undefined,
  });
}
