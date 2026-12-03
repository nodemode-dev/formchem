import { elementInfo } from '../chem/elements';
import { ELEMENTS } from '../engine/model';
import { el, setAttr, setClass } from './dom';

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
