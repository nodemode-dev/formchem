import type { ToolDef } from '../canvas/types';
import { formatKeys, type CommandDef } from '../commands/registry';
import { t } from '../i18n';
import { el, overlayRoot, setAttr, setClass, setHtml, setText, setTitle } from './dom';
import { hasIcon, icon } from './icons';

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

const S = (body: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const FILL = 'fill="currentColor" stroke="none"';

function polygon(n: number, r = 8.2, cx = 12, cy = 12.4): [number, number][] {
  const out: [number, number][] = [];
  const start = Math.PI / 2 + Math.PI / n;
  for (let k = 0; k < n; k++) {
    const a = start + (2 * Math.PI * k) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

const pts = (p: [number, number][]): string => p.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');

function ringIcon(n: number): string {
  return S(`<polygon points="${pts(polygon(n))}"/>`);
}

function benzeneIcon(): string {
  const outer = polygon(6), cx = 12, cy = 12.4;
  const inner: string[] = [];
  for (const k of [0, 2, 4]) {
    const [a, b] = [outer[k], outer[(k + 1) % 6]];
    const pull = (p: [number, number]): [number, number] => [cx + (p[0] - cx) * 0.7, cy + (p[1] - cy) * 0.7];
    const [p, q] = [pull(a), pull(b)];
    const sx = (q[0] - p[0]) * 0.14, sy = (q[1] - p[1]) * 0.14;
    inner.push(`M${(p[0] + sx).toFixed(2)} ${(p[1] + sy).toFixed(2)}L${(q[0] - sx).toFixed(2)} ${(q[1] - sy).toFixed(2)}`);
  }
  return S(`<polygon points="${pts(outer)}"/><path d="${inner.join('')}"/>`);
}

const CHEM_ICONS: Record<string, string> = {
  select: S('<path d="M6 3.5v14.6l3.8-3.7 2.7 6 2.6-1.2-2.7-5.9h5.4z"/>'),
  lasso: S('<path d="M12 4.5c-4.7 0-8.5 2.4-8.5 5.4s3.8 5.4 8.5 5.4 8.5-2.4 8.5-5.4-3.8-5.4-8.5-5.4z" stroke-dasharray="2.6 2.2"/><path d="M7.2 14.6c-1 1.7-.5 3.6 1.4 4.9"/>'),
  hand: S('<path d="M8 13V6.4a1.4 1.4 0 0 1 2.8 0v5M10.8 11V5a1.4 1.4 0 0 1 2.8 0v6M13.6 11V6a1.4 1.4 0 0 1 2.8 0v6M16.4 12V8.6a1.4 1.4 0 0 1 2.8 0V14c0 3.6-2.6 6.5-6.2 6.5h-1.1c-2.1 0-3.6-.9-4.8-2.5l-3-4.3a1.4 1.4 0 0 1 2.2-1.7L8 14"/>'),
  zoom: S('<circle cx="10.5" cy="10.5" r="6.2"/><path d="M15.2 15.2L20 20M8 10.5h5M10.5 8v5"/>'),
  single: S('<path d="M5 19L19 5"/>'),
  double: S('<path d="M3.8 17.2L17.2 3.8M6.8 20.2L20.2 6.8"/>'),
  triple: S('<path d="M3.2 15.6L15.6 3.2M5.5 18.5L18.5 5.5M8.4 20.8L20.8 8.4"/>'),
  wedge: S(`<path d="M4.6 19.6L17.1 4.1l2.8 2.8z" ${FILL}/>`),
  hash: S('<path d="M5.83 17.03l1.14 1.14M8.21 13.81l1.98 1.98M10.59 10.59l2.82 2.82M12.96 7.36l3.68 3.68M15.34 4.14l4.52 4.52"/>'),
  wavy: S('<path d="M4 20q2.5-.1 2.6-2.6t2.6-2.6 2.6-2.6 2.6-2.6 2.6-2.6 2.6-2.6"/>'),
  chain: S('<path d="M2.8 15.5l4.6-6.5 4.6 6.5 4.6-6.5 4.6 6.5"/>'),
  ring3: ringIcon(3),
  ring4: ringIcon(4),
  ring5: ringIcon(5),
  ring6: ringIcon(6),
  ring7: ringIcon(7),
  ring8: ringIcon(8),
  benzene: benzeneIcon(),
  atom: S('<path d="M3.5 19.5l4.8-4.8"/><path d="M10.5 17.5V6.5l7 11V6.5"/>'),
  text: S('<path d="M5 6.5V4.5h14v2M12 4.5v15M9.2 19.5h5.6"/>'),
  eraser: S('<path d="M9 19.5h10.5"/><path d="M4.6 14.4l8.9-8.9a2 2 0 0 1 2.8 0l2.4 2.4a2 2 0 0 1 0 2.8l-7.4 7.4a2 2 0 0 1-1.4.6H8.2a2 2 0 0 1-1.4-.6l-2.2-2.2a1 1 0 0 1 0-1.5z"/><path d="M9.4 9.6l5.2 5.2"/>'),
};

const ICON_ALIASES: Record<string, string> = {
  pointer: 'select', marquee: 'select', arrowselect: 'select', cursor: 'select', pan: 'hand', magnify: 'zoom', zoomin: 'zoom',
  bond: 'single', bondsingle: 'single', bonddouble: 'double', bondtriple: 'triple', bondwedge: 'wedge', bondhash: 'hash', bondhashed: 'hash',
  hashed: 'hash', hashedwedge: 'hash', wedgehash: 'hash', bondwavy: 'wavy', wavybond: 'wavy', bondchain: 'chain',
  cyclopropane: 'ring3', cyclobutane: 'ring4', cyclopentane: 'ring5', cyclohexane: 'ring6', cycloheptane: 'ring7', cyclooctane: 'ring8',
  ring: 'ring6', aromatic: 'benzene', benzenering: 'benzene', atomlabel: 'atom', label: 'atom', element: 'atom', textbox: 'text', erase: 'eraser',
};

export function chemIcon(name: string, size = 18): string {
  const c = canon(name);
  const key = c in CHEM_ICONS ? c : ICON_ALIASES[c] ?? (c.replace(/^(tool|bond|ring)/, '') in CHEM_ICONS ? c.replace(/^(tool|bond|ring)/, '') : '');
  if (key) return `<span class="icon" style="width:${size}px;height:${size}px" aria-hidden="true">${CHEM_ICONS[key]}</span>`;
  return icon(hasIcon(name) ? name : 'cursor', size);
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
    const onResize = (): void => this.closeFlyout(false);
    window.addEventListener('resize', onResize);
    this.offs.push(() => window.removeEventListener('resize', onResize));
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
    const r = slot.node.getBoundingClientRect();
    this.flyout.style.visibility = 'hidden';
    this.flyout.hidden = false;
    const h = this.flyout.offsetHeight;
    this.flyout.style.left = `${Math.round(r.right + 6)}px`;
    this.flyout.style.top = `${Math.round(Math.max(4, Math.min(r.top, window.innerHeight - h - 4)))}px`;
    this.flyout.style.visibility = '';
    setClass(slot.node, 'is-open', true);
    slot.node.setAttribute('aria-expanded', 'true');
    if (focus) (this.flyout.querySelector('.is-active') as HTMLElement | null ?? this.flyout.firstElementChild as HTMLElement | null)?.focus();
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
