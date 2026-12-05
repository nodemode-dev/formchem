import type { Info, Query } from '../../engine/database-api';
import { t } from '../../i18n';
import { searchTextFields } from './shared';

const FORMULA = /^([A-Z][a-z]?(\d+(-\d*)?|\*)?)+$/;

export function quickQuery(text: string, info: Info | null): Query {
  const value = text.trim();
  const terms: Query[] = searchTextFields(info).map((field) => ({ kind: 'text', field, match: 'contains', value, case: false }));
  if (/^\d+$/.test(value)) terms.push({ kind: 'number', field: 'number', cmp: '=', value: Number(value) });
  if (looksLikeFormula(value) && /[-*]/.test(value)) terms.push({ kind: 'formula', formula: value, mode: 'contains' });
  return terms.length === 1 ? terms[0] : { op: 'or', terms };
}

export const looksLikeFormula = (text: string): boolean => FORMULA.test(text.trim()) && /\d|\*/.test(text);

const structureText = (s: { smiles?: string; smarts?: string; molfile?: string }): string =>
  s.smiles ?? s.smarts ?? (s.molfile ? t('the drawn structure') : '');

function textTerm(field: string, match: string, value: string): string {
  if (match === 'contains') return t(`${field} contains "${value}"`);
  if (match === 'starts') return t(`${field} starts "${value}"`);
  if (match === 'word') return t(`${field} word "${value}"`);
  if (match === 'equals') return t(`${field} equals "${value}"`);
  if (match === 'regex') return t(`${field} regex "${value}"`);
  return `${field} ${match} "${value}"`;
}

export function describeQuery(q: Query, info: Info | null, depth = 0): string {
  const label = (name: string): string => info?.fields.find((f) => f.name === name)?.label || name;
  if ('op' in q) {
    const parts = q.terms.map((x) => describeQuery(x, info, depth + 1));
    if (q.op === 'not') return t(`not ${parts[0] ?? ''}`);
    const joined = parts.length ? parts.reduce((a, b) => (q.op === 'and' ? t(`${a} and ${b}`) : t(`${a} or ${b}`))) : '';
    return depth ? `(${joined})` : joined;
  }
  switch (q.kind) {
    case 'exact': return t(`the structure is exactly ${structureText(q.structure)}`);
    case 'substructure': return t(`the structure contains ${structureText(q.structure)}`);
    case 'similarity': return t(`the structure is similar to ${structureText(q.structure)} at ${q.threshold ?? 0.7} or more`);
    case 'formula': return q.mode === 'exact' ? t(`formula exactly ${q.formula}`) : t(`formula contains ${q.formula}`);
    case 'mass': return t(`${label(q.field)} from ${q.min ?? '-'} to ${q.max ?? '-'}`);
    case 'text': return textTerm(label(q.field), q.match, q.value);
    case 'number': return q.cmp === 'between' ? t(`${label(q.field)} between ${q.value} and ${q.value2 ?? ''}`) : t(`${label(q.field)} ${q.cmp} ${q.value}`);
    case 'date': return t(`${label(q.field)} from ${q.from ? new Date(q.from * 1000).toLocaleDateString() : '-'} to ${q.to ? new Date(q.to * 1000).toLocaleDateString() : '-'}`);
    case 'choice': return t(`${label(q.field)} is any of ${q.any.join(', ')}`);
    case 'empty': return q.empty ? t(`${label(q.field)} is empty`) : t(`${label(q.field)} has a value`);
    case 'hitlist': return t(`in hit list ${q.id}`);
  }
  return '';
}

export function quickName(text: string): string {
  return t(`Text "${text.trim()}"`);
}

export function structureName(kind: 'exact' | 'substructure' | 'similarity', threshold: number): string {
  if (kind === 'exact') return t('Exact match of the drawing');
  if (kind === 'substructure') return t('Substructure of the drawing');
  return t(`Similar to the drawing at ${threshold.toFixed(2)}`);
}
