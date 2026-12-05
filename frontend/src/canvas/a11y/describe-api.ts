import type { Expansion, Fragment, Id } from '../../engine/model';
import { post } from '../../io/api';

export interface Method { method: string; version: string }

export interface RingSystem {
  rings: number;
  sizes: number[];
  atoms: number;
  aromatic: boolean;
  aromatic_rings: number;
  kind: 'single' | 'fused' | 'spiro' | 'bridged';
  hetero: string[];
  name?: string | null;
}

export interface GroupHit { id: string; name: string; count: number; atoms: number[][] }

export interface StereoCentre { index: number; element: string; label: string | null; specified: boolean; fragment: Id | null; atom: Id | null }

export interface StereoBond { index: number; label: string | null; specified: boolean; atoms: [number, number] }

export interface StructureName { text: string; kind: string; confidence: string; method: string; engine: string; version: string }

export interface Description {
  formula: { text: string } & Method;
  charge: number;
  atoms: number;
  heavy_atoms: number;
  components: number;
  name: StructureName | null;
  rings: { systems: RingSystem[] } & Method;
  groups: { items: GroupHit[] } & Method;
  stereo: { centres: StereoCentre[]; double_bonds: StereoBond[]; note?: string } & Method;
  warnings: Array<{ code?: string; text: string }>;
}

export function describeFragments(fragments: Fragment[], expansions?: Record<Id, Expansion>, signal?: AbortSignal): Promise<Description> {
  return post<Description>('/api/describe', { fragments, ...(expansions ? { expansions } : {}) }, signal);
}
