import type { Field, FieldValue, Info, Row } from '../../engine/database-api';
import { t } from '../../i18n';

export type ColumnKind = 'builtin' | 'field';
export type Align = 'start' | 'end' | 'center';

export interface Column {
  key: string;
  label: string;
  kind: ColumnKind;
  field: Field | null;
  width: number;
  align: Align;
  editable: boolean;
}

export const STRUCTURE_W = 96;
const MIN_W = 48;
const MAX_W = 640;

interface BuiltinDef { key: string; label: () => string; width: number; align: Align; shown: boolean }

const BUILTINS: BuiltinDef[] = [
  { key: 'structure', label: () => t('Structure'), width: STRUCTURE_W, align: 'center', shown: true },
  { key: 'number', label: () => t('Number'), width: 84, align: 'end', shown: true },
  { key: 'score', label: () => t('Score'), width: 72, align: 'end', shown: true },
  { key: 'batch', label: () => t('Batch'), width: 64, align: 'end', shown: false },
  { key: 'formula', label: () => t('Formula'), width: 130, align: 'start', shown: true },
  { key: 'mw', label: () => t('MW'), width: 84, align: 'end', shown: true },
  { key: 'exact_mass', label: () => t('Exact mass'), width: 100, align: 'end', shown: false },
  { key: 'smiles', label: () => t('SMILES'), width: 200, align: 'start', shown: false },
  { key: 'inchikey', label: () => t('InChIKey'), width: 220, align: 'start', shown: false },
  { key: 'uid', label: () => t('ID'), width: 120, align: 'start', shown: false },
  { key: 'created', label: () => t('Created'), width: 150, align: 'start', shown: false },
  { key: 'modified', label: () => t('Modified'), width: 150, align: 'start', shown: false },
];

const NUMERIC = new Set(['integer', 'real', 'datetime']);
const EDITABLE = new Set(['integer', 'real', 'text', 'richtext', 'datetime', 'boolean', 'choice', 'multichoice', 'link']);

const METHODS: Record<string, string> = {
  mw: 'average mass from standard atomic weights',
  exact_mass: 'monoisotopic mass from the most abundant isotopes',
  formula: 'Hill order',
  clogp: 'Crippen.MolLogP, Wildman and Crippen 1999 atom contributions',
  mr: 'Crippen.MolMR, Wildman and Crippen 1999 atom contributions',
  tpsa: 'rdMolDescriptors.CalcTPSA, Ertl 2000 fragment contributions',
  hbd: 'rdMolDescriptors.CalcNumLipinskiHBD (N-H and O-H)',
  hba: 'rdMolDescriptors.CalcNumLipinskiHBA (every N and O)',
  rotatable: 'rdMolDescriptors.CalcNumRotatableBonds',
  rings: 'rdMolDescriptors.CalcNumRings (smallest set of smallest rings)',
  aromatic_rings: 'rdMolDescriptors.CalcNumAromaticRings',
  fsp3: 'rdMolDescriptors.CalcFractionCSP3',
  charge: 'Chem.GetFormalCharge',
  score: 'Tanimoto on Morgan radius 2, 2048 bit fingerprints',
};

let engineName = 'RDKit';
export function setEngineVersion(rdkit: string | null | undefined): void { if (rdkit) engineName = `RDKit ${rdkit}`; }

export function methodOf(col: Column): string | null {
  const key = col.kind === 'field' ? col.field?.computed ?? null : col.key;
  const m = key ? METHODS[key] : undefined;
  return m ? t(`${col.label}: computed by the engine with ${m}, ${engineName}`) : null;
}

export const clampWidth =(w: number): number => Math.round(Math.max(MIN_W, Math.min(MAX_W, w)));

export const builtinKeys = (): string[] => BUILTINS.map((b) => b.key);
export const builtinLabel = (key: string): string => BUILTINS.find((b) => b.key === key)?.label() ?? key;
export const isBuiltin = (key: string): boolean => BUILTINS.some((b) => b.key === key);

export interface ColumnPrefs { shown: Record<string, boolean>; widths: Record<string, number>; frozen: number }

const prefKey = (info: Info): string => `formchem.db.columns:${info.path || info.db}`;

export function readPrefs(info: Info): ColumnPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(prefKey(info)) ?? 'null') as Partial<ColumnPrefs> | null;
    return { shown: raw?.shown ?? {}, widths: raw?.widths ?? {}, frozen: typeof raw?.frozen === 'number' ? raw.frozen : 2 };
  } catch {
    return { shown: {}, widths: {}, frozen: 2 };
  }
}

export function savePrefs(info: Info, prefs: ColumnPrefs): void {
  try { localStorage.setItem(prefKey(info), JSON.stringify(prefs)); } catch { return; }
}

export function fieldLabel(f: Field): string {
  return f.unit ? `${f.label} (${f.unit})` : f.label;
}

