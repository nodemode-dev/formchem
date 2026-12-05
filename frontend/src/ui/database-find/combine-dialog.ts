import { databaseApi, type HitList } from '../../engine/database-api';
import { t } from '../../i18n';
import type { DbContext } from '../database/workspace-types';
import { Dialog, segOn, segSet } from '../dialogs';
import { el, setDisabled, setText } from '../dom';
import { toast } from '../toast';
import { errText, fillSelect, hitlistOptions } from './shared';

type Op = 'union' | 'intersect' | 'difference';

class CombineDialog extends Dialog {
  private readonly a = el<HTMLSelectElement>('<select class="fc-input"></select>');
  private readonly b = el<HTMLSelectElement>('<select class="fc-input"></select>');
  private readonly op = el(`<div class="fc-seg" role="group"><button type="button" data-v="union"></button><button type="button" data-v="intersect"></button><button type="button" data-v="difference"></button></div>`);
  private readonly name = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false" autocomplete="off">');
  private readonly note = el('<p class="fc-note fc-dbf-combine-note"></p>');
  private readonly ok: HTMLButtonElement;
  private opV: Op = 'intersect';
  private lists: HitList[] = [];
  private ctx: DbContext | null = null;

  constructor() {
    super(t('Combine Hit Lists'), 460);
    this.field(t('First hit list'), this.a);
    this.field(t('How'), this.op);
    this.field(t('Second hit list'), this.b);
    this.field(t('Name (optional)'), this.name);
    this.body.appendChild(this.note);
    const [u, i, d] = Array.from(this.op.querySelectorAll('button'));
    setText(u, t('Union'));
    setText(i, t('Intersection'));
    setText(d, t('Difference'));
    segOn(this.op, (v) => { this.opV = v as Op; this.sync(); });
    this.a.addEventListener('change', () => this.sync());
    this.b.addEventListener('change', () => this.sync());
    this.button(t('Cancel'), 'ghost', () => this.close());
    this.ok = this.button(t('Combine'), 'primary', () => { void this.run(); });
  }

  start(ctx: DbContext, lists: HitList[], first: number | null): void {
    this.ctx = ctx;
    this.lists = lists;
    fillSelect(this.a, hitlistOptions(lists), false);
    fillSelect(this.b, hitlistOptions(lists), false);
    const firstId = first !== null && lists.some((l) => l.id === first) ? first : lists[0]?.id;
    if (firstId !== undefined) this.a.value = String(firstId);
    const second = lists.find((l) => l.id !== firstId);
    if (second) this.b.value = String(second.id);
    this.name.value = '';
    this.sync();
    this.open(this.a);
  }

  private pick(sel: HTMLSelectElement): HitList | undefined { return this.lists.find((l) => String(l.id) === sel.value); }

  private sync(): void {
    segSet(this.op, this.opV);
    const a = this.pick(this.a), b = this.pick(this.b);
    const say = !a || !b ? t('Make at least two hit lists first.')
      : a.id === b.id ? t('Pick two different hit lists.')
      : this.opV === 'union' ? t(`Records in ${a.name} or ${b.name}, in the order of ${a.name}.`)
      : this.opV === 'intersect' ? t(`Records in both ${a.name} and ${b.name}, in the order of ${a.name}.`)
      : t(`Records in ${a.name} that are not in ${b.name}.`);
    setText(this.note, say);
    setDisabled(this.ok, !a || !b || a.id === b.id);
  }

  private async run(): Promise<void> {
    const ctx = this.ctx, info = ctx?.info();
    const a = this.pick(this.a), b = this.pick(this.b);
    if (!ctx || !info || !a || !b || a.id === b.id) return;
    setDisabled(this.ok, true);
    try {
      const hl = await databaseApi.combine(info.db, a.id, b.id, this.opV, this.name.value.trim() || undefined);
      this.close();
      ctx.showHitlist(hl.id);
      toast(t(`${hl.name}: ${hl.count} records`));
    } catch (e) {
      toast(t(`Could not combine the hit lists: ${errText(e)}`), 'error');
    } finally {
      setDisabled(this.ok, false);
    }
  }
}

let dialog: CombineDialog | null = null;

export async function openCombine(ctx: DbContext, first: number | null = null): Promise<void> {
  const info = ctx.info();
  if (!info) { toast(t('Open a database first.')); return; }
  const lists = (await databaseApi.hitlists(info.db).catch(() => [] as HitList[])).slice().sort((x, y) => y.created - x.created);
  if (lists.length < 2) { toast(t('Make at least two hit lists first.')); return; }
  dialog ??= new CombineDialog();
  dialog.start(ctx, lists, first ?? ctx.hitlist());
}
