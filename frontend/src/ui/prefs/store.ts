import { STYLE_PRESETS, type StyleOverride } from '../../engine/model';
import { api } from '../../io/api';
import { inTauri, isMac } from '../dom';

export type PrefValue = boolean | number | string;
export type Settings = Record<string, unknown>;

export const ENGINE_DEFAULTS = {
  autosave: true,
  autosaveInterval: 60,
  drawStyle: 'journal1996',
  bondLength: 14.4,
  lineWidth: 0.6,
  boldWidth: 2,
  labelSize: 10,
  scaleLabels: true,
  colorAtoms: false,
  carbonLabels: 'none',
  valenceWarnings: true,
  implicitHydrogens: true,
  stereoLabels: false,
  aromaticStyle: 'alternating',
  expandAbbreviations: true,
  display3d: 'ballStick',
  forceField: 'MMFF94',
  quality3d: 'standard',
  exportDpi: 300,
  embedEditable: true,
  transparentBackground: false,
  lookupNames: false,
  checkUpdates: false,
  fetchTools: false,
} satisfies Record<string, PrefValue>;

export type PrefKey = keyof typeof ENGINE_DEFAULTS;

export const DRAW_STYLE_PRESETS: Readonly<Record<string, string>> = {
  journal1996: 'journal-1996',
  journalCompact: 'journal-b',
  presentation: 'large-screen',
  largePrint: 'new-document',
};

export function drawStylePreset(value: string): string {
  return DRAW_STYLE_PRESETS[value] ?? 'journal-1996';
}

export function drawStyleNumbers(value: string): Record<'bondLength' | 'lineWidth' | 'boldWidth' | 'labelSize', number> {
  const p = STYLE_PRESETS[drawStylePreset(value)];
  return { bondLength: p.bond_length ?? 14.4, lineWidth: p.line_width ?? 0.6, boldWidth: p.bold_width ?? 2, labelSize: p.label_font?.size ?? 10 };
}

export function drawStyleOverride(): StyleOverride {
  const d = drawStyleNumbers(String(cache.drawStyle ?? ENGINE_DEFAULTS.drawStyle));
  const num = (k: 'bondLength' | 'lineWidth' | 'boldWidth' | 'labelSize'): number => {
    const v = cache[k];
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : d[k];
  };
  const label = STYLE_PRESETS[drawStylePreset(String(cache.drawStyle ?? ENGINE_DEFAULTS.drawStyle))].label_font;
  return { bond_length: num('bondLength'), line_width: num('lineWidth'), bold_width: num('boldWidth'), label_font: { family: label?.family ?? 'Arimo', size: num('labelSize') } };
}
export const isPrefKey = (k: string): k is PrefKey => Object.prototype.hasOwnProperty.call(ENGINE_DEFAULTS, k);

export const PREFS_EVENT = 'formchem:prefs-changed';
export const MENUS_IN_WINDOW_KEY = 'formchem.menusInWindow';
export const RAIL_KEY = 'formchem.prefsRailCollapsed';
export const SKIPPED_UPDATE_KEY = 'formchem.skippedUpdate';

export const macDesktop = (): boolean => inTauri() && isMac;
export const str = (v: unknown): string => (typeof v === 'string' ? v : '');
export const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function local(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function setLocal(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { void 0; }
}

let cache: Settings = {};
let loaded = false;
let loading: Promise<Settings> | null = null;

export const settingsLoaded = (): boolean => loaded;

export function loadSettings(fresh = false): Promise<Settings> {
  if (loading && !fresh) return loading;
  const p = api.settings().then((s) => { cache = s ?? {}; loaded = true; return cache; }).catch(() => cache);
  loading = p;
  p.finally(() => { if (loading === p) loading = null; });
  return p;
}

export function settingsNow(): Settings { return cache; }

type Widen<T> = T extends boolean ? boolean : T extends number ? number : T extends string ? string : T;

export function pref<K extends PrefKey>(key: K): Widen<(typeof ENGINE_DEFAULTS)[K]> {
  const v = cache[key];
  const d = ENGINE_DEFAULTS[key];
  return (typeof v === typeof d ? v : d) as Widen<(typeof ENGINE_DEFAULTS)[K]>;
}

function announce(keys: string[]): void {
  document.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: { keys } }));
}

export async function saveSettings(patch: Settings): Promise<Settings> {
  const out = await api.setSettings(patch);
  cache = out && typeof out === 'object' ? { ...cache, ...out } : { ...cache, ...patch };
  announce(Object.keys(patch));
  return cache;
}

export const setPref = (key: PrefKey, value: PrefValue): Promise<Settings> => saveSettings({ [key]: value });

export interface AgentHooks { agentsAllowed: () => boolean; setAgents: (on: boolean) => void | Promise<void> }
let hooks: AgentHooks | null = null;

export function setAgentHooks(h: AgentHooks | null): void { hooks = h; }

export async function agentsAllowed(): Promise<boolean> {
  if (hooks) return hooks.agentsAllowed();
  const s = await loadSettings();
  return s.agentsAllowed === true;
}

export async function setAgentsAllowed(on: boolean): Promise<void> {
  if (hooks) { await hooks.setAgents(on); announce(['agentsAllowed']); return; }
  await saveSettings({ agentsAllowed: on });
}

export const sealBroken = (): boolean => cache.sealBroken === true;

export interface ClaudeStatus { installed: boolean; path: string | null; version: string | null; folder?: string; binNote?: string }

export function claudeStatus(): Promise<ClaudeStatus | null> {
  return api.get<ClaudeStatus>('/api/agent/claude/status').catch(() => null);
}

export async function resetAll(): Promise<void> {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('formchem.') || k.startsWith('formchem_')) localStorage.removeItem(k);
  } catch { void 0; }
  await saveSettings({ ...ENGINE_DEFAULTS }).catch(() => undefined);
}
