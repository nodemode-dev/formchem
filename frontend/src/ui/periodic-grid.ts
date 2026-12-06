import { elementPatch } from '../canvas/tools/build';
import { commitDraft, draftFor } from '../canvas/tools/common';
import { hoverKey } from '../canvas/tools/hotkeys';
import type { Hit, Tool, ToolContext, ToolDef, ToolPointer } from '../canvas/types';
import { elementInfo } from '../chem/elements';
import { ELEMENTS, isFragment } from '../engine/model';
import { t } from '../i18n';
import { el, overlayRoot, patchList, q, setAttr, setClass, setHidden, setText } from './dom';

export interface PeriodicGrid {
  readonly root: HTMLElement;
  set(selected: Iterable<string>): void;
  focusSymbol(symbol: string): void;
}

const ORGANIC = new Set(['H', 'B', 'C', 'N', 'O', 'F', 'Si', 'P', 'S', 'Cl', 'Se', 'Br', 'I']);
const F_START = { 6: 57, 7: 89 } as const;

function cell(symbol: string): { row: number; col: number } | null {
  const info = elementInfo(symbol);
  if (!info) return null;
  if (info.group !== null) return { row: info.period, col: info.group };
  const start = F_START[info.period as 6 | 7];
  return start ? { row: info.period + 3, col: 3 + info.z - start } : null;
}

export function createPeriodicGrid(onPick: (symbol: string, e: MouseEvent | KeyboardEvent) => void): PeriodicGrid {
  const root = el('<div class="fc-ptable" role="group"></div>');
  const buttons = new Map<string, HTMLButtonElement>();
  for (const symbol of ELEMENTS) {
    const at = cell(symbol);
    if (!at) continue;
    const info = elementInfo(symbol)!;
    const b = el<HTMLButtonElement>(`<button class="fc-ptable-el is-${info.block}${ORGANIC.has(symbol) ? ' is-organic' : ''}" type="button" data-el="${symbol}" aria-pressed="false" translate="no"></button>`);
    b.textContent = symbol;
    b.title = `${symbol} (${info.z})`;
    b.style.gridRow = String(at.row);
    b.style.gridColumn = String(at.col);
    buttons.set(symbol, b);
    root.appendChild(b);
  }
  root.appendChild(el('<span class="fc-ptable-gap" aria-hidden="true"></span>'));
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-el]');
    if (b?.dataset.el) onPick(b.dataset.el, e);
  });
  root.addEventListener('keydown', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-el]');
    if (!b?.dataset.el) return;
    const at = cell(b.dataset.el);
    if (!at) return;
    const step: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    const d = step[e.key];
    if (!d) return;
    e.preventDefault();
    for (let k = 1; k < 18; k++) {
      const row = at.row + d[0] * k, col = at.col + d[1] * k;
      const hit = [...buttons.entries()].find(([s]) => { const c = cell(s); return c?.row === row && c.col === col; });
      if (hit) { hit[1].focus(); return; }
      if (row < 1 || row > 10 || col < 1 || col > 18) return;
    }
  });
  return {
    root,
    set(selected) {
      const on = new Set(selected);
      for (const [s, b] of buttons) {
        setClass(b, 'is-on', on.has(s));
        setAttr(b, 'aria-pressed', String(on.has(s)));
      }
    },
    focusSymbol(symbol) { buttons.get(symbol)?.focus(); },
  };
}

const RECENT_KEY = 'formchem.recentElements';
const RECENT_MAX = 8;
let current = 'C';

export const currentElement = (): string => current;

