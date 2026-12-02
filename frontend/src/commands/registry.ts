export interface CommandParam {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  required?: boolean;
  enum?: ReadonlyArray<string | number>;
  min?: number;
  max?: number;
  description?: string;
  format?: 'color';
  example?: string;
}

export interface CommandDef {
  id: string;
  label: string | (() => string);
  keys?: string[];
  group?: string;
  icon?: string;
  description?: string;
  when?: string;
  params?: Record<string, CommandParam>;
  mutates?: boolean;
  risky?: boolean;
  run: (params?: Record<string, unknown>) => unknown;
  enabled?: () => boolean;
  checked?: () => boolean;
}

export interface CatalogueEntry {
  id: string;
  label: string;
  group: string;
  keys: string[];
  icon?: string;
  description?: string;
  when?: string;
  params?: Record<string, CommandParam>;
  mutates: boolean;
  risky: boolean;
  enabled: boolean;
  checked?: boolean;
}

export interface KeyLike {
  code: string;
  key: string;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  preventDefault?: () => void;
}

export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

const CODE_KEYS: Record<string, string> = {
  BracketLeft: '[', BracketRight: ']', Equal: '=', Minus: '-', NumpadAdd: '=', NumpadSubtract: '-', Backspace: 'Backspace', Delete: 'Delete',
  Enter: 'Enter', Escape: 'Escape', Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Slash: '/', Tab: 'Tab',
  Period: '.', Comma: ',', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\',
};

export function comboOf(e: KeyLike, mac = IS_MAC): string {
  const c = e.code;
  const key = c.startsWith('Key') ? c.slice(3) : c.startsWith('Digit') ? c.slice(5) : c.startsWith('Numpad') && /\d$/.test(c) ? c.slice(6) : CODE_KEYS[c] ?? e.key;
  const parts: string[] = [];
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (mac ? e.metaKey : e.ctrlKey) parts.push('Mod');
  parts.push(key);
  return parts.join('+');
}

const GLYPHS: Record<string, string> = {
  Mod: '⌘', Shift: '⇧', Alt: '⌥', Backspace: '⌫', Delete: '⌦', Enter: '↩',
  Up: '↑', Down: '↓', Left: '←', Right: '→', Escape: 'Esc',
};

export function formatKeys(combo: string, mac = IS_MAC): string {
  const parts = combo.split('+');
  if (combo.endsWith('++')) { parts.pop(); parts[parts.length - 1] = '+'; }
  if (mac) return parts.map((p) => GLYPHS[p] ?? p).join('');
  return parts.map((p) => (p === 'Mod' ? 'Ctrl' : p)).join('+');
}

export function acceleratorOf(combo: string): string {
  const parts = combo.split('+');
  if (combo.endsWith('++')) { parts.pop(); parts[parts.length - 1] = 'Plus'; }
  return parts.map((p) => (p === 'Mod' ? 'CmdOrCtrl' : p === 'Escape' ? 'Esc' : p)).join('+');
}

type RunListener = (cmd: CommandDef, label: string, params?: Record<string, unknown>) => void;

export class CommandRegistry {
  gate: ((cmd: CommandDef) => boolean) | null = null;
  blocked: ((cmd: CommandDef) => string) | null = null;
  private readonly map = new Map<string, CommandDef>();
  private readonly byKey = new Map<string, CommandDef>();
  private readonly defaults = new Map<string, string[]>();
  private readonly changeListeners = new Set<() => void>();
  private readonly runListeners = new Set<RunListener>();

  register(...defs: CommandDef[]): () => void {
    for (const cmd of defs) {
      if (this.map.has(cmd.id)) throw new Error(`duplicate command: ${cmd.id}`);
      this.map.set(cmd.id, cmd);
      this.defaults.set(cmd.id, [...(cmd.keys ?? [])]);
      for (const k of cmd.keys ?? []) this.byKey.set(k, cmd);
    }
    this.changed();
    const ids = defs.map((d) => d.id);
    return () => { for (const id of ids) this.unregister(id); };
  }

  unregister(id: string): void {
    const c = this.map.get(id);
    if (!c) return;
    this.map.delete(id);
    this.defaults.delete(id);
    for (const k of c.keys ?? []) if (this.byKey.get(k) === c) this.byKey.delete(k);
    this.changed();
  }

  has(id: string): boolean { return this.map.has(id); }
  get(id: string): CommandDef | undefined { return this.map.get(id); }

  list(group?: string): CommandDef[] {
    const all = [...this.map.values()];
    return group === undefined ? all : all.filter((c) => (c.group ?? '') === group);
  }

  groups(): string[] { return [...new Set(this.list().map((c) => c.group ?? ''))]; }

