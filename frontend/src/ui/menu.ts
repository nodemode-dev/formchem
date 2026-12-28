import { el, q, setClass, setDisabled, setText, setTitle } from './dom';
import { icon } from './icons';
import { IS_MAC, type CommandRegistry } from '../commands/registry';
import { t } from '../i18n';
import { closeUnlessKeyboard } from './touch';

export type MenuItem = string | '-' | SubMenu;
export interface SubMenu { label: string; items: MenuItem[] }
export interface MenuDef { label: string; items: MenuItem[] | (() => MenuItem[]) }
const isSub = (i: MenuItem): i is SubMenu => typeof i === 'object';

const MENU_SHARE = 0.75, MENU_PAD = 4;
export const menuCap = (top: number): number => Math.max(0, Math.min(Math.floor(window.innerHeight * MENU_SHARE), Math.floor(window.innerHeight - top - MENU_PAD)));
export const barFloor = (): number => { const r = document.querySelector('.fc-menubar')?.getBoundingClientRect(); return r && r.height > 0 ? r.bottom + MENU_PAD : MENU_PAD; };
export const MENU_CARD = '<div class="fc-menu" role="menu" hidden><div class="fc-menu-list" role="none"></div><div class="fc-menu-more" aria-hidden="true"><svg viewBox="0 0 12 8"><path d="M1.5 1.5 6 6l4.5-4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div></div>';

export function moreHint(panel: HTMLElement, list: HTMLElement, instant = false, capped = true): void {
  const more = capped && !panel.hidden && list.scrollHeight - list.clientHeight - list.scrollTop > 1;
  if (instant) setClass(panel, 'no-fade', true);
  setClass(panel, 'has-more', more);
  if (instant) { void getComputedStyle(panel.lastElementChild ?? panel).opacity; setClass(panel, 'no-fade', false); }
}

export const modalOpen = (): boolean => Array.from(document.querySelectorAll('dialog[open], [aria-modal="true"]')).some((n) => !n.closest('[hidden]'));

export function restoreFocus(back: HTMLElement | null): void {
  if (back?.isConnected && back !== document.body) back.focus();
  else if (document.activeElement instanceof HTMLElement && document.activeElement.closest('.fc-menu')) document.activeElement.blur();
}

const AIM_MS = 260;
let px = NaN, py = NaN, tracking = false;

function track(): void {
  if (tracking) return;
  tracking = true;
  document.addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; }, { capture: true, passive: true });
}

interface Pt { x: number; y: number }

function cameFrom(e: PointerEvent): Pt | null {
  return e.pointerType === 'mouse' && !Number.isNaN(px) ? { x: px, y: py } : null;
}

function within(a: Pt, e: PointerEvent, r: DOMRect): boolean {
  const pad = 8;
  const [b, c]: Pt[] = r.top >= a.y ? [{ x: r.left - pad, y: r.top }, { x: r.right + pad, y: r.top }]
    : r.left >= a.x ? [{ x: r.left, y: r.top - pad }, { x: r.left, y: r.bottom + pad }]
    : r.right <= a.x ? [{ x: r.right, y: r.top - pad }, { x: r.right, y: r.bottom + pad }] : [a, a];
  const side = (p: Pt, q: Pt): number => (e.clientX - q.x) * (p.y - q.y) - (p.x - q.x) * (e.clientY - q.y);
  const d = [side(a, b), side(b, c), side(c, a)];
  return b !== a && !(d.some((v) => v < 0) && d.some((v) => v > 0));
}

export class PopupMenu {
  readonly panel: HTMLElement;
  private readonly list: HTMLElement;
  private rows: Array<{ id: string; node: HTMLButtonElement }> = [];
  private subs: Array<{ sub: SubMenu; node: HTMLButtonElement; menu: PopupMenu }> = [];
  private key = '';
  private openSub: PopupMenu | null = null;
  private subTop = 0;
  private aim = 0;
  private from: Pt | null = null;
  private floor: number | null = null;
  private typed = '';
  private typedAt = 0;
  onClose: (() => void) | null = null;

