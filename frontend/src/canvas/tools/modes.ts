const KEYS = {
  fixedLength: 'formchem.tools.fixedLength',
  flipKeepsWedges: 'formchem.tools.flipKeepsWedges',
  smartGuides: 'formchem.tools.smartGuides',
} as const;

export type ModeName = keyof typeof KEYS;

const DEFAULTS: Record<ModeName, boolean> = { fixedLength: true, flipKeepsWedges: false, smartGuides: true };
const cache = new Map<ModeName, boolean>();
const listeners = new Set<() => void>();

function read(name: ModeName): boolean {
  try {
    const v = localStorage.getItem(KEYS[name]);
    return v === null ? DEFAULTS[name] : v === '1';
  } catch {
    return DEFAULTS[name];
  }
}

export function mode(name: ModeName): boolean {
  let v = cache.get(name);
  if (v === undefined) {
    v = read(name);
    cache.set(name, v);
  }
  return v;
}

export function setMode(name: ModeName, on: boolean): boolean {
  cache.set(name, on);
  try {
    localStorage.setItem(KEYS[name], on ? '1' : '0');
  } catch {
    void 0;
  }
  for (const fn of [...listeners]) fn();
  return on;
}

export const toggleMode = (name: ModeName): boolean => setMode(name, !mode(name));

export function onModes(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
