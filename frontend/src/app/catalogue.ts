import type { CommandRegistry } from '../commands/registry';
import { api } from '../io/api';
import type { LiveClient } from '../io/live';
import type { MenuDef, MenuItem } from '../ui/menu';

const SETTLE_MS = 600;
const REFRESH_MS = 120000;

function menuIds(defs: MenuDef[]): string[] {
  const out = new Set<string>();
  const walk = (items: MenuItem[]): void => {
    for (const it of items) {
      if (typeof it === 'string') { if (it !== '-') out.add(it); } else walk(it.items);
    }
  };
  for (const d of defs) walk(typeof d.items === 'function' ? d.items() : d.items);
  return [...out];
}

export function mirrorCatalogue(registry: CommandRegistry, live: LiveClient, menus: () => MenuDef[]): () => void {
  let timer = 0;
  let last = '';
  const push = (): void => {
    const entries = registry.catalogue();
    const have = new Set(entries.map((e) => e.id));
    const missing = menuIds(menus()).filter((id) => !have.has(id));
    const sig = JSON.stringify(entries.map((e) => [e.id, e.label, e.enabled, e.keys]));
    if (sig === last) return;
    void api.mirrorCommands({ size: entries.length, missing, commands: entries }).then(() => { last = sig; }).catch(() => undefined);
  };
  const schedule = (): void => { window.clearTimeout(timer); timer = window.setTimeout(push, SETTLE_MS); };
  const offChange = registry.onChange(schedule);
  const offStatus = live.onStatus((s) => { if (s === 'open') { last = ''; schedule(); } });
  const every = window.setInterval(() => { last = ''; schedule(); }, REFRESH_MS);
  schedule();
  return () => { offChange(); offStatus(); window.clearInterval(every); window.clearTimeout(timer); };
}
