import { databaseApi, type HitList, type Query } from '../../engine/database-api';
import { t } from '../../i18n';
import type { DbContext } from '../database/workspace-types';
import { Dialog, segOn, segSet } from '../dialogs';
import { el, q, setAttr, setChecked, setDisabled, setText } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { BuildError, findNode, fromQuery, newGroup, newTerm, toQuery, type GroupNode, type GroupOp, type QNode } from './query-model';
import { describeQuery } from './query-text';
import { askSaveQuery } from './save-query-dialog';
import { errText } from './shared';
import { TermEditor, type TermEnv } from './term-editor';

class GroupEditor {
  readonly root: HTMLElement;
  readonly list: HTMLElement;
  private readonly op: HTMLElement;

  constructor(readonly node: GroupNode, isRoot: boolean, add: (g: GroupNode, kind: 'term' | 'group') => void, remove: () => void, changed: () => void) {
    this.root = el(`<div class="fc-dbf-group${isRoot ? ' is-root' : ''}" data-node="${node.id}">
      <div class="fc-dbf-group-head">
        <div class="fc-seg" role="group"><button type="button" data-v="and"></button><button type="button" data-v="or"></button><button type="button" data-v="not"></button></div>
        <span class="fc-dbf-group-gap"></span>
        <button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-add-term>${icon('plus', 14)}<span></span></button>
        <button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-add-group>${icon('layers', 14)}<span></span></button>
        <button class="fc-icon-btn" type="button" data-remove>${icon('close', 14)}</button>
      </div>
      <div class="fc-dbf-group-list"></div>
    </div>`);
    this.op = q(this.root, '.fc-seg');
    this.list = q(this.root, '.fc-dbf-group-list');
    const [a, o, n] = Array.from(this.op.querySelectorAll('button'));
    setText(a, t('All of'));
    setText(o, t('Any of'));
    setText(n, t('None of'));
    setAttr(this.op, 'aria-label', t('How the terms combine'));
    setText(q(this.root, '[data-add-term] span:not(.icon)'), t('Term'));
    setAttr(q(this.root, '[data-add-term]'), 'title', t('Add a term to this group'));
    setText(q(this.root, '[data-add-group] span:not(.icon)'), t('Group'));
    setAttr(q(this.root, '[data-add-group]'), 'title', t('Add a group inside this group'));
    const rm = q<HTMLButtonElement>(this.root, '[data-remove]');
    rm.hidden = isRoot;
    setAttr(rm, 'title', t('Remove this group'));
    setAttr(rm, 'aria-label', t('Remove this group'));
    segSet(this.op, node.op);
    segOn(this.op, (v) => { this.node.op = v as GroupOp; changed(); });
    q(this.root, '[data-add-term]').addEventListener('click', () => add(this.node, 'term'));
    q(this.root, '[data-add-group]').addEventListener('click', () => add(this.node, 'group'));
    rm.addEventListener('click', remove);
  }

  setError(text: string | null): void {
    this.root.classList.toggle('has-error', !!text);
    setAttr(this.root, 'title', text);
  }
}

class QueryBuilder extends Dialog {
  private root: GroupNode = newGroup('and', [newTerm()]);
  private readonly tree = el('<div class="fc-dbf-tree"></div>');
  private readonly summary = el('<p class="fc-note fc-dbf-summary" aria-live="polite"></p>');
  private readonly within = el<HTMLInputElement>('<input type="checkbox">');
  private readonly withinRow: HTMLElement;
  private readonly go: HTMLButtonElement;
  private readonly terms = new Map<number, TermEditor>();
  private readonly groups = new Map<number, GroupEditor>();
  private lists: HitList[] = [];
  private ctx: DbContext | null = null;
  private readonly env: TermEnv = { info: () => this.ctx?.info() ?? null, hitlists: () => this.lists };

  constructor() {
    super(t('Advanced Search'), 720);
    this.frame.classList.add('fc-dbf-builder');
    this.body.append(this.tree, this.summary);
    this.withinRow = el('<label class="fc-dbf-within fc-btn-apart"><span></span></label>');
    this.withinRow.prepend(this.within);
    setText(q(this.withinRow, 'span'), t('Within the current hit list'));
    this.foot.appendChild(this.withinRow);
    this.button(t('Save Query...'), 'ghost', () => { void this.save(); });
    this.button(t('Cancel'), 'ghost', () => this.close());
    this.go = this.button(t('Search'), 'primary', () => { void this.search(); });
    this.tree.addEventListener('input', () => this.describe());
    this.tree.addEventListener('change', () => this.describe());
    this.tree.addEventListener('click', () => this.describe());
  }

