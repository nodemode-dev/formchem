import type { DocumentClient } from '../../engine/client-api';
import type { Fragment } from '../../engine/model';
import { t } from '../../i18n';
import { mountAnnouncer, type Announcer } from '../../ui/a11y-announcer';
import { hasHit, toggleHit } from '../selection';
import type { Hit } from '../types';
import type { CanvasView } from '../view';
import { ARROWS, atomHit, atomOrder, focusExists, moveAtom, moveBond, positionOf, stepAtom, type FocusHit } from './nav';
import { FocusRing } from './ring';
import { describeAtom, describeBond, selectedText } from './speech';

export type KeyResult = 'handled' | 'leave' | 'pass';

const canvasLive = (view: CanvasView): HTMLElement | null => view.root.querySelector<HTMLElement>(':scope > .fc-canvas-live');

const keyOf = (h: FocusHit | null): string => (!h ? '' : h.kind === 'atom' ? `a:${h.frag}/${h.atom}` : `b:${h.frag}/${h.bond}`);

export class CanvasA11y {
  readonly announcer: Announcer;
  private readonly ring: FocusRing;
  private readonly off: Array<() => void> = [];
  private offClient: (() => void) | null = null;
  private spoken = '';
  private spokenRef: unknown = null;
  private armed = false;
  private raf = 0;

  constructor(readonly view: CanvasView, announcer?: Announcer) {
    this.announcer = announcer ?? mountAnnouncer();
    this.ring = new FocusRing(view);
    view.root.classList.add('has-a11y');
    this.off.push(view.on('viewport', () => this.ring.place()));
    this.off.push(view.on('hover', () => this.sync()));
    this.off.push(view.on('client', () => this.watch(view.client)));
    const pointer = (): void => { if (view.keyboardCursor()) view.setKeyCursor(null, false); };
    view.root.addEventListener('pointerdown', pointer, { capture: true });
    this.off.push(() => view.root.removeEventListener('pointerdown', pointer, { capture: true }));
    this.relayCanvasPrompts();
    this.watch(view.client);
  }

  private relayCanvasPrompts(): void {
    const region = canvasLive(this.view);
    if (!region) return;
    const prompts = new Set([
      t('Press an arrow key to add a bond in that direction.'),
      t('No room for a bond in that direction.'),
      t('No bond in that direction. Press Enter, then an arrow key, to add one.'),
    ]);
    const mo = new MutationObserver(() => {
      const text = region.textContent ?? '';
      if (prompts.has(text)) this.announcer.announce(text);
    });
    mo.observe(region, { childList: true, characterData: true, subtree: true });
    this.off.push(() => mo.disconnect());
  }

  private watch(client: DocumentClient | null): void {
    this.offClient?.();
    this.offClient = client ? client.on(() => this.later()) : null;
    this.spoken = '';
    this.sync();
  }

