import { fragmentsTouched, isEmpty } from '../canvas/selection';
import type { CanvasView } from '../canvas/view';
import { quickFormula } from '../chem/formula';
import { canTakeRole, reactionRoleOps, REACTION_ROLES, roleOf, type ReactionRole } from '../chem/reaction-roles';
import { reactionSteps, stepFor } from '../chem/stoich';
import { commands, type CommandDef } from '../commands/registry';
import type { DocumentClient } from '../engine/client-api';
import { isFragment, type Id } from '../engine/model';
import { reactionsApi, warningText, type CheckAnswer, type ReactionFormat, type StepRef } from '../engine/reactions-api';
import { session } from '../engine/session';
import { t } from '../i18n';
import { copyText, Dialog, promptName } from '../ui/dialogs';
import { el, inTauri, setText } from '../ui/dom';
import { askReactionRoles, type RoleRow } from '../ui/roles-dialog';
import { toast } from '../ui/toast';

export interface ReactionCommandDeps {
  view: CanvasView;
  homeOpen(): boolean;
}

const NEED_DRAWING = 'Open or create a drawing first';
const NEED_REACTION = 'Draw a reaction arrow with reactants and products first';
const EXT: Record<ReactionFormat, string> = { rxn: 'rxn', rxnv3000: 'rxn', smiles: 'smi' };

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));
const fail = (what: string) => (e: unknown): void => { toast(`${t(what)}: ${errText(e)}`, 'error'); };

function scopeIds(view: CanvasView): Id[] | null {
  const s = view.selection();
  return isEmpty(s) ? null : [...new Set<Id>([...fragmentsTouched(s), ...s.objects])];
}

function chosenStep(view: CanvasView, client: DocumentClient): StepRef | null {
  return stepFor(client.doc, scopeIds(view), view.page()?.id ?? null)?.ref ?? null;
}

async function ensureStep(view: CanvasView, client: DocumentClient): Promise<StepRef | null> {
  const have = chosenStep(view, client);
  if (have) return have;
  const page = view.page()?.id;
  const done = await reactionsApi.perceive(client.id, page);
  const found = done.pages.find((p) => p.page === page) ?? done.pages[0];
  const r = found?.reactions[0];
  const s = r?.steps[0];
  if (found && r && s) return { page: found.page, reaction: r.id, step: s.id };
  toast(t('No reaction found: draw an arrow with structures on both sides.'), 'error');
  return null;
}

async function perceive(view: CanvasView, client: DocumentClient): Promise<void> {
  const done = await reactionsApi.perceive(client.id, view.page()?.id);
  const steps = done.summary.reduce((n, s) => n + s.steps, 0);
  const found = done.summary.reduce((n, s) => n + s.reactions, 0);
  if (!steps) { toast(t('No reaction found: draw an arrow with structures on both sides.')); return; }
  toast(`${t('Reactions')}: ${found}, ${t('steps')}: ${steps}${done.changed ? '' : ` (${t('unchanged')})`}`);
}

async function mapAtoms(view: CanvasView, client: DocumentClient): Promise<void> {
  const step = await ensureStep(view, client);
  if (!step) return;
  const done = await reactionsApi.map(client.id, step);
  const m = done.mapping;
  const c = m.centres;
  const quality = m.quality === 'complete' ? t('complete') : m.quality ?? '';
  const centres = c ? `; ${t('bonds broken')} ${c.broken}, ${t('formed')} ${c.formed}, ${t('changed order')} ${c.order}` : '';
  toast(`${t('Mapped atoms')}: ${m.mapped ?? 0} (${quality})${centres}`);
}

async function clearMap(view: CanvasView, client: DocumentClient): Promise<void> {
  const step = chosenStep(view, client);
  if (!step) { toast(t(NEED_REACTION), 'error'); return; }
  const done = await reactionsApi.clearMap(client.id, step);
  toast(done.changed ? `${t('Cleared atom map numbers')}: ${done.mapping.cleared ?? 0}` : t('The step has no atom mapping.'));
}

let checkDialog: Dialog | null = null;