export function recentElements(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string' && ELEMENTS.includes(s)).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

function remember(symbol: string): void {
  current = symbol;
  const next = [symbol, ...recentElements().filter((s) => s !== symbol)].slice(0, RECENT_MAX);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { return; }
}

class PickedElementTool implements Tool {
  readonly id = 'element';
  readonly cursor = 'crosshair';

  move(ctx: ToolContext, p: ToolPointer): void {
    ctx.setHover(p.hit);
  }

  up(ctx: ToolContext, p: ToolPointer): void {
    if (p.button !== 0) return;
    const h = p.hit;
    if (h.kind === 'atom') {
      const d = draftFor(ctx, [h.frag]);
      if (!isFragment(d.doc.objects[h.frag])) return;
      d.setAtom(h.frag, h.atom, elementPatch(current));
      commitDraft(ctx, 'Set element', d);
    } else if (h.kind === 'none') {
      const d = draftFor(ctx);
      const fid = d.newFragment();
      d.addAtom(fid, p.doc, current);
      commitDraft(ctx, 'Add atom', d);
    }
  }

  key(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean {
    return hoverKey(ctx, e, hover);
  }
}

export const ELEMENT_TOOL_DEF: ToolDef = { id: 'element', label: 'Element from the periodic table', icon: 'periodicTable', group: 'atom', create: () => new PickedElementTool() };

class ElementPicker {
  private readonly root: HTMLElement;
  private readonly recent: HTMLElement;
  private readonly grid: PeriodicGrid;
  private onPick: ((symbol: string) => void) | null = null;
  private back: HTMLElement | null = null;

  constructor() {
    this.root = el(`<div class="fc-popover" role="dialog" hidden tabindex="-1" style="display:grid;gap:8px;width:min(560px,calc(100vw - 16px));padding:10px 12px 12px">
<div style="display:flex;align-items:center;gap:6px;color:var(--text-secondary);font-size:var(--fc-12);font-weight:600"><span class="fc-elpick-title"></span></div>
<div class="fc-elpick-recent" role="group" style="display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:2px;min-height:26px"></div>
</div>`);
    setText(q(this.root, '.fc-elpick-title'), t('Periodic Table'));
    setAttr(this.root, 'aria-label', t('Periodic Table'));
    this.recent = q(this.root, '.fc-elpick-recent');
    setAttr(this.recent, 'aria-label', t('Recent elements'));
    this.grid = createPeriodicGrid((s) => this.pick(s));
    this.root.appendChild(this.grid.root);
    this.recent.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-el]');
      if (b?.dataset.el) this.pick(b.dataset.el);
    });
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    });
    document.addEventListener('pointerdown', (e) => { if (!this.root.hidden && !this.root.contains(e.target as Node)) this.close(); }, true);
    overlayRoot().appendChild(this.root);
  }

  open(x: number, y: number, onPick: (symbol: string) => void): void {
    this.onPick = onPick;
    patchList(this.recent, recentElements(), {
      key: (s) => s,
      create: (s) => {
        const b = el<HTMLButtonElement>('<button class="fc-ptable-el is-organic" type="button" translate="no"></button>');
        b.dataset.el = s;
        b.textContent = s;
        setClass(b, 'is-on', s === current);
        return b;
      },
      update: (b, s) => setClass(b, 'is-on', s === current),
    });
    this.grid.set([current]);
    if (this.root.hidden) this.back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.root.style.visibility = 'hidden';
    setHidden(this.root, false);
    const r = this.root.getBoundingClientRect();
    this.root.style.left = `${Math.round(Math.max(8, Math.min(x, window.innerWidth - r.width - 8)))}px`;
    this.root.style.top = `${Math.round(y + r.height + 8 > window.innerHeight ? Math.max(8, window.innerHeight - r.height - 8) : y)}px`;
    this.root.style.visibility = '';
    this.grid.focusSymbol(current);
  }

  close(): void {
    if (this.root.hidden) return;
    setHidden(this.root, true);
    this.onPick = null;
    if (this.root.contains(document.activeElement) && this.back?.isConnected) this.back.focus();
    this.back = null;
  }

  private pick(symbol: string): void {
    const fn = this.onPick;
    remember(symbol);
    this.close();
    fn?.(symbol);
  }
}

let picker: ElementPicker | null = null;

export function openElementPicker(x: number, y: number, onPick: (symbol: string) => void): void {
  picker ??= new ElementPicker();
  picker.open(x, y, onPick);
}
