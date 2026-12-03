import type { CommandRegistry } from '../commands/registry';
import type { EngineDocumentClient } from '../engine/client';
import { session } from '../engine/session';
import { api } from '../io/api';
import type { LiveClient } from '../io/live';
import type { MenuDef, MenuItem } from '../ui/menu';
import { COMMAND_STATE_EVENT } from './commands-shell';

const SETTLE_MS = 600;
const STATE_MS = 120;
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

type Flags = Map<string, string>;

function flagsOf(registry: CommandRegistry): Flags {
  const out: Flags = new Map();
  for (const c of registry.list()) {
    const on = registry.checked(c);
    out.set(c.id, `${registry.enabled(c) ? 1 : 0}${on === undefined ? '' : on ? 1 : 0}`);
  }
  return out;
}

export function mirrorCatalogue(registry: CommandRegistry, live: LiveClient, menus: () => MenuDef[]): () => void {
  let timer = 0;
  let stateTimer = 0;
  let last = '';
  let sent: Flags = new Map();

  const push = (): void => {
    const entries = registry.catalogue();
    const have = new Set(entries.map((e) => e.id));
    const missing = menuIds(menus()).filter((id) => !have.has(id));
    const sig = JSON.stringify(entries.map((e) => [e.id, e.label, e.enabled, e.checked, e.keys]));
    if (sig === last) return;
    const flags = flagsOf(registry);
    void api.mirrorCommands({ size: entries.length, missing, commands: entries }).then(() => { last = sig; sent = flags; }).catch(() => undefined);
  };

  const pushState = (): void => {
    stateTimer = 0;
    if (!last) return;
    const flags = flagsOf(registry);
    const enabled: Record<string, boolean> = {};
    const checked: Record<string, boolean> = {};
    let n = 0;
    for (const [id, f] of flags) {
      const was = sent.get(id);
      if (was === undefined) { schedule(); return; }
      if (was === f) continue;
      enabled[id] = f[0] === '1';
      if (f.length > 1) checked[id] = f[1] === '1';
      n++;
    }
    if (!n) return;
    void api.post('/api/commands/state', { enabled, checked }).then(() => {
      for (const id of Object.keys(enabled)) sent.set(id, flags.get(id)!);
      last = 'state';
    }).catch(() => undefined);
  };

  const schedule = (): void => { window.clearTimeout(timer); timer = window.setTimeout(push, SETTLE_MS); };
  const stateSoon = (): void => { if (!stateTimer) stateTimer = window.setTimeout(pushState, STATE_MS); };

  let offDoc: (() => void) | null = null;
  const follow = (c: EngineDocumentClient | null): void => {
    offDoc?.();
    offDoc = c ? c.on((e) => { if (e.type !== 'preview') stateSoon(); }) : null;
    stateSoon();
  };

  const offChange = registry.onChange(schedule);
  const offRun = registry.onRun(stateSoon);
  const offActive = session.onActive(follow);
  document.addEventListener(COMMAND_STATE_EVENT, stateSoon);
  const offStatus = live.onStatus((s) => { if (s === 'open') { last = ''; schedule(); } });
  const every = window.setInterval(() => { last = ''; schedule(); }, REFRESH_MS);
  schedule();
  return () => {
    offChange(); offRun(); offActive(); offDoc?.(); offStatus();
    document.removeEventListener(COMMAND_STATE_EVENT, stateSoon);
    window.clearInterval(every); window.clearTimeout(timer); window.clearTimeout(stateTimer);
  };
}
