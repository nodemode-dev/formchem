import { REACTION_ROLES, type ReactionRole } from '../chem/reaction-roles';
import type { Id } from '../engine/model';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, escapeHtml, patchList, q, setClass, setText } from './dom';

export interface RoleRow { id: Id; label: string; detail: string; role: ReactionRole; selected: boolean }

const ROLE_LABEL: Readonly<Record<ReactionRole, string>> = { reactant: 'Reactant', product: 'Product', agent: 'Agent', condition: 'Condition', none: 'None' };

let dlg: Dialog | null = null;
let pick: ((v: Map<Id, ReactionRole> | null) => void) | null = null;
let rows: RoleRow[] = [];

function finish(v: Map<Id, ReactionRole> | null): void {
  const done = pick;
  pick = null;
  done?.(v);
}

function build(): Dialog {
  const d = new Dialog(t('Set Reaction Roles'), 480);
  d.body.appendChild(el(`<div class="fc-roles">
<p class="fc-roles-step fc-note"></p>
<div class="fc-roles-list" role="list"></div>
</div>`));
  d.button(t('Cancel'), 'ghost', () => d.close());
  d.button(t('Apply'), 'primary', () => {
    const out = new Map<Id, ReactionRole>();
    for (const row of rows) {
      const sel = d.body.querySelector<HTMLSelectElement>(`.fc-roles-row[data-key="${CSS.escape(row.id)}"] select`);
      const v = sel?.value as ReactionRole | undefined;
      if (v && v !== row.role) out.set(row.id, v);
    }
    finish(out);
    d.close();
  });
  d.onClose = () => finish(null);
  return d;
}

const options = (): string => REACTION_ROLES.map((r) => `<option value="${r}">${escapeHtml(t(ROLE_LABEL[r]))}</option>`).join('');

export function askReactionRoles(stepLabel: string, list: RoleRow[]): Promise<Map<Id, ReactionRole> | null> {
  const d = (dlg ??= build());
  finish(null);
  rows = list;
  setText(q(d.body, '.fc-roles-step'), stepLabel);
  patchList(q(d.body, '.fc-roles-list'), list, {
    key: (r) => r.id,
    create: () => {
      const node = el(`<label class="fc-roles-row" role="listitem"><span class="fc-roles-name"></span><span class="fc-roles-detail" translate="no"></span><select class="fc-input fc-roles-select">${options()}</select></label>`);
      return node;
    },
    update: () => undefined,
  });
  for (const r of list) {
    const node = q(d.body, `.fc-roles-row[data-key="${CSS.escape(r.id)}"]`);
    setText(q(node, '.fc-roles-name'), r.label);
    setText(q(node, '.fc-roles-detail'), r.detail);
    setClass(node, 'is-selected', r.selected);
    q<HTMLSelectElement>(node, 'select').value = r.role;
  }
  return new Promise((resolve) => {
    pick = resolve;
    const first = list.find((r) => r.selected) ?? list[0];
    d.open(first ? d.body.querySelector<HTMLSelectElement>(`.fc-roles-row[data-key="${CSS.escape(first.id)}"] select`) : null);
  });
}
