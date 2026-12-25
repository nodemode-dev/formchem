import type { ToolDef } from '../canvas/types';
import { formatKeys, type CommandDef } from '../commands/registry';
import { t } from '../i18n';
import { el, overlayRoot, setAttr, setClass, setHtml, setText, setTitle } from './dom';
import { hasIcon, icon } from './icons';
import { closeUnlessKeyboard } from './touch';

export interface RailView {
  tools(): ToolDef[];
  activeTool(): string;
  setTool(id: string): boolean;
  lastToolIn(group: string): string | undefined;
  on(ev: 'tool', fn: () => void): () => void;
  focus?(): void;
}

export interface RailGroup { id: string; label: string; key: string; family: number }

export const RAIL_GROUPS: readonly RailGroup[] = [
  { id: 'select', label: 'Selection', key: 'V', family: 0 },
  { id: 'bond', label: 'Bonds', key: 'B', family: 1 },
  { id: 'chain', label: 'Chain', key: 'C', family: 1 },
  { id: 'ring', label: 'Rings', key: 'R', family: 1 },
  { id: 'atom', label: 'Atom Label', key: 'A', family: 1 },
  { id: 'text', label: 'Text', key: 'T', family: 2 },
  { id: 'arrow', label: 'Arrows', key: 'W', family: 4 },
  { id: 'symbol', label: 'Symbols', key: 'P', family: 4 },
  { id: 'bracket', label: 'Brackets', key: 'K', family: 4 },
  { id: 'orbital', label: 'Orbitals', key: 'O', family: 4 },
  { id: 'shape', label: 'Shapes', key: 'G', family: 5 },
  { id: 'table', label: 'Table', key: '', family: 5 },
  { id: 'tlc', label: 'TLC', key: '', family: 5 },
  { id: 'image', label: 'Image', key: '', family: 5 },
  { id: 'eraser', label: 'Eraser', key: 'E', family: 2 },
  { id: 'hand', label: 'Hand', key: 'H', family: 3 },
  { id: 'zoom', label: 'Zoom', key: 'Z', family: 3 },
];

const GROUP_ALIASES: Record<string, string> = {
  selection: 'select', marquee: 'select', lasso: 'select', move: 'select',
  bonds: 'bond', rings: 'ring', templates: 'ring', template: 'ring',
  label: 'atom', labels: 'atom', atoms: 'atom', atomlabel: 'atom', element: 'atom',
  erase: 'eraser', pan: 'hand', view: 'hand', magnify: 'zoom', chains: 'chain',
};

const canon = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export const railGroupOf = (def: ToolDef): string => {
  const g = canon(def.group);
  return GROUP_ALIASES[g] ?? g;
};

const ICON_ALIASES: Record<string, string> = {
  select: 'cursor', pointer: 'cursor', marquee: 'cursor', pan: 'hand', zoom: 'zoomIn', magnify: 'zoomIn',
  single: 'bondSingle', double: 'bondDouble', triple: 'bondTriple', wedge: 'bondWedge', hash: 'bondHash', wavy: 'bondWavy',
  benzene: 'ringBenzene', cyclohexane: 'ring6', atom: 'atomLabel', label: 'atomLabel', text: 'textBox',
};

export function chemIcon(name: string, size = 18): string {
  return icon(hasIcon(name) ? name : ICON_ALIASES[name] ?? 'cursor', size);
}

interface Slot { group: RailGroup; node: HTMLButtonElement; sep: HTMLElement; tools: ToolDef[] }

const HOLD_MS = 350;

export class ToolRail {
  readonly node: HTMLElement;
  private readonly flyout: HTMLElement;
  private slots: Slot[] = [];
  private flyFor: Slot | null = null;
  private suppress = false;
  private recent: string[] = [];
  private readonly offs: Array<() => void> = [];

  constructor(host: HTMLElement, private readonly view: RailView) {
    this.node = el(`<div class="fc-rail" role="toolbar" aria-orientation="vertical" aria-label="${t('Tools')}"></div>`);
    this.flyout = el(`<div class="fc-rail-flyout" role="menu" hidden></div>`);
    host.classList.add('has-rail');
    host.prepend(this.node);
    overlayRoot().appendChild(this.flyout);
    this.build();
    this.offs.push(view.on('tool', () => {
      const id = this.view.activeTool();
      this.recent = [id, ...this.recent.filter((x) => x !== id)];
      this.sync();
    }));
    const outside = (e: PointerEvent): void => { if (!this.flyout.hidden && !this.flyout.contains(e.target as Node) && !this.flyFor?.node.contains(e.target as Node)) this.closeFlyout(false); };
    document.addEventListener('pointerdown', outside, true);
    this.offs.push(() => document.removeEventListener('pointerdown', outside, true));
    this.offs.push(closeUnlessKeyboard(() => this.closeFlyout(false), () => { if (this.flyFor) this.placeFlyout(this.flyFor); }));
    this.node.addEventListener('keydown', (e) => this.railKey(e));
    this.flyout.addEventListener('keydown', (e) => this.flyKey(e));
    this.sync();
  }

