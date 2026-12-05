import type { Query, StructureInput } from '../../engine/database-api';
import { t } from '../../i18n';

export type TermKind = 'exact' | 'substructure' | 'similarity' | 'formula' | 'mass' | 'text' | 'number' | 'date' | 'choice' | 'empty' | 'hitlist';
export type GroupOp = 'and' | 'or' | 'not';
export type StructSource = 'drawing' | 'smiles' | 'smarts';

export interface TermValues {
  src: StructSource;
  text: string;
  molfile: string | null;
  drawnLabel: string;
  stereo: 'match' | 'ignore';
  salts: 'strip' | 'keep';
  charges: 'match' | 'ignore';
  tautomers: 'match' | 'ignore';
  chirality: boolean;
  threshold: number;
  formula: string;
  formulaMode: 'contains' | 'exact';
  field: string;
  min: string;
  max: string;
  match: 'contains' | 'starts' | 'word' | 'equals' | 'regex';
  value: string;
  value2: string;
  caseSensitive: boolean;
  cmp: '<' | '<=' | '=' | '>=' | '>' | 'between';
  from: string;
  to: string;
  any: string[];
  empty: boolean;
  hitlist: string;
}

export interface TermNode { id: number; type: 'term'; kind: TermKind; v: TermValues }
export interface GroupNode { id: number; type: 'group'; op: GroupOp; children: QNode[] }
export type QNode = TermNode | GroupNode;

export const TERM_KINDS: TermKind[] = ['substructure', 'exact', 'similarity', 'formula', 'mass', 'text', 'number', 'date', 'choice', 'empty', 'hitlist'];

export const kindLabel = (k: TermKind): string => ({
  exact: t('Exact structure'), substructure: t('Substructure'), similarity: t('Similarity'), formula: t('Formula'), mass: t('Mass range'),
  text: t('Text'), number: t('Number'), date: t('Date'), choice: t('Choice'), empty: t('Empty or filled'), hitlist: t('Hit list'),
})[k];

export class BuildError extends Error {
  constructor(message: string, readonly node: number) { super(message); }
}

let nextId = 1;

export const blankValues = (): TermValues => ({
  src: 'drawing', text: '', molfile: null, drawnLabel: '', stereo: 'match', salts: 'strip', charges: 'match', tautomers: 'ignore', chirality: false,
  threshold: 0.7, formula: '', formulaMode: 'contains', field: '', min: '', max: '', match: 'contains', value: '', value2: '', caseSensitive: false,
  cmp: '>=', from: '', to: '', any: [], empty: true, hitlist: '',
});

export const newTerm = (kind: TermKind = 'substructure'): TermNode => ({ id: nextId++, type: 'term', kind, v: blankValues() });
export const newGroup = (op: GroupOp = 'and', children: QNode[] = []): GroupNode => ({ id: nextId++, type: 'group', op, children });

const num = (s: string): number | null => {
  const v = s.trim() === '' ? NaN : Number(s);
  return Number.isFinite(v) ? v : null;
};

const day = (s: string, end: boolean): number | null => {
  if (!s) return null;
  const d = new Date(`${s}T${end ? '23:59:59' : '00:00:00'}`);
  return Number.isNaN(d.getTime()) ? null : d.getTime() / 1000;
};