  start(ctx: DbContext, initial?: Query): void {
    this.ctx = ctx;
    this.root = initial ? fromQuery(initial) : newGroup('and', [newTerm()]);
    for (const e of this.terms.values()) e.root.remove();
    for (const g of this.groups.values()) g.root.remove();
    this.terms.clear();
    this.groups.clear();
    this.tree.appendChild(this.mount(this.root, true));
    setDisabled(this.within, ctx.hitlist() === null);
    setChecked(this.within, false);
    this.describe();
    this.open(this.tree.querySelector<HTMLElement>('.fc-dbf-term-kind'));
    const info = ctx.info();
    if (info) {
      void databaseApi.hitlists(info.db).then((l) => {
        this.lists = l.slice().sort((a, b) => b.created - a.created);
        for (const e of this.terms.values()) e.refresh();
      }, () => undefined);
    }
  }

  private mount(node: QNode, isRoot = false): HTMLElement {
    if (node.type === 'term') {
      const ed = new TermEditor(node, this.env, () => this.remove(node.id));
      this.terms.set(node.id, ed);
      return ed.root;
    }
    const g = new GroupEditor(node, isRoot, (grp, kind) => this.add(grp, kind), () => this.remove(node.id), () => this.describe());
    this.groups.set(node.id, g);
    for (const c of node.children) g.list.appendChild(this.mount(c));
    return g.root;
  }

  private add(group: GroupNode, kind: 'term' | 'group'): void {
    const node: QNode = kind === 'term' ? newTerm() : newGroup('or', [newTerm()]);
    group.children.push(node);
    const g = this.groups.get(group.id);
    if (!g) return;
    const made = this.mount(node);
    g.list.appendChild(made);
    made.querySelector<HTMLElement>('.fc-dbf-term-kind')?.focus();
    this.describe();
  }

  private remove(id: number): void {
    const found = findNode(this.root, id);
    if (!found?.parent) return;
    found.parent.children = found.parent.children.filter((c) => c.id !== id);
    const drop = (n: QNode): void => {
      if (n.type === 'term') { this.terms.get(n.id)?.root.remove(); this.terms.delete(n.id); return; }
      n.children.forEach(drop);
      this.groups.get(n.id)?.root.remove();
      this.groups.delete(n.id);
    };
    drop(found.node);
    this.describe();
  }

  private build(show: boolean): Query | null {
    for (const e of this.terms.values()) e.setError(null);
    for (const g of this.groups.values()) g.setError(null);
    try {
      return toQuery(this.root);
    } catch (e) {
      if (e instanceof BuildError && show) {
        this.terms.get(e.node)?.setError(e.message);
        this.groups.get(e.node)?.setError(e.message);
        setText(this.summary, e.message);
      }
      return null;
    }
  }

  private describe(): void {
    const query = this.build(false);
    setText(this.summary, query ? t(`Finds records where ${describeQuery(query, this.ctx?.info() ?? null)}.`) : t('Fill in every term to search.'));
    setDisabled(this.go, !query || !this.ctx?.info());
  }

  private async search(): Promise<void> {
    const ctx = this.ctx;
    const query = this.build(true);
    if (!ctx || !query) return;
    const inside = this.within.checked ? ctx.hitlist() : null;
    setDisabled(this.go, true);
    try {
      const hl = await ctx.runQuery(query, inside);
      if (hl && ctx.hitlist() !== hl.id) ctx.showHitlist(hl.id);
      this.close();
      if (hl) toast(t(`${hl.count} records found`));
    } catch (e) {
      setText(this.summary, t(`Could not search: ${errText(e)}`));
    } finally {
      setDisabled(this.go, false);
    }
  }

  private async save(): Promise<void> {
    const info = this.ctx?.info();
    const query = this.build(true);
    if (!info || !query) return;
    const text = describeQuery(query, info);
    await askSaveQuery(info.db, query, text.length > 60 ? `${text.slice(0, 57)}...` : text);
  }
}

let builder: QueryBuilder | null = null;

export function openQueryBuilder(ctx: DbContext, initial?: Query): void {
  if (!ctx.info()) { toast(t('Open a database first.')); return; }
  builder ??= new QueryBuilder();
  builder.start(ctx, initial);
}
