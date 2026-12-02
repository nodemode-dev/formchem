import { ELEMENTS } from '../engine/model';

export type Block = 's' | 'p' | 'd' | 'f';

export interface ElementInfo {
  symbol: string;
  z: number;
  period: number;
  group: number | null;
  block: Block;
  metal: boolean;
}

const PERIOD_STARTS = [1, 3, 11, 19, 37, 55, 87, 119];

function periodOf(z: number): number {
  for (let p = 1; p < PERIOD_STARTS.length; p++) if (z < PERIOD_STARTS[p]) return p;
  return 7;
}

function groupOf(z: number, period: number): number | null {
  if (z === 1) return 1;
  if (z === 2) return 18;
  const off = z - PERIOD_STARTS[period - 1];
  if (period <= 3) return off < 2 ? off + 1 : off + 11;
  if (period <= 5) return off + 1;
  if (off < 2) return off + 1;
  if (off <= 16) return null;
  return off - 13;
}

function blockOf(group: number | null, z: number): Block {
  if (group === null) return 'f';
  if (z === 2 || group <= 2) return 's';
  if (group >= 13) return 'p';
  return 'd';
}

const NONMETALS = new Set(['H', 'He', 'B', 'C', 'N', 'O', 'F', 'Ne', 'Si', 'P', 'S', 'Cl', 'Ar', 'Ge', 'As', 'Se', 'Br', 'Kr', 'Sb', 'Te', 'I', 'Xe', 'At', 'Rn', 'Ts', 'Og']);

const INFO = new Map<string, ElementInfo>();
ELEMENTS.forEach((symbol, i) => {
  const z = i + 1;
  const period = periodOf(z);
  const group = groupOf(z, period);
  INFO.set(symbol, { symbol, z, period, group, block: blockOf(group, z), metal: !NONMETALS.has(symbol) });
});

export const elementInfo = (symbol: string): ElementInfo | undefined => INFO.get(symbol);
export const isElement = (symbol: string): boolean => INFO.has(symbol);
export const isMetal = (symbol: string): boolean => INFO.get(symbol)?.metal ?? false;
export const isHalogen = (symbol: string): boolean => INFO.get(symbol)?.group === 17;

export const DEFAULT_VALENCES: Readonly<Record<string, readonly number[]>> = Object.freeze({
  H: [1], He: [0], Li: [1], Be: [2], B: [3], C: [4], N: [3], O: [2], F: [1], Ne: [0],
  Na: [1], Mg: [2], Al: [3], Si: [4], P: [3, 5], S: [2, 4, 6], Cl: [1], Ar: [0],
  K: [1], Ca: [2], Ga: [3], Ge: [4], As: [3, 5], Se: [2, 4, 6], Br: [1], Kr: [0, 2],
  Rb: [1], Sr: [2], In: [3], Sn: [2, 4], Sb: [3, 5], Te: [2, 4, 6], I: [1, 3, 5, 7], Xe: [0, 2, 4, 6, 8],
  Cs: [1], Ba: [2], Tl: [1, 3], Pb: [2, 4], Bi: [3, 5], Po: [2, 4, 6], At: [1, 3, 5, 7], Rn: [0],
  Fr: [1], Ra: [2],
});

export const HYPERVALENT: Readonly<Record<string, readonly number[]>> = Object.freeze({
  N: [5],
  Cl: [3, 5, 7],
  Br: [3, 5],
});

const PERIOD_ROWS: readonly (readonly string[])[] = [
  [],
  ['H', 'He'],
  ['Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne'],
  ['Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar'],
  ['K', 'Ca', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr'],
  ['Rb', 'Sr', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe'],
  ['Cs', 'Ba', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn'],
  ['Fr', 'Ra', 'Nh', 'Fl', 'Mc', 'Lv', 'Ts', 'Og'],
];

const GENERIC_BY_GROUP: Readonly<Record<number, readonly number[]>> = { 13: [3], 14: [4], 15: [3, 5], 16: [2, 4, 6], 17: [1, 3, 5, 7], 18: [0] };

function mainGroupAt(period: number, group: number): readonly number[] {
  const row = PERIOD_ROWS[period];
  const symbol = row ? row[group - 11] : undefined;
  return (symbol && DEFAULT_VALENCES[symbol]) || GENERIC_BY_GROUP[group] || [0];
}

export interface ValenceRule {
  allowed: readonly number[] | null;
  hypervalent: readonly number[];
}

export function valenceRule(symbol: string, charge = 0): ValenceRule {
  const info = INFO.get(symbol);
  if (!info) return { allowed: [0], hypervalent: [] };
  if (info.block === 'd' || info.block === 'f') return { allowed: null, hypervalent: [] };
  if (charge === 0) return { allowed: DEFAULT_VALENCES[symbol] ?? mainGroupAt(info.period, info.group ?? 18), hypervalent: HYPERVALENT[symbol] ?? [] };
  const group = info.group ?? 18;
  if (info.block === 's' && symbol !== 'He') {
    const base = DEFAULT_VALENCES[symbol]?.[0] ?? group;
    return { allowed: [Math.max(0, base - Math.abs(charge))], hypervalent: [] };
  }
  const shifted = group - charge;
  if (shifted > 18) return { allowed: [0], hypervalent: [] };
  if (shifted >= 13) return { allowed: mainGroupAt(info.period, shifted), hypervalent: [] };
  return { allowed: [Math.max(0, shifted - 10)], hypervalent: [] };
}