  label(cmd: CommandDef | string): string {
    const c = typeof cmd === 'string' ? this.map.get(cmd) : cmd;
    if (!c) return '';
    return typeof c.label === 'function' ? c.label() : c.label;
  }

  keyLabel(cmd: CommandDef | string): string {
    const c = typeof cmd === 'string' ? this.map.get(cmd) : cmd;
    const k = c?.keys?.[0];
    return k ? formatKeys(k) : '';
  }

  why(cmd: CommandDef): string { return this.blocked ? this.blocked(cmd) : ''; }

  enabled(cmd: CommandDef | string): boolean {
    const c = typeof cmd === 'string' ? this.map.get(cmd) : cmd;
    if (!c) return false;
    return !this.why(c) && (!this.gate || this.gate(c)) && (c.enabled ? c.enabled() : true);
  }

  checked(cmd: CommandDef | string): boolean | undefined {
    const c = typeof cmd === 'string' ? this.map.get(cmd) : cmd;
    return c?.checked ? c.checked() : undefined;
  }

  run(id: string, params?: Record<string, unknown>): boolean {
    const cmd = this.map.get(id);
    if (!cmd || !this.enabled(cmd)) return false;
    const label = this.label(cmd);
    const out = cmd.run(params);
    if (out instanceof Promise) out.catch((e: unknown) => console.error(`[commands] ${id} failed`, e));
    this.ran(cmd, label, params);
    return true;
  }

  async call(id: string, params?: Record<string, unknown>): Promise<{ ran: boolean; result?: unknown }> {
    const cmd = this.map.get(id);
    if (!cmd || !this.enabled(cmd)) return { ran: false };
    const label = this.label(cmd);
    const result = await cmd.run(params);
    this.ran(cmd, label, params);
    return { ran: true, result };
  }

  forCombo(combo: string): CommandDef | undefined { return this.byKey.get(combo); }
  forEvent(e: KeyLike): CommandDef | undefined { return this.byKey.get(comboOf(e)); }

  dispatch(e: KeyLike): boolean {
    const cmd = this.forEvent(e);
    if (!cmd) return false;
    e.preventDefault?.();
    return this.run(cmd.id);
  }

  setKeys(id: string, keys: string[]): void {
    const cmd = this.map.get(id);
    if (!cmd) return;
    for (const k of cmd.keys ?? []) if (this.byKey.get(k) === cmd) this.byKey.delete(k);
    for (const k of keys) {
      const had = this.byKey.get(k);
      if (had && had !== cmd) had.keys = (had.keys ?? []).filter((x) => x !== k);
      this.byKey.set(k, cmd);
    }
    cmd.keys = [...keys];
    this.changed();
  }

  defaultKeys(id: string): string[] { return [...(this.defaults.get(id) ?? [])]; }

  overrides(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const [id, cmd] of this.map) {
      const d = this.defaults.get(id) ?? [], k = cmd.keys ?? [];
      if (d.length !== k.length || d.some((x, i) => x !== k[i])) out[id] = [...k];
    }
    return out;
  }

  applyOverrides(saved: Record<string, string[]>): void {
    for (const [id, keys] of Object.entries(saved)) if (this.map.has(id) && Array.isArray(keys)) this.setKeys(id, keys.filter((k) => typeof k === 'string'));
  }

  resetKeys(): void {
    this.byKey.clear();
    for (const [id, cmd] of this.map) {
      cmd.keys = [...(this.defaults.get(id) ?? [])];
      for (const k of cmd.keys) this.byKey.set(k, cmd);
    }
    this.changed();
  }

  catalogue(): CatalogueEntry[] {
    return this.list().map((c) => {
      const entry: CatalogueEntry = {
        id: c.id,
        label: this.label(c),
        group: c.group ?? '',
        keys: [...(c.keys ?? [])],
        mutates: !!c.mutates,
        risky: !!c.risky,
        enabled: this.enabled(c),
      };
      if (c.icon) entry.icon = c.icon;
      if (c.description) entry.description = c.description;
      if (c.when) entry.when = c.when;
      if (c.params) entry.params = c.params;
      if (c.checked) entry.checked = c.checked();
      return entry;
    });
  }

  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => { this.changeListeners.delete(listener); };
  }

  onRun(listener: RunListener): () => void {
    this.runListeners.add(listener);
    return () => { this.runListeners.delete(listener); };
  }

  private changed(): void { for (const l of [...this.changeListeners]) l(); }
  private ran(cmd: CommandDef, label: string, params?: Record<string, unknown>): void { for (const l of [...this.runListeners]) l(cmd, label, params); }
}

export const commands = new CommandRegistry();