const dayText = (sec: number | null | undefined): string => {
  if (!sec) return '';
  const d = new Date(sec * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function structureOf(n: TermNode): StructureInput {
  const v = n.v;
  if (v.src === 'drawing') {
    if (!v.molfile) throw new BuildError(t('Take a structure from the drawing, or type a SMILES.'), n.id);
    return { molfile: v.molfile };
  }
  const text = v.text.trim();
  if (!text) throw new BuildError(v.src === 'smarts' ? t('Type a SMARTS pattern.') : t('Type a SMILES.'), n.id);
  if (v.src === 'smarts') {
    if (n.kind !== 'substructure') throw new BuildError(t('SMARTS works only for a substructure term.'), n.id);
    return { smarts: text };
  }
  return { smiles: text };
}

function termQuery(n: TermNode): Query {
  const v = n.v;
  const need = (field: string): string => {
    if (!field) throw new BuildError(t('Pick a field.'), n.id);
    return field;
  };
  switch (n.kind) {
    case 'exact': return { kind: 'exact', structure: structureOf(n), stereo: v.stereo, salts: v.salts, charges: v.charges, tautomers: v.tautomers };
    case 'substructure': return { kind: 'substructure', structure: structureOf(n), chirality: v.chirality };
    case 'similarity': return { kind: 'similarity', structure: structureOf(n), threshold: Math.min(1, Math.max(0, v.threshold)) };
    case 'formula': {
      const f = v.formula.replace(/\s+/g, '');
      if (!/^([A-Z][a-z]?(\d+(-\d*)?|\*)?)+$/.test(f)) throw new BuildError(t('Write the formula as element symbols with counts or ranges, for example C6-8H*N1O0-2.'), n.id);
      return { kind: 'formula', formula: f, mode: v.formulaMode };
    }
    case 'mass': {
      const min = num(v.min), max = num(v.max);
      if (min === null && max === null) throw new BuildError(t('Give a lowest or a highest mass.'), n.id);
      if (min !== null && max !== null && min > max) throw new BuildError(t('The lowest mass is above the highest.'), n.id);
      return { kind: 'mass', field: v.field === 'exact_mass' ? 'exact_mass' : 'mw', min, max };
    }
    case 'text': {
      if (!v.value) throw new BuildError(t('Type the text to look for.'), n.id);
      if (v.match === 'regex') {
        try { new RegExp(v.value); } catch { throw new BuildError(t('The regular expression is not valid.'), n.id); }
      }
      return { kind: 'text', field: need(v.field), match: v.match, value: v.value, case: v.caseSensitive };
    }
    case 'number': {
      const a = num(v.value), b = num(v.value2);
      if (a === null) throw new BuildError(t('Give a number.'), n.id);
      if (v.cmp === 'between' && b === null) throw new BuildError(t('Give the second number of the range.'), n.id);
      return { kind: 'number', field: need(v.field), cmp: v.cmp, value: a, value2: v.cmp === 'between' ? b : null };
    }
    case 'date': {
      const from = day(v.from, false), to = day(v.to, true);
      if (from === null && to === null) throw new BuildError(t('Give a first or a last date.'), n.id);
      return { kind: 'date', field: need(v.field), from, to };
    }
    case 'choice':
      if (!v.any.length) throw new BuildError(t('Tick at least one choice.'), n.id);
      return { kind: 'choice', field: need(v.field), any: [...v.any] };
    case 'empty': return { kind: 'empty', field: need(v.field), empty: v.empty };
    case 'hitlist': {
      const id = Number(v.hitlist);
      if (!v.hitlist || !Number.isInteger(id)) throw new BuildError(t('Pick a hit list.'), n.id);
      return { kind: 'hitlist', id };
    }
  }
}

export function toQuery(node: QNode): Query {
  if (node.type === 'term') return termQuery(node);
  if (!node.children.length) throw new BuildError(t('This group is empty: add a term or remove the group.'), node.id);
  const parts = node.children.map(toQuery);
  if (node.op === 'not') return { op: 'not', terms: [parts.length === 1 ? parts[0] : { op: 'and', terms: parts }] };
  if (parts.length === 1) return parts[0];
  return { op: node.op, terms: parts };
}

export function fromQuery(q: Query): GroupNode {
  const walk = (x: Query): QNode => {
    if ('op' in x) return newGroup(x.op, x.terms.map(walk));
    const n = newTerm(x.kind);
    const v = n.v;
    if ('structure' in x) {
      const s = x.structure as { smiles?: string; smarts?: string; molfile?: string };
      if (s.molfile) { v.src = 'drawing'; v.molfile = s.molfile; v.drawnLabel = t('The structure saved with the query'); }
      else if (s.smarts) { v.src = 'smarts'; v.text = s.smarts; }
      else { v.src = 'smiles'; v.text = s.smiles ?? ''; }
    }
    switch (x.kind) {
      case 'exact': Object.assign(v, { stereo: x.stereo ?? 'match', salts: x.salts ?? 'strip', charges: x.charges ?? 'match', tautomers: x.tautomers ?? 'ignore' }); break;
      case 'substructure': v.chirality = !!x.chirality; break;
      case 'similarity': v.threshold = x.threshold ?? 0.7; break;
      case 'formula': Object.assign(v, { formula: x.formula, formulaMode: x.mode ?? 'contains' }); break;
      case 'mass': Object.assign(v, { field: x.field, min: x.min ?? '', max: x.max ?? '' }); v.min = String(v.min); v.max = String(v.max); break;
      case 'text': Object.assign(v, { field: x.field, match: x.match, value: x.value, caseSensitive: !!x.case }); break;
      case 'number': Object.assign(v, { field: x.field, cmp: x.cmp, value: String(x.value), value2: x.value2 === null || x.value2 === undefined ? '' : String(x.value2) }); break;
      case 'date': Object.assign(v, { field: x.field, from: dayText(x.from), to: dayText(x.to) }); break;
      case 'choice': Object.assign(v, { field: x.field, any: [...x.any] }); break;
      case 'empty': Object.assign(v, { field: x.field, empty: x.empty }); break;
      case 'hitlist': v.hitlist = String(x.id); break;
    }
    return n;
  };
  const top = walk(q);
  return top.type === 'group' ? top : newGroup('and', [top]);
}

export function findNode(root: GroupNode, id: number): { node: QNode; parent: GroupNode | null } | null {
  if (root.id === id) return { node: root, parent: null };
  for (const c of root.children) {
    if (c.id === id) return { node: c, parent: root };
    if (c.type === 'group') {
      const got = findNode(c, id);
      if (got) return got;
    }
  }
  return null;
}