function row(text: string, cls = ''): HTMLElement {
  const r = el(`<div class="fc-check-row${cls}"><span class="fc-check-text" translate="no"></span></div>`);
  setText(r.firstElementChild, text);
  return r;
}

const num = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(3));

function showCheck(view: CanvasView, client: DocumentClient, step: StepRef, res: CheckAnswer): void {
  const dlg = (checkDialog ??= new Dialog(t('Check Balance'), 480));
  dlg.body.replaceChildren();
  dlg.foot.replaceChildren();
  const list = el('<div class="fc-check-list"></div>');
  const head = el('<p class="fc-note"></p>');
  setText(head, res.balanced ? t('The reaction is balanced.') : t('The reaction is not balanced.'));
  list.appendChild(head);
  for (const e of res.elements) list.appendChild(row(`${e.element}: ${num(e.left)} / ${num(e.right)}${e.diff ? `  (${e.diff > 0 ? '+' : ''}${num(e.diff)})` : ''}`));
  list.appendChild(row(`${t('Charge')}: ${num(res.charge.left)} / ${num(res.charge.right)}`));
  list.appendChild(row(`${t('Mass')}: ${res.mass.left.toFixed(2)} / ${res.mass.right.toFixed(2)} g/mol`));
  for (const w of res.warnings) { const text = warningText(w); if (text) list.appendChild(row(text)); }
  const co = res.suggestion?.co_products?.[0];
  if (co) list.appendChild(row(`${t('Missing co-products')}: ${co.add.map((a) => `${a.coefficient > 1 ? `${a.coefficient} ` : ''}${a.name}`).join(', ')}`));
  dlg.body.appendChild(list);
  if (res.suggestion?.coefficients) {
    dlg.button(t('Balance'), 'primary', () => {
      dlg.close();
      void reactionsApi.balance(client.id, step).then(() => toast(t('Balanced the reaction.'))).catch(fail('Could not balance the reaction'));
    });
  }
  dlg.button(t('Close'), res.suggestion?.coefficients ? 'ghost' : 'primary', () => { dlg.close(); view.focus(); });
  dlg.open();
}

async function check(view: CanvasView, client: DocumentClient): Promise<void> {
  const step = await ensureStep(view, client);
  if (!step) return;
  showCheck(view, client, step, await reactionsApi.check(client.id, step));
}

async function balance(view: CanvasView, client: DocumentClient): Promise<void> {
  const step = await ensureStep(view, client);
  if (!step) return;
  const done = await reactionsApi.balance(client.id, step);
  toast(done.changed ? t('Balanced the reaction.') : t('The reaction is already balanced.'));
}

function noteWarnings(list: Array<string | { text?: string; code?: string }>): string {
  const first = list.map(warningText).find(Boolean);
  return first ? ` (${first})` : '';
}

async function copyReaction(view: CanvasView, client: DocumentClient, format: ReactionFormat): Promise<void> {
  const step = await ensureStep(view, client);
  if (!step) return;
  const out = await reactionsApi.exportText(client.id, step, format);
  if (!(await copyText(out.text))) throw new Error(t('the clipboard is not available'));
  toast(`${format === 'smiles' ? t('Copied the reaction SMILES') : t('Copied the reaction as RXN')}${noteWarnings(out.warnings)}`);
}

function stemOf(client: DocumentClient): string {
  return (client.doc.title || 'reaction').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'reaction';
}