  constructor(private readonly commands: CommandRegistry, private readonly parent: PopupMenu | null = null, standalone = false) {
    track();
    this.panel = el(MENU_CARD);
    this.list = q(this.panel, '.fc-menu-list');
    document.getElementById('overlay-root')?.appendChild(this.panel);
    this.panel.addEventListener('contextmenu', (e) => e.preventDefault());
    this.list.addEventListener('scroll', () => { if (this.list.scrollTop !== this.subTop) this.closeSub(); this.showMore(); }, { passive: true });
    if (standalone) document.addEventListener('pointerdown', (e) => { if (this.isOpen && !this.contains(e.target as Node)) this.close(); }, true);
  }

  get isOpen(): boolean { return !this.panel.hidden; }

  get empty(): boolean { return !this.rows.length && !this.subs.length; }

  contains(t: Node): boolean { return this.panel.contains(t) || !!this.openSub?.contains(t); }

  setItems(items: MenuItem[]): void {
    const key = JSON.stringify(items, (_k, v: unknown) => (typeof v === 'string' && v !== '-' && !this.commands.has(v) ? `!${v}` : v));
    if (key === this.key) return;
    this.key = key;
    this.closeSub();
    for (const s of this.subs) s.menu.panel.remove();
    this.list.replaceChildren();
    this.rows = [];
    this.subs = [];
    this.panel.classList.toggle('has-checks', items.some((i) => typeof i === 'string' && i !== '-' && !!this.commands.get(i)?.checked));
    let gap = false;
    const add = (node: HTMLElement): void => {
      if (gap && this.list.childElementCount) this.list.appendChild(el('<div class="fc-menu-sep" role="separator"></div>'));
      gap = false;
      this.list.appendChild(node);
    };
    for (const item of items) {
      if (item === '-') { gap = true; continue; }
      if (isSub(item)) {
        const menu = new PopupMenu(this.commands, this);
        menu.setItems(item.items);
        if (menu.empty) { menu.panel.remove(); continue; }
        const node = el<HTMLButtonElement>(`<button class="fc-menu-item fc-menu-sub" role="menuitem" aria-haspopup="menu" type="button"><span class="fc-menu-check"></span><span class="fc-menu-label"></span><span class="fc-menu-keys">${icon('chevronRight', 12)}</span></button>`);
        setText(q(node, '.fc-menu-label'), t(item.label));
        node.dataset.sub = item.label.toLowerCase();
        node.addEventListener('pointerenter', (e) => this.hover(e, node, () => this.showSub(menu, node), true));
        node.addEventListener('pointermove', (e) => this.hover(e, node, () => this.showSub(menu, node), false));
        node.addEventListener('click', () => this.showSub(menu, node));
        this.subs.push({ sub: item, node, menu });
        add(node);
        continue;
      }
      const cmd = this.commands.get(item);
      if (!cmd) continue;
      const node = el<HTMLButtonElement>(`<button class="fc-menu-item" role="menuitem" type="button"><span class="fc-menu-check">${icon('check', 14)}</span><span class="fc-menu-label"></span><span class="fc-menu-keys"></span></button>`);
      node.dataset.cmd = item;
      node.addEventListener('pointerenter', (e) => this.hover(e, node, () => this.closeSub(), true));
      node.addEventListener('pointermove', (e) => this.hover(e, node, () => this.closeSub(), false));
      node.addEventListener('click', () => { this.root().close(); this.commands.run(item); });
      this.rows.push({ id: item, node });
      add(node);
    }
  }

  private root(): PopupMenu { let m: PopupMenu = this; while (m.parent) m = m.parent; return m; }

  items(): HTMLButtonElement[] { return Array.from(this.list.children).filter((n): n is HTMLButtonElement => n instanceof HTMLButtonElement && !n.disabled); }

  deepest(): PopupMenu { let m: PopupMenu = this; while (m.openSub?.isOpen) m = m.openSub; return m; }

