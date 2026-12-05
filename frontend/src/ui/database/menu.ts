import { commands, type CommandDef } from '../../commands/registry';
import { openContextMenu } from '../context-menu';
import type { MenuItem } from '../menu';

export interface DbMenuItem {
  label: string;
  icon?: string;
  enabled?: () => boolean;
  checked?: () => boolean;
  run: () => void;
}

const PREFIX = 'db-menu:';
let current: (() => void) | null = null;

export function popMenu(at: { x: number; y: number }, items: Array<DbMenuItem | '-'>, keyboard = false): boolean {
  current?.();
  const defs: CommandDef[] = [];
  const list: MenuItem[] = items.map((it, i) => {
    if (it === '-') return '-';
    const id = `${PREFIX}${i}`;
    defs.push({ id, label: it.label, group: 'Database', icon: it.icon, enabled: it.enabled, checked: it.checked, run: it.run });
    return id;
  });
  const off = commands.register(...defs);
  const done = (): void => { if (current === done) current = null; off(); };
  current = done;
  const opened = openContextMenu(at.x, at.y, list, { keyboard, onClose: () => window.setTimeout(() => { if (current === done) done(); }, 0) });
  if (!opened) done();
  return opened;
}

export function menuBelow(anchor: HTMLElement, items: Array<DbMenuItem | '-'>, keyboard = false): boolean {
  const r = anchor.getBoundingClientRect();
  return popMenu({ x: r.left, y: r.bottom + 4 }, items, keyboard);
}
