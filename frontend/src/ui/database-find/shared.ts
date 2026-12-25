import type { DatabaseChange, Field, FieldType, HitList, Info } from '../../engine/database-api';
import { t } from '../../i18n';
import { live } from '../../io/live';

export const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

export const baseName = (path: string): string => path.split(/[\\/]/).pop() || path;

export type ChangeKind = DatabaseChange['change'];

export function onDatabaseChange(db: () => string | null, kinds: ChangeKind[], fn: (m: DatabaseChange) => void): () => void {
  const offChange = live.on('database', (msg) => {
    const m = msg as unknown as DatabaseChange;
    if (!m.db || m.db !== db() || !kinds.includes(m.change)) return;
    fn(m);
  });
  const offReopen = live.onReopen(() => {
    const now = db();
    if (now) fn({ t: 'database', db: now, change: kinds[0] });
  });
  return () => { offChange(); offReopen(); };
}

export interface FieldChoice { name: string; label: string; type: FieldType | 'builtin-text' | 'builtin-number' | 'builtin-date' }

const TEXT_TYPES: FieldType[] = ['text', 'richtext', 'choice', 'link'];
const NUMBER_TYPES: FieldType[] = ['integer', 'real', 'boolean'];

export const BUILTIN_TEXT = (): FieldChoice[] => [
  { name: 'uid', label: t('Identifier'), type: 'builtin-text' },
  { name: 'formula', label: t('Formula'), type: 'builtin-text' },
  { name: 'smiles', label: t('SMILES'), type: 'builtin-text' },
];

export const BUILTIN_NUMBER = (): FieldChoice[] => [
  { name: 'number', label: t('Number'), type: 'builtin-number' },
  { name: 'batch', label: t('Batch'), type: 'builtin-number' },
  { name: 'mw', label: t('Molecular weight'), type: 'builtin-number' },
  { name: 'exact_mass', label: t('Exact mass'), type: 'builtin-number' },
  { name: 'heavy_atoms', label: t('Heavy atoms'), type: 'builtin-number' },
];

export const BUILTIN_DATE = (): FieldChoice[] => [
  { name: 'created', label: t('Created'), type: 'builtin-date' },
  { name: 'modified', label: t('Modified'), type: 'builtin-date' },
];

const own = (info: Info | null, types: FieldType[]): FieldChoice[] =>
  (info?.fields ?? []).filter((f) => types.includes(f.type) || (f.type === 'computed' && types.includes('real')))
    .sort((a, b) => a.position - b.position)
    .map((f) => ({ name: f.name, label: f.label || f.name, type: f.type }));

export const textFields = (info: Info | null): FieldChoice[] => [...BUILTIN_TEXT(), ...own(info, TEXT_TYPES)];
export const searchTextFields = (info: Info | null): string[] =>
  ['uid', 'formula', 'smiles', ...(info?.fields ?? []).filter((f) => f.type === 'text' || f.type === 'richtext').map((f) => f.name)];
export const numberFields = (info: Info | null): FieldChoice[] => [...BUILTIN_NUMBER(), ...own(info, NUMBER_TYPES)];
export const dateFields = (info: Info | null): FieldChoice[] => [...BUILTIN_DATE(), ...own(info, ['datetime'])];
export const choiceFields = (info: Info | null): FieldChoice[] => own(info, ['choice', 'multichoice']);
export const anyFields = (info: Info | null): FieldChoice[] =>
  (info?.fields ?? []).slice().sort((a, b) => a.position - b.position).map((f) => ({ name: f.name, label: f.label || f.name, type: f.type }));
export const plotFields = (info: Info | null): FieldChoice[] => [
  { name: 'mw', label: t('Molecular weight'), type: 'builtin-number' },
  { name: 'exact_mass', label: t('Exact mass'), type: 'builtin-number' },
  { name: 'heavy_atoms', label: t('Heavy atoms'), type: 'builtin-number' },
  { name: 'number', label: t('Number'), type: 'builtin-number' },
  { name: 'created', label: t('Created'), type: 'builtin-date' },
  ...own(info, ['integer', 'real', 'datetime', 'boolean']),
];

export const fieldOf = (info: Info | null, name: string): Field | undefined => info?.fields.find((f) => f.name === name);

export function fillSelect(sel: HTMLSelectElement, items: Array<{ value: string; label: string }>, keep = true): void {
  const was = sel.value;
  const same = sel.options.length === items.length && items.every((it, i) => sel.options[i].value === it.value && sel.options[i].text === it.label);
  if (!same) {
    sel.replaceChildren(...items.map((it) => {
      const o = document.createElement('option');
      o.value = it.value;
      o.text = it.label;
      return o;
    }));
  }
  if (keep && items.some((it) => it.value === was)) sel.value = was;
}

export const fieldOptions = (fields: FieldChoice[]): Array<{ value: string; label: string }> => fields.map((f) => ({ value: f.name, label: f.label }));

export const hitlistOptions = (lists: HitList[]): Array<{ value: string; label: string }> =>
  lists.map((h) => ({ value: String(h.id), label: t(`${h.name} (${h.count})`) }));

export function when(seconds: number | null | undefined): string {
  if (!seconds) return t('never');
  return new Date(seconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export const count = (n: number): string => n.toLocaleString();