  groups(): Array<{ group: RailGroup; tools: ToolDef[] }> {
    const by = new Map<string, ToolDef[]>();
    for (const d of this.view.tools()) {
      const g = railGroupOf(d);
      const list = by.get(g);
      if (list) list.push(d);
      else by.set(g, [d]);
    }
    const out: Array<{ group: RailGroup; tools: ToolDef[] }> = [];
    for (const g of RAIL_GROUPS) {
      const tools = by.get(g.id);
      if (tools?.length) out.push({ group: g, tools });
      by.delete(g.id);
    }
    for (const [id, tools] of by) out.push({ group: { id, label: tools[0].label, key: '', family: 4 }, tools });
    return out;
  }

  rebuild(): void {
    this.closeFlyout(false);
    this.build();
    this.sync();
  }

  private build(): void {
    const groups = this.groups();
    while (this.slots.length < groups.length) this.slots.push(this.makeSlot());
    let family = -1;
    this.slots.forEach((slot, i) => {
      const g = groups[i];
      slot.node.hidden = slot.sep.hidden = !g;
      if (!g) return;
      slot.group = g.group;
      slot.tools = g.tools;
      slot.sep.hidden = family === -1 || family === g.group.family;
      family = g.group.family;
      slot.node.dataset.group = g.group.id;
      setClass(slot.node, 'has-group', g.tools.length > 1);
      slot.node.setAttribute('aria-haspopup', g.tools.length > 1 ? 'menu' : 'false');
    });
    const first = this.slots.find((s) => !s.node.hidden);
    for (const s of this.slots) s.node.tabIndex = s === first ? 0 : -1;
  }