export function columnsFor(info: Info, prefs: ColumnPrefs, scored: boolean): Column[] {
  const out: Column[] = [];
  for (const b of BUILTINS) {
    if (b.key === 'score' && !scored) continue;
    if (!(prefs.shown[b.key] ?? b.shown)) continue;
    out.push({ key: b.key, label: b.label(), kind: 'builtin', field: null, width: clampWidth(prefs.widths[b.key] ?? b.width), align: b.align, editable: false });
  }
  const fields = [...info.fields].sort((a, b) => a.position - b.position);
  for (const f of fields) {
    if (f.hidden) continue;
    const type = f.type === 'computed' ? 'real' : f.type;
    out.push({
      key: `f:${f.name}`, label: fieldLabel(f), kind: 'field', field: f,
      width: clampWidth(f.width ?? (type === 'text' || type === 'richtext' ? 180 : type === 'boolean' ? 72 : 110)),
      align: NUMERIC.has(type) ? 'end' : type === 'boolean' ? 'center' : 'start',
      editable: !info.readonly && EDITABLE.has(f.type),
    });
  }
  return out;
}

export function sortKeyOf(col: Column): string {
  return col.kind === 'field' && col.field ? col.field.name : col.key;
}

export function significant(v: number, digits: number | null | undefined): string {
  if (!Number.isFinite(v)) return '';
  if (!digits || digits < 1) return String(Math.round(v * 1e6) / 1e6);
  if (v === 0) return '0';
  const p = Number(v.toPrecision(Math.min(21, digits)));
  return Math.abs(p) >= 1e15 || Math.abs(p) < 1e-6 ? p.toExponential(Math.max(0, digits - 1)) : String(p);
}

const dateText = (s: number): string => {
  const d = new Date(s * 1000);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export function builtinValue(row: Row, key: string): string {
  switch (key) {
    case 'number': return String(row.number);
    case 'batch': return String(row.batch);
    case 'score': return typeof row.score === 'number' ? row.score.toFixed(3) : '';
    case 'formula': return row.formula ?? '';
    case 'mw': return typeof row.mw === 'number' ? row.mw.toFixed(2) : '';
    case 'exact_mass': return typeof row.exact_mass === 'number' ? row.exact_mass.toFixed(4) : '';
    case 'smiles': return row.smiles ?? '';
    case 'inchikey': return row.inchikey ?? '';
    case 'uid': return row.uid;
    case 'created': return dateText(row.created);
    case 'modified': return dateText(row.modified);
    default: return '';
  }
}

export function fieldText(f: Field, v: FieldValue | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  switch (f.type) {
    case 'integer': return typeof v === 'number' ? String(Math.round(v)) : String(v);
    case 'real':
    case 'computed': return typeof v === 'number' ? significant(v, f.digits) : String(v);
    case 'datetime': return typeof v === 'number' ? dateText(v) : String(v);
    case 'boolean': return v === true || v === 1 ? t('Yes') : t('No');
    case 'multichoice': return Array.isArray(v) ? v.join(', ') : String(v);
    case 'structure': return t('Structure');
    case 'reaction': return t('Reaction');
    case 'image':
    case 'file': return typeof v === 'number' ? t(`Attachment ${v}`) : String(v);
    default: return Array.isArray(v) ? v.join(', ') : String(v);
  }
}

export function cellText(row: Row, col: Column): string {
  if (col.kind === 'builtin') return builtinValue(row, col.key);
  return col.field ? fieldText(col.field, row.values?.[col.field.name]) : '';
}

export function editText(f: Field, v: FieldValue | undefined): string {
  if (v === null || v === undefined) return '';
  if (f.type === 'datetime' && typeof v === 'number') {
    const d = new Date(v * 1000);
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  if (f.type === 'multichoice' && Array.isArray(v)) return v.join(', ');
  return String(v);
}

export type Parsed = { ok: true; value: FieldValue } | { ok: false; reason: string };

export function parseValue(f: Field, text: string): Parsed {
  const s = text.trim();
  if (!s) return { ok: true, value: null };
  switch (f.type) {
    case 'integer': {
      const n = Number(s);
      return Number.isInteger(n) ? { ok: true, value: n } : { ok: false, reason: t(`${f.label} takes a whole number`) };
    }
    case 'real': {
      const n = Number(s.replace(',', '.'));
      return Number.isFinite(n) ? { ok: true, value: n } : { ok: false, reason: t(`${f.label} takes a number`) };
    }
    case 'datetime': {
      const ms = new Date(s).getTime();
      return Number.isFinite(ms) ? { ok: true, value: ms / 1000 } : { ok: false, reason: t(`${f.label} takes a date and time`) };
    }
    case 'boolean': return { ok: true, value: /^(1|true|yes|y|on)$/i.test(s) };
    case 'choice': {
      const hit = (f.choices ?? []).find((c) => c.toLowerCase() === s.toLowerCase());
      return hit !== undefined ? { ok: true, value: hit } : { ok: false, reason: t(`${s} is not one of the choices of ${f.label}`) };
    }
    case 'multichoice': {
      const parts = s.split(',').map((p) => p.trim()).filter(Boolean);
      const out: string[] = [];
      for (const p of parts) {
        const hit = (f.choices ?? []).find((c) => c.toLowerCase() === p.toLowerCase());
        if (hit === undefined) return { ok: false, reason: t(`${p} is not one of the choices of ${f.label}`) };
        if (!out.includes(hit)) out.push(hit);
      }
      return { ok: true, value: out };
    }
    default: return { ok: true, value: s };
  }
}