  focusRow(row: HTMLElement): void {
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  focusFirst(): void { const f = this.items()[0]; if (f) this.focusRow(f); }

  openSubAt(row: HTMLElement): PopupMenu | null {
    const s = this.subs.find((x) => x.node === row);
    if (!s) return null;
    this.showSub(s.menu, row);
    return s.menu;
  }

  leave(): boolean {
    const p = this.parent;
    if (!p) return false;
    const row = p.subs.find((x) => x.menu === this)?.node;
    p.closeSub();
    if (row) p.focusRow(row);
    return true;
  }

  nav(e: KeyboardEvent): boolean {
    const items = this.items(), at = items.findIndex((n) => n === document.activeElement);
    const go = (i: number): void => { if (items.length) this.focusRow(items[(i + items.length) % items.length]); };
    switch (e.key) {
      case 'ArrowDown': go(at + 1); return true;
      case 'ArrowUp': go(at < 0 ? -1 : at - 1); return true;
      case 'Home': case 'PageUp': go(0); return true;
      case 'End': case 'PageDown': go(-1); return true;
      case 'ArrowRight': { const sub = at >= 0 ? this.openSubAt(items[at]) : null; if (!sub) return false; sub.focusFirst(); return true; }
      case 'ArrowLeft': case 'Escape': return this.leave();
      case 'Enter': case ' ': {
        if (at < 0) return true;
        const sub = this.openSubAt(items[at]);
        if (sub) sub.focusFirst(); else items[at].click();
        return true;
      }
    }
    if (e.key.length !== 1 || !/\S/.test(e.key) || e.shiftKey) return false;
    const now = performance.now(), word = now - this.typedAt < 700 ? this.typed + e.key.toLowerCase() : e.key.toLowerCase();
    this.typed = word;
    this.typedAt = now;
    const starts = (n: HTMLElement): boolean => (n.querySelector('.fc-menu-label')?.textContent ?? '').trim().toLowerCase().startsWith(word);
    const from = word.length === 1 ? at + 1 : Math.max(0, at);
    for (let k = 0; k < items.length; k++) { const n = items[(from + k) % items.length]; if (starts(n)) { this.focusRow(n); break; } }
    return true;
  }

  private hover(e: PointerEvent, row: HTMLButtonElement, act: () => void, entered: boolean): void {
    if (entered && !row.disabled && this.panel.contains(document.activeElement)) row.focus({ preventScroll: true });
    const sub = this.openSub;
    if (!sub?.isOpen) { if (entered) act(); return; }
    if (entered) this.from = cameFrom(e);
    window.clearTimeout(this.aim);
    if (!this.from || !within(this.from, e, sub.panel.getBoundingClientRect())) { act(); return; }
    this.aim = window.setTimeout(() => { if (row.matches(':hover')) act(); }, AIM_MS);
  }

  private showSub(menu: PopupMenu, row: HTMLElement): void {
    if (this.openSub === menu && menu.isOpen) return;
    this.closeSub();
    this.openSub = menu;
    this.subTop = this.list.scrollTop;
    setClass(row, 'is-open', true);
    row.setAttribute('aria-expanded', 'true');
    menu.onClose = () => { setClass(row, 'is-open', false); row.setAttribute('aria-expanded', 'false'); };
    menu.openBeside(row.getBoundingClientRect());
  }

  private closeSub(): void {
    window.clearTimeout(this.aim);
    const s = this.openSub;
    this.openSub = null;
    s?.close();
  }

  openAt(x: number, y: number): void {
    this.floor = barFloor();
    this.refresh();
    this.panel.style.visibility = 'hidden';
    this.panel.hidden = false;
    this.panel.style.maxHeight = `${menuCap(this.floor)}px`;
    this.list.scrollTop = 0;
    const { width: w, height: h } = this.panel.getBoundingClientRect();
    const fitsRight = x + w <= window.innerWidth - MENU_PAD, fitsBelow = y + h <= window.innerHeight - MENU_PAD;
    const left = Math.max(MENU_PAD, Math.min(fitsRight ? x : x - w, window.innerWidth - w - MENU_PAD));
    const top = Math.max(this.floor, Math.min(fitsBelow ? y : y - h, window.innerHeight - h - MENU_PAD));
    this.panel.style.left = `${Math.round(left)}px`;
    this.panel.style.top = `${Math.round(top)}px`;
    this.showMore(true);
    this.panel.style.visibility = '';
  }

  openUnder(x: number, y: number): void {
    this.floor = y;
    this.refresh();
    this.panel.style.visibility = 'hidden';
    this.panel.hidden = false;
    this.panel.style.maxHeight = `${menuCap(y)}px`;
    this.list.scrollTop = 0;
    const w = this.panel.offsetWidth;
    const left = Math.max(MENU_PAD, Math.min(x, window.innerWidth - w - MENU_PAD));
    this.panel.style.left = `${Math.round(left)}px`;
    this.panel.style.top = `${Math.round(y)}px`;
    this.showMore(true);
    this.panel.style.visibility = '';
  }

  private openBeside(row: DOMRect): void {
    this.refresh();
    this.panel.style.visibility = 'hidden';
    this.panel.hidden = false;
    const floor = this.root().floor, pad = MENU_PAD;
    this.panel.style.maxHeight = floor === null ? '' : `${menuCap(floor)}px`;
    this.list.scrollTop = 0;
    const w = this.panel.offsetWidth, h = this.panel.offsetHeight;
    const right = row.right - 2, left = row.left - w + 2;
    const x = right + w <= window.innerWidth - pad ? right : Math.max(pad, left);
    const y = Math.max(floor ?? pad, Math.min(row.top - pad, window.innerHeight - h - pad));
    this.panel.style.left = `${Math.round(x)}px`;
    this.panel.style.top = `${Math.round(y)}px`;
    this.showMore(true);
    this.panel.style.visibility = '';
  }

  fit(): void {
    if (!this.isOpen) return;
    const floor = this.root().floor;
    if (floor !== null) this.panel.style.maxHeight = `${menuCap(floor)}px`;
    const { top, height } = this.panel.getBoundingClientRect();
    this.panel.style.top = `${Math.round(Math.max(floor ?? MENU_PAD, Math.min(top, window.innerHeight - height - MENU_PAD)))}px`;
    this.showMore(true);
    this.openSub?.fit();
  }

  showMore(instant = false): void { moreHint(this.panel, this.list, instant, this.root().floor !== null); }

  update(items?: MenuItem[]): void {
    if (items) this.setItems(items);
    if (!this.isOpen) return;
    this.refresh();
    this.showMore();
    this.openSub?.update();
  }

  private refresh(): void {
    for (const r of this.rows) {
      const cmd = this.commands.get(r.id);
      if (!cmd) continue;
      setText(q(r.node, '.fc-menu-label'), t(this.commands.label(cmd)));
      setText(q(r.node, '.fc-menu-keys'), this.commands.keyLabel(cmd));
      setDisabled(r.node, !this.commands.enabled(cmd));
      const why = t(this.commands.why(cmd));
      if (why || r.node.dataset.why) { setTitle(r.node, why); r.node.dataset.why = why; }
      const on = !!cmd.checked?.();
      setClass(r.node, 'is-checked', on);
      if (cmd.checked) r.node.setAttribute('aria-checked', String(on));
    }
  }

  close(): void {
    this.closeSub();
    if (this.panel.hidden) return;
    this.panel.hidden = true;
    this.onClose?.();
  }
}

const itemsOf = (def: MenuDef): MenuItem[] => (typeof def.items === 'function' ? def.items() : def.items);

const BARS: MenuBar[] = [];
export const menuBarOpen = (): boolean => BARS.some((b) => b.isOpen);

export class MenuBar {
  private readonly bars: Array<{ btn: HTMLButtonElement; menu: PopupMenu; def: MenuDef }> = [];
  private openIndex = -1;
  private aim = 0;
  private from: Pt | null = null;
  private returnTo: HTMLElement | null = null;
  private barBack: HTMLElement | null = null;
  private altLone = false;
  private readonly moreAt: number;
  private keep: number;