  private makeSlot(): Slot {
    const node = el<HTMLButtonElement>('<button class="fc-rail-tool" type="button" aria-pressed="false"></button>');
    const sep = el('<span class="fc-rail-sep" aria-hidden="true"></span>');
    const slot: Slot = { group: RAIL_GROUPS[0], node, sep, tools: [] };
    let hold = 0;
    node.addEventListener('click', () => {
      if (this.suppress) { this.suppress = false; return; }
      this.pick(this.current(slot));
    });
    node.addEventListener('pointerdown', (e) => {
      this.suppress = false;
      if (e.button !== 0 || slot.tools.length < 2) return;
      hold = window.setTimeout(() => { this.suppress = true; this.openFlyout(slot, false); }, HOLD_MS);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) node.addEventListener(ev, () => window.clearTimeout(hold));
    node.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (slot.tools.length > 1) this.openFlyout(slot, e.button !== 2);
    });
    this.node.append(sep, node);
    return slot;
  }

  private current(slot: Slot): ToolDef {
    const active = this.view.activeTool();
    const here = slot.tools.find((d) => d.id === active);
    if (here) return here;
    const last = this.view.lastToolIn(slot.tools[0].group);
    return slot.tools.find((d) => d.id === last) ?? slot.tools[0];
  }

  private pick(def: ToolDef | undefined): void {
    if (!def) return;
    this.view.setTool(def.id);
    this.view.focus?.();
  }

  private keyText(def: ToolDef, group: RailGroup): string {
    const own = def.keys?.[0] ?? group.key;
    return own ? formatKeys(own) : '';
  }

  private sync(): void {
    const active = this.view.activeTool();
    for (const slot of this.slots) {
      if (slot.node.hidden) continue;
      const def = this.current(slot);
      setHtml(slot.node, chemIcon(def.icon, 20), `${def.id}:${def.icon}`);
      const key = this.keyText(def, slot.group);
      const label = t(def.label);
      const more = slot.tools.length > 1 ? ` · ${t('hold or right-click for more')}` : '';
      setTitle(slot.node, `${label}${key ? ` (${key})` : ''}${more}`);
      setAttr(slot.node, 'aria-label', label);
      const on = slot.tools.some((d) => d.id === active);
      setClass(slot.node, 'is-active', on);
      setAttr(slot.node, 'aria-pressed', on ? 'true' : 'false');
    }
    if (this.flyFor) for (const row of Array.from(this.flyout.children)) setClass(row, 'is-active', (row as HTMLElement).dataset.tool === active);
  }

  openFlyout(slot: Slot, focus: boolean): void {
    this.flyFor = slot;
    this.flyout.replaceChildren();
    const active = this.view.activeTool();
    for (const def of slot.tools) {
      const row = el<HTMLButtonElement>(`<button class="fc-rail-fly-item" role="menuitemradio" type="button" tabindex="-1">${chemIcon(def.icon, 18)}<span class="fc-rail-fly-label"></span><span class="fc-rail-fly-key"></span></button>`);
      row.dataset.tool = def.id;
      setText(row.querySelector('.fc-rail-fly-label'), t(def.label));
      setText(row.querySelector('.fc-rail-fly-key'), def.keys?.[0] ? formatKeys(def.keys[0]) : '');
      setClass(row, 'is-active', def.id === active);
      row.setAttribute('aria-checked', def.id === active ? 'true' : 'false');
      row.addEventListener('click', () => { this.closeFlyout(false); this.pick(def); });
      this.flyout.appendChild(row);
    }
    this.flyout.style.visibility = 'hidden';
    this.flyout.hidden = false;
    this.placeFlyout(slot);
    this.flyout.style.visibility = '';
    setClass(slot.node, 'is-open', true);
    slot.node.setAttribute('aria-expanded', 'true');
    if (focus) (this.flyout.querySelector('.is-active') as HTMLElement | null ?? this.flyout.firstElementChild as HTMLElement | null)?.focus();
  }

  private placeFlyout(slot: Slot): void {
    const r = slot.node.getBoundingClientRect(), h = this.flyout.offsetHeight;
    this.flyout.style.left = `${Math.round(r.right + 6)}px`;
    this.flyout.style.top = `${Math.round(Math.max(4, Math.min(r.top, window.innerHeight - h - 4)))}px`;
  }

  closeFlyout(refocus: boolean): void {
    if (this.flyout.hidden) return;
    const slot = this.flyFor;
    this.flyout.hidden = true;
    this.flyFor = null;
    if (slot) {
      setClass(slot.node, 'is-open', false);
      slot.node.setAttribute('aria-expanded', 'false');
      if (refocus) slot.node.focus();
    }
  }

  get flyoutOpen(): boolean { return !this.flyout.hidden; }

  private visible(): Slot[] { return this.slots.filter((s) => !s.node.hidden); }

  private railKey(e: KeyboardEvent): void {
    const slots = this.visible();
    const at = slots.findIndex((s) => s.node === document.activeElement);
    if (at < 0) return;
    const go = (i: number): void => {
      const s = slots[(i + slots.length) % slots.length];
      for (const x of slots) x.node.tabIndex = x === s ? 0 : -1;
      s.node.focus();
    };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(slots.length - 1);
    else if (e.key === 'ArrowRight' && slots[at].tools.length > 1) this.openFlyout(slots[at], true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  private flyKey(e: KeyboardEvent): void {
    const rows = Array.from(this.flyout.querySelectorAll<HTMLButtonElement>('.fc-rail-fly-item'));
    const at = rows.findIndex((r) => r === document.activeElement);
    if (e.key === 'ArrowDown') rows[(at + 1) % rows.length]?.focus();
    else if (e.key === 'ArrowUp') rows[(at - 1 + rows.length) % rows.length]?.focus();
    else if (e.key === 'Escape' || e.key === 'ArrowLeft' || e.key === 'Tab') this.closeFlyout(true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  selectGroup(id: string, cycle = false): boolean {
    const slot = this.visible().find((s) => s.group.id === id);
    if (!slot) return false;
    const cur = this.current(slot);
    if (cycle && slot.tools.length > 1) {
      const i = slot.tools.indexOf(cur);
      const next = slot.tools[(i + 1) % slot.tools.length];
      this.view.setTool(next.id);
      return true;
    }
    const plain = slot.tools.filter((d) => !d.keys?.some((k) => k !== slot.group.key));
    const pool = plain.length ? plain : slot.tools;
    const pick = pool.includes(cur) ? cur : this.recent.map((id) => pool.find((d) => d.id === id)).find((d) => !!d) ?? pool[0];
    this.view.setTool(pick.id);
    return true;
  }

  commands(): CommandDef[] {
    const out: CommandDef[] = [];
    const used = new Set<string>();
    for (const { group, tools } of this.groups()) {
      if (!group.key) continue;
      used.add(group.key);
      out.push({ id: `tool-${group.id}`, label: () => t(group.label), group: 'Tools', keys: [group.key], run: () => { this.selectGroup(group.id); } });
      if (tools.length > 1) {
        used.add(`Shift+${group.key}`);
        out.push({ id: `tool-${group.id}-next`, label: () => `${t(group.label)}: ${t('Next Tool')}`, group: 'Tools', keys: [`Shift+${group.key}`], run: () => { this.selectGroup(group.id, true); } });
      }
    }
    for (const def of this.view.tools()) {
      const keys = (def.keys ?? []).filter((k) => !used.has(k));
      for (const k of keys) used.add(k);
      out.push({ id: `tool:${def.id}`, label: () => t(def.label), group: 'Tools', keys, checked: () => this.view.activeTool() === def.id, run: () => { this.view.setTool(def.id); } });
    }
    return out;
  }

  destroy(): void {
    for (const off of this.offs.splice(0)) off();
    this.flyout.remove();
    this.node.parentElement?.classList.remove('has-rail');
    this.node.remove();
  }
}

export function mountToolRail(host: HTMLElement, view: RailView): ToolRail {
  return new ToolRail(host, view);
}
