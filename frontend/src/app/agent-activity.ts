import { AgentMarks } from '../canvas/agent-marks';
import type { Box } from '../canvas/hit';
import { EMPTY_SELECTION, fragmentSelection, isEmpty, makeSelection, union } from '../canvas/selection';
import type { CanvasView } from '../canvas/view';
import { commands } from '../commands/registry';
import { session } from '../engine/session';
import { t } from '../i18n';
import { live } from '../io/live';
import { AgentActivityPanel } from '../ui/agent-activity';
import { AgentChip } from '../ui/agent-chip';
import { toast } from '../ui/toast';
import { agentCalls, type AgentCall } from './agent-calls';
import { commandStateChanged } from './commands-shell';

const PANEL_GAP = 24;
const PENDING_MS = 10_000;

export interface AgentActivityHosts { stage: HTMLElement; docSlot: HTMLElement; view: CanvasView }

function around(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function mountAgentActivity(h: AgentActivityHosts): AgentActivityPanel {
  const { view } = h;
  const marks = new AgentMarks(view);
  let panel: AgentActivityPanel | null = null;

  const reveal = (call: AgentCall): void => {
    if (!call.doc || !call.objects.length) {
      if (call.note) toast(call.note);
      return;
    }
    if (session.active?.id !== call.doc) {
      if (!session.get(call.doc)) { toast(t('The drawing this call changed is not open in this window.')); return; }
      session.activate(call.doc);
    }
    if (!view.client) return;
    const doc = view.doc;
    const present = call.objects.filter((id) => doc.objects[id] !== undefined);
    let sel = EMPTY_SELECTION;
    const others: string[] = [];
    for (const id of present) {
      const o = doc.objects[id];
      if (o.kind === 'fragment') sel = union(sel, fragmentSelection(o));
      else others.push(id);
    }
    if (others.length) sel = union(sel, makeSelection([], [], others));
    if (isEmpty(sel)) { toast(t('What this call changed is no longer in the drawing.')); return; }
    view.setSelection(sel);
    const box = around(present.map((id) => marks.boxOf(id)).filter((b): b is Box => b !== null));
    if (box) view.reveal(box, panel?.isOpen() ? { right: panel.root.offsetWidth + PANEL_GAP } : {});
    marks.flash(present);
  };

  const shown = new AgentActivityPanel(h.stage, agentCalls, { title: (doc) => session.get(doc)?.title ?? null, reveal });
  panel = shown;
  const chip = new AgentChip(h.docSlot, h.stage, agentCalls, {
    activeDoc: () => session.active?.id ?? null,
    openActivity: () => { shown.toggle(true); },
  });

  const waiting = new Map<string, { ids: string[]; at: number }>();
  agentCalls.on((e) => {
    if (e.kind !== 'call' || !e.touched.length || e.call.undone || !e.call.doc) return;
    const ids = e.touched;
    if (e.call.doc !== session.active?.id) {
      const had = waiting.get(e.call.doc);
      waiting.set(e.call.doc, { ids: [...(had?.ids ?? []), ...ids], at: performance.now() });
      return;
    }
    requestAnimationFrame(() => marks.flash(ids));
  });
  session.onActive((c) => {
    marks.clear();
    chip.sync();
    const held = c ? waiting.get(c.id) : undefined;
    if (!c || !held) return;
    waiting.delete(c.id);
    if (performance.now() - held.at < PENDING_MS) requestAnimationFrame(() => marks.flash(held.ids));
  });
  shown.onToggle(() => commandStateChanged());

  commands.register({
    id: 'agent-activity',
    label: () => t('Agent Activity'),
    group: 'Window',
    icon: 'history',
    description: 'Shows every call agents made to FormChem, newest first, with undo for the latest one and a way to stop an agent.',
    checked: () => shown.isOpen(),
    run: () => { shown.toggle(); },
  });

  agentCalls.start(live);
  return shown;
}