  constructor(private readonly host: HTMLElement, commands: CommandRegistry, defs: MenuDef[]) {
    this.moreAt = this.keep = defs.length;
    BARS.push(this);
    const overflow: MenuDef = { label: 'More menus', items: () => this.bars.slice(this.keep, this.moreAt).map((b) => ({ label: b.def.label, items: itemsOf(b.def) })) };
    [...defs, overflow].forEach((def, i) => {
      const more = def === overflow;
      const btn = el<HTMLButtonElement>(`<button class="fc-menu-btn${more ? ' fc-menu-overflow is-folded' : ''}" type="button" aria-haspopup="menu" aria-expanded="false">${more ? icon('more3', 16) : ''}</button>`);
      if (more) { setTitle(btn, t(def.label)); btn.setAttribute('aria-label', t(def.label)); } else setText(btn, t(def.label));
      btn.dataset.menu = more ? 'more' : def.label.toLowerCase();
      host.appendChild(btn);
      const menu = new PopupMenu(commands);
      menu.setItems(itemsOf(def));
      menu.onClose = () => {
        if (this.openIndex !== i) return;
        const inside = !!document.activeElement?.closest('.fc-menu'), back = this.returnTo;
        this.openIndex = -1;
        this.mark(btn, false);
        this.returnTo = null;
        if (inside) restoreFocus(back);
      };
      btn.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; e.preventDefault(); if (this.openIndex === i) this.close(); else this.open(i); });
      btn.addEventListener('pointerenter', (e) => this.over(i, e, true));
      btn.addEventListener('pointermove', (e) => this.over(i, e, false));
      this.bars.push({ btn, menu, def });
    });
    document.addEventListener('pointerdown', (e) => {
      this.altLone = false;
      if (this.openIndex < 0) return;
      const m = this.bars[this.openIndex];
      const tg = e.target as Node;
      if (!m.menu.contains(tg) && !m.btn.contains(tg)) this.close();
    }, true);
    window.addEventListener('blur', () => { this.close(); this.altLone = false; setClass(document.documentElement, 'is-menu-mnemonics', false); });
    closeUnlessKeyboard(() => this.close(), () => { if (this.openIndex >= 0) this.bars[this.openIndex].menu.fit(); });
    document.addEventListener('keydown', (e) => this.key(e), true);
    document.addEventListener('keyup', (e) => this.altUp(e), true);
    commands.onChange(() => this.update());
  }

  update(): void {
    if (this.openIndex < 0) return;
    const b = this.bars[this.openIndex];
    b.menu.update(itemsOf(b.def));
  }

  get isOpen(): boolean { return this.openIndex >= 0; }

  private live(i: number): boolean { return i === this.moreAt ? this.keep < this.moreAt : i < this.keep; }

  private step(from: number, dir: 1 | -1): number {
    const n = this.bars.length;
    let i = from;
    do i = (i + dir + n) % n; while (!this.live(i));
    return i;
  }

  private widths(): { gap: number; each: number[] } {
    return { gap: Number.parseFloat(getComputedStyle(this.host).columnGap) || 0, each: this.bars.map((b) => b.btn.getBoundingClientRect().width) };
  }

  need(): number {
    const { gap, each } = this.widths();
    return each.slice(0, this.moreAt).reduce((s, w) => s + w + gap, -gap);
  }

  fold(room: number): void {
    const { gap, each } = this.widths();
    let keep = this.moreAt;
    if (each.slice(0, this.moreAt).reduce((s, w) => s + w + gap, -gap) > room) {
      let used = each[this.moreAt];
      keep = 0;
      while (keep < this.moreAt && used + gap + each[keep] <= room) { used += gap + each[keep]; keep += 1; }
    }
    if (keep === this.keep) return;
    if (this.openIndex >= 0) this.close();
    this.keep = keep;
    this.bars.forEach((b, i) => setClass(b.btn, 'is-folded', !this.live(i)));
  }

  private reveal(i: number, keyboard: boolean): void {
    const more = this.bars[this.moreAt].menu;
    const row = more.panel.querySelector<HTMLElement>(`[data-sub="${CSS.escape(this.bars[i].def.label.toLowerCase())}"]`);
    const sub = row ? more.openSubAt(row) : null;
    if (!row || !sub || !keyboard) return;
    more.focusRow(row);
    sub.focusFirst();
  }

  private mark(btn: HTMLButtonElement, on: boolean): void {
    setClass(btn, 'is-open', on);
    btn.setAttribute('aria-expanded', String(on));
  }

  private over(i: number, e: PointerEvent, entered: boolean): void {
    if (this.openIndex < 0 || this.openIndex === i) { if (entered) window.clearTimeout(this.aim); return; }
    if (entered) this.from = cameFrom(e);
    window.clearTimeout(this.aim);
    if (!this.from || !within(this.from, e, this.bars[this.openIndex].menu.panel.getBoundingClientRect())) { this.open(i); return; }
    this.aim = window.setTimeout(() => { if (this.openIndex >= 0 && this.openIndex !== i && this.bars[i].btn.matches(':hover')) this.open(i); }, AIM_MS);
  }

  private shown(): boolean { return this.bars.length > 0 && this.bars[0].btn.getClientRects().length > 0; }

  private altUp(e: KeyboardEvent): void {
    if (e.key !== 'Alt') return;
    setClass(document.documentElement, 'is-menu-mnemonics', false);
    if (!this.altLone) return;
    this.altLone = false;
    if (this.openIndex >= 0 || modalOpen() || !this.shown()) return;
    e.preventDefault();
    const from = document.activeElement;
    this.barBack = from instanceof HTMLElement && !this.bars.some((b) => b.btn === from) ? from : this.barBack;
    this.bars[this.step(this.bars.length - 1, 1)].btn.focus();
  }

  private leaveBar(): void {
    const back = this.barBack;
    this.barBack = null;
    if (back?.isConnected && back !== document.body) back.focus(); else (document.activeElement as HTMLElement | null)?.blur();
  }

  private key(e: KeyboardEvent): void {
    const stop = (): void => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Alt') {
      if (!e.repeat && !IS_MAC && this.openIndex < 0 && this.shown() && !modalOpen() && !e.ctrlKey && !e.metaKey && !e.shiftKey) { this.altLone = true; setClass(document.documentElement, 'is-menu-mnemonics', true); }
      return;
    }
    this.altLone = false;
    if (this.openIndex < 0) {
      if (modalOpen() || e.ctrlKey || e.metaKey || !this.shown()) return;
      const at = this.bars.findIndex((b) => b.btn === document.activeElement);
      if (at >= 0 && !e.altKey && !e.shiftKey) {
        const focus = (i: number): void => this.bars[i].btn.focus();
        if (e.key === 'ArrowRight') { stop(); focus(this.step(at, 1)); return; }
        if (e.key === 'ArrowLeft') { stop(); focus(this.step(at, -1)); return; }
        if (e.key === 'Home') { stop(); focus(this.step(this.bars.length - 1, 1)); return; }
        if (e.key === 'End') { stop(); focus(this.step(0, -1)); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') { stop(); this.open(at, true); return; }
        if (e.key === 'Escape') { stop(); this.leaveBar(); return; }
        if (e.key.length === 1 && /\S/.test(e.key)) {
          const hit = this.bars.findIndex((b) => (b.btn.textContent ?? '').trim().charAt(0).toLowerCase() === e.key.toLowerCase());
          if (hit >= 0) { stop(); this.open(hit, true); }
          return;
        }
      }
      if (e.key === 'F10' && !e.altKey && !e.shiftKey) { stop(); this.open(0, true); return; }
      if (!e.altKey || e.shiftKey || IS_MAC || !/^Key[A-Z]$/.test(e.code)) return;
      const letter = e.code.slice(3).toLowerCase();
      const hit = this.bars.findIndex((b) => (b.btn.textContent ?? '').trim().charAt(0).toLowerCase() === letter);
      if (hit < 0) return;
      stop();
      this.open(hit, true);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const cur = this.bars[this.openIndex].menu.deepest();
    if (cur.nav(e)) { stop(); return; }
    if (e.key === 'ArrowRight') { stop(); this.open(this.step(this.openIndex, 1), true); }
    else if (e.key === 'ArrowLeft') { stop(); this.open(this.step(this.openIndex, -1), true); }
    else if (e.key === 'Escape') { stop(); this.close(); }
    else if (e.key === 'Tab') { stop(); this.close(); }
  }

  open(i: number, keyboard = false): void {
    if (!this.live(i)) { if (i !== this.moreAt) { this.open(this.moreAt, keyboard); this.reveal(i, keyboard); } return; }
    const from = document.activeElement, keep = this.returnTo;
    this.shut();
    this.returnTo = keep ?? (keyboard && from instanceof HTMLElement && !from.closest('.fc-menu') && !this.bars.some((b) => b.btn === from) ? from : null);
    const b = this.bars[i];
    b.menu.setItems(itemsOf(b.def));
    this.openIndex = i;
    this.mark(b.btn, true);
    const r = b.btn.getBoundingClientRect();
    b.menu.openUnder(r.left, r.bottom + MENU_PAD);
    if (keyboard) b.menu.focusFirst();
  }

  private shut(): void {
    window.clearTimeout(this.aim);
    if (this.openIndex < 0) return;
    const b = this.bars[this.openIndex];
    this.openIndex = -1;
    this.mark(b.btn, false);
    b.menu.close();
  }

  close(): void {
    const inside = !!document.activeElement?.closest('.fc-menu');
    this.shut();
    const back = this.returnTo;
    this.returnTo = null;
    if (inside) restoreFocus(back);
  }
}