  private later(): void {
    if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.sync(); });
  }

  focus(): FocusHit | null {
    const h = this.view.keyboardCursor();
    return focusExists(this.view.doc, h) ? h : null;
  }

  private frag(h: FocusHit): Fragment | null {
    const f = this.view.doc.objects[h.frag];
    return f?.kind === 'fragment' ? f : null;
  }

  private order() {
    const page = this.view.page();
    return page ? atomOrder(this.view.doc, page, this.view.style().bond_length) : [];
  }

  describe(h: FocusHit): string {
    const f = this.frag(h);
    if (!f) return '';
    const c = this.view.client as (DocumentClient & { unconfirmed?: number }) | null;
    const fresh = !!c?.derived && (c.unconfirmed ?? 0) === 0 && c.derived.rev === c.rev;
    const derived = fresh ? c!.derived!.fragments[f.id] ?? null : null;
    if (h.kind === 'bond') return describeBond(f, h.bond, derived);
    const order = this.order();
    const i = positionOf(order, h);
    return describeAtom(f, h.atom, derived, i >= 0 ? { index: i + 1, total: order.length } : undefined);
  }

  private sync(force = false): void {
    const raw = this.view.keyboardCursor();
    if (raw && !focusExists(this.view.doc, raw)) {
      this.view.setKeyCursor(null, false);
      return;
    }
    const h = this.focus();
    this.ring.show(h);
    const key = keyOf(h);
    const f = h ? this.frag(h) : null;
    const ref = h && f ? (h.kind === 'atom' ? f.atoms[h.atom] : f.bonds[h.bond]) : null;
    if (!force && key === this.spoken && ref === this.spokenRef) return;
    if (key !== this.spoken) this.armed = false;
    this.spoken = key;
    this.spokenRef = ref;
    if (h) this.announcer.announce(this.describe(h));
  }

  private put(h: FocusHit): void {
    this.armed = false;
    this.view.setKeyCursor(h, false);
    this.sync(true);
  }

  focusStructure(): boolean {
    if (!this.view.client) return false;
    this.view.focus();
    const now = this.focus();
    if (now) { this.sync(true); return true; }
    const sel = this.view.selection();
    for (const key of sel.atoms) {
      const [frag, atom] = key.split('/');
      const h = atomHit(frag, atom);
      if (focusExists(this.view.doc, h)) { this.put(h); return true; }
    }
    const first = this.order()[0];
    if (first) { this.put(first); return true; }
    this.announcer.announce(t('The drawing is empty. Press Enter to add a carbon atom, then Enter and an arrow key to add bonds.'));
    return false;
  }

  step(back: boolean): boolean {
    const next = stepAtom(this.order(), this.focus(), back, this.view.doc);
    if (!next) return false;
    if (document.activeElement !== this.view.root) this.view.focus();
    this.put(next);
    return true;
  }

  sayFocus(): void {
    const h = this.focus();
    if (h) this.announcer.announce(this.describe(h));
  }

  key(e: KeyboardEvent): KeyResult {
    const v = this.view;
    if (e.isComposing || !v.client || document.activeElement !== v.root) return 'pass';
    const mods = e.ctrlKey || e.metaKey || e.altKey;
    if (e.key === 'Tab' && !mods) {
      const next = stepAtom(this.order(), this.focus(), e.shiftKey, v.doc);
      if (next) { this.put(next); return 'handled'; }
      if (this.focus()) { v.setKeyCursor(null, false); this.ring.show(null); this.spoken = ''; }
      return this.order().length > 0 ? 'leave' : 'pass';
    }
    const cur = this.focus();
    if (!cur) return 'pass';
    const dir = ARROWS[e.key];
    if (dir !== undefined && !e.shiftKey) {
      const f = this.frag(cur);
      if (!f) return 'pass';
      if (mods) {
        const b = moveBond(f, cur, dir);
        if (b) this.put(b);
        else this.announcer.announce(t('No bond in that direction.'));
        return 'handled';
      }
      if (this.armed && cur.kind === 'atom') { this.armed = false; return 'pass'; }
      const a = moveAtom(f, cur, dir);
      if (a) this.put(a);
      else this.announcer.announce(cur.kind === 'atom' ? t('No bond in that direction. Press Enter, then an arrow key, to add one.') : t('No atom in that direction.'));
      return 'handled';
    }
    if (e.code === 'Space' && !mods && !e.shiftKey) {
      const sel = toggleHit(v.selection(), cur as Hit);
      v.setSelection(sel);
      this.announcer.announce(selectedText(hasHit(sel, cur as Hit)));
      return 'handled';
    }
    if (e.key === 'Enter' && !mods && !e.shiftKey && cur.kind === 'atom') this.armed = true;
    if (e.key === 'Escape') this.armed = false;
    return 'pass';
  }

  destroy(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.offClient?.();
    for (const f of this.off.splice(0)) f();
    this.ring.destroy();
    this.view.root.classList.remove('has-a11y');
    if (active === this) active = null;
  }
}

let active: CanvasA11y | null = null;
let installed = false;

function route(e: KeyboardEvent): void {
  if (!active || e.defaultPrevented) return;
  const r = active.key(e);
  if (r === 'handled') e.preventDefault();
  else if (r === 'leave') e.stopImmediatePropagation();
}

export function installA11yKeys(): void {
  if (installed) return;
  installed = true;
  window.addEventListener('keydown', route, { capture: true });
}

export function mountCanvasA11y(view: CanvasView, announcer?: Announcer): CanvasA11y {
  installA11yKeys();
  active?.destroy();
  active = new CanvasA11y(view, announcer);
  return active;
}