async function exportReaction(view: CanvasView, client: DocumentClient, format: ReactionFormat): Promise<void> {
  const step = await ensureStep(view, client);
  if (!step) return;
  const name = `${stemOf(client)}.${EXT[format]}`;
  if (inTauri()) {
    const { invoke } = await import('@tauri-apps/api/core');
    const path = await invoke<string | null>('plugin:dialog|save', { options: { defaultPath: name, filters: [{ name: format === 'smiles' ? 'SMILES' : 'RXN', extensions: [EXT[format]] }] } });
    if (!path) return;
    const out = await reactionsApi.exportFile(client.id, step, format, path);
    toast(`${t('Exported the reaction to')} ${out.path ?? path}${noteWarnings(out.warnings)}`);
    return;
  }
  const out = await reactionsApi.exportText(client.id, step, format);
  const url = URL.createObjectURL(new Blob([out.text], { type: format === 'smiles' ? 'chemical/x-daylight-smiles' : 'chemical/x-mdl-rxnfile' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`${t('Exported the reaction to')} ${name}${noteWarnings(out.warnings)}`);
}

function roleRow(view: CanvasView, client: DocumentClient, id: Id, role: ReactionRole, selected: boolean): RoleRow {
  const o = client.doc.objects[id];
  if (isFragment(o)) {
    const formula = client.derived?.fragments[id]?.formula || quickFormula(o, client.doc.expansions);
    return { id, label: o.name || formula || id, detail: o.name ? formula : '', role, selected };
  }
  const runs = (o as { runs?: { t?: string }[] } | undefined)?.runs;
  const text = Array.isArray(runs) ? runs.map((r) => r.t ?? '').join('').replace(/\s+/g, ' ').trim() : '';
  return { id, label: text.length > 48 ? `${text.slice(0, 47)}...` : text || t(o?.kind === 'text' || o?.kind === 'caption' ? 'Text' : 'Object'), detail: '', role, selected };
}

async function setRoles(view: CanvasView, client: DocumentClient, params?: Record<string, unknown>): Promise<void> {
  const ref = await ensureStep(view, client);
  const entry = ref ? reactionSteps(client.doc).find((e) => e.ref.step === ref.step) : null;
  if (!ref || !entry) return;
  const step = entry.step;
  const picked = Array.isArray(params?.objects) ? (params.objects as unknown[]).filter((x): x is Id => typeof x === 'string') : scopeIds(view) ?? [];
  const chosen = picked.filter((id) => canTakeRole(client.doc, step, id));
  let changes: Map<Id, ReactionRole> | null;
  if (typeof params?.role === 'string') {
    if (!REACTION_ROLES.includes(params.role as ReactionRole)) throw new Error(`role must be one of ${REACTION_ROLES.join(', ')}`);
    changes = new Map(chosen.map((id) => [id, params.role as ReactionRole]));
  } else {
    const members = [...step.reactants, ...step.agents, ...(step.conditions ?? []), ...step.products];
    const ids = [...new Set([...chosen, ...members])].filter((id) => canTakeRole(client.doc, step, id));
    if (!ids.length) { toast(t('Select the structures or text to give a role first.')); return; }
    const want = new Set(chosen);
    const stepLabel = `${t('Reaction')} ${entry.reactionIndex + 1}, ${t('step')} ${entry.index + 1}`;
    changes = await askReactionRoles(stepLabel, ids.map((id) => roleRow(view, client, id, roleOf(step, id), want.has(id))));
  }
  if (!changes?.size || view.client !== client) return;
  const ops = reactionRoleOps(client.doc, ref, changes);
  if (ops.length) client.commit(t('Set Reaction Roles'), ops);
}

async function readClipboard(): Promise<string | null> {
  try {
    const text = await navigator.clipboard.readText();
    if (text.trim()) return text;
  } catch { void 0; }
  return promptName(t('Insert Reaction'), '', t('Insert'), t('Reaction SMILES or RXN'));
}

async function importReaction(view: CanvasView): Promise<void> {
  const text = await readClipboard();
  if (!text?.trim()) return;
  const client = session.active ?? await session.create({});
  const done = await reactionsApi.importText(client.id, text, view.client === client ? view.page()?.id : undefined);
  toast(`${t('Inserted a reaction')} (${done.format})${noteWarnings(done.warnings)}`);
}

export function registerReactionCommands(deps: ReactionCommandDeps): () => void {
  const { view } = deps;
  const open = (): boolean => !!view.client && !deps.homeOpen();
  const hasSteps = (): boolean => open() && !!view.client && reactionSteps(view.client.doc).length > 0;
  const on = (what: string, fn: (v: CanvasView, c: DocumentClient) => Promise<void>) => (): void => {
    const c = view.client;
    if (c) void fn(view, c).catch(fail(what));
  };
  const defs: CommandDef[] = [
    { id: 'perceive-reactions', label: () => t('Perceive Reactions'), group: 'Reaction', icon: 'arrow', mutates: true, description: 'Reads the reaction arrows on the page and stores each step with its reactants, products, agents and conditions, as one undo step.', when: NEED_DRAWING, enabled: open, run: on('Could not perceive the reactions', perceive) },
    { id: 'set-reaction-roles', label: () => t('Set Reaction Roles...'), group: 'Reaction', mutates: true, description: 'Sets the role of the selected structures or text in the selected reaction step (reactant, product, agent, condition or none) and marks the step\'s roles as set by hand, as one undo step. Without role it opens a dialog listing the step\'s members and the selection.', params: { role: { type: 'string', enum: ['reactant', 'product', 'agent', 'condition', 'none'], description: 'Role to give the objects; leave it out to open the dialog' }, objects: { type: 'array', description: 'Object ids to change; default the selection' } }, when: NEED_DRAWING, enabled: open, run: (params) => { const c = view.client; if (c) return setRoles(view, c, params).catch(fail('Could not set the reaction roles')); return undefined; } },
    { id: 'map-atoms', label: () => t('Map Atoms'), group: 'Reaction', mutates: true, description: 'Maps the atoms of the selected reaction step (perceiving reactions first when none is stored) and marks the bonds broken, formed and changed, as one undo step.', when: NEED_DRAWING, enabled: open, run: on('Could not map the atoms', mapAtoms) },
    { id: 'clear-mapping', label: () => t('Clear Atom Mapping'), group: 'Reaction', mutates: true, description: 'Removes the atom map numbers and reacting-centre marks of the selected reaction step.', when: NEED_REACTION, enabled: hasSteps, run: on('Could not clear the mapping', clearMap) },
    { id: 'check-reaction', label: () => t('Check Balance...'), group: 'Reaction', icon: 'approve', description: 'Shows the element, charge and mass balance of the selected reaction step, with a suggestion when it is not balanced.', when: NEED_DRAWING, enabled: open, run: on('Could not check the reaction', check) },
    { id: 'balance-reaction', label: () => t('Balance Reaction'), group: 'Reaction', mutates: true, description: 'Sets the coefficients of the selected reaction step to the balanced values, as one undo step.', when: NEED_DRAWING, enabled: open, run: on('Could not balance the reaction', balance) },
    { id: 'copy-reaction-smiles', label: () => t('Copy Reaction SMILES'), group: 'Reaction', icon: 'copy', when: NEED_DRAWING, enabled: open, run: on('Could not copy the reaction', (v, c) => copyReaction(v, c, 'smiles')) },
    { id: 'copy-reaction-rxn', label: () => t('Copy Reaction as RXN'), group: 'Reaction', icon: 'copy', when: NEED_DRAWING, enabled: open, run: on('Could not copy the reaction', (v, c) => copyReaction(v, c, 'rxn')) },
    { id: 'export-reaction-smiles', label: () => t('Export Reaction SMILES...'), group: 'Reaction', icon: 'download', when: NEED_DRAWING, enabled: open, run: on('Could not export the reaction', (v, c) => exportReaction(v, c, 'smiles')) },
    { id: 'export-reaction-rxn', label: () => t('Export Reaction as RXN...'), group: 'Reaction', icon: 'download', when: NEED_DRAWING, enabled: open, run: on('Could not export the reaction', (v, c) => exportReaction(v, c, 'rxn')) },
    { id: 'paste-reaction', label: () => t('Insert Reaction from Clipboard'), group: 'Reaction', icon: 'paste', mutates: true, description: 'Reads reaction SMILES or an RXN file from the clipboard and lays it out on the page with its roles set, as one undo step.', enabled: () => !deps.homeOpen(), run: () => { void importReaction(view).catch(fail('Could not insert the reaction')); } },
  ];
  return commands.register(...defs);
}
