import type { FormChemDocument, Fragment, Id } from './model';
import type { Op } from './ops';

const ATOM_FIELDS = ['element', 'charge', 'isotope', 'radical', 'hydrogens', 'label', 'expansion', 'generic', 'rgroup', 'query'] as const;
const BOND_FIELDS = ['order', 'stereo', 'query', 'topology'] as const;
const BOND_PATH_FIELDS: readonly string[] = [...BOND_FIELDS, 'a', 'b'];
const DEFAULTS: Record<string, unknown> = { charge: 0, radical: 'none', order: 1, stereo: 'none' };
const DIRECTED: readonly unknown[] = ['wedge', 'hash', 'hollow'];
const OWN: readonly unknown[] = ['conformers', 'conformer'];

type Rec = Record<string, unknown>;

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Rec)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

const norm = (field: string, value: unknown): string => stable(value === undefined || value === null ? DEFAULTS[field] ?? null : value);

export function graphSignature(frag: Fragment): string {
  const atoms = Object.values(frag.atoms ?? {}).map((a) => `${a.id}|${ATOM_FIELDS.map((f) => norm(f, (a as unknown as Rec)[f])).join('|')}`).sort();
  const bonds = Object.values(frag.bonds ?? {}).map((b) => {
    const r = b as unknown as Rec;
    const ends = [String(b.a), String(b.b)];
    if (!DIRECTED.includes(r.stereo)) ends.sort();
    return `${b.id}|${ends.join('>')}|${BOND_FIELDS.map((f) => norm(f, r[f])).join('|')}`;
  }).sort();
  return `${atoms.join(';')}#${bonds.join(';')}`;
}

function touched(ops: Op[]): { hit: Set<Id> | null; own: Set<Id> } {
  const hit = new Set<Id>(), own = new Set<Id>();
  for (const op of ops) {
    const path = op.path;
    if (!Array.isArray(path) || !path.length) return { hit: null, own };
    if (path[0] !== 'objects') continue;
    const fid = path[1];
    if (typeof fid !== 'string') return { hit: null, own };
    if (path.length === 2) { hit.add(fid); continue; }
    const part = path[2];
    if (OWN.includes(part)) { own.add(fid); continue; }
    if (part !== 'atoms' && part !== 'bonds') continue;
    if (path.length <= 4) { hit.add(fid); continue; }
    const field = path[4];
    if (typeof field === 'string' && (part === 'atoms' ? (ATOM_FIELDS as readonly string[]) : BOND_PATH_FIELDS).includes(field)) hit.add(fid);
  }
  return { hit, own };
}

export function watchConformers(doc: FormChemDocument, ops: Op[]): Map<Id, string> {
  const { hit, own } = touched(ops);
  const out = new Map<Id, string>();
  for (const fid of hit ?? Object.keys(doc.objects)) {
    if (own.has(fid)) continue;
    const o = doc.objects[fid];
    if (o?.kind === 'fragment' && o.conformers?.length) out.set(fid, graphSignature(o));
  }
  return out;
}

export const isConformerDrop = (op: Op): boolean =>
  op.op === 'set' && op.value === undefined && op.path.length === 3 && op.path[0] === 'objects' && typeof op.path[1] === 'string' && OWN.includes(op.path[2]);

export function staleConformerOps(doc: FormChemDocument, watched: Map<Id, string>): Op[] {
  const extra: Op[] = [];
  for (const [fid, before] of watched) {
    const o = doc.objects[fid];
    if (o?.kind !== 'fragment' || !o.conformers?.length || graphSignature(o) === before) continue;
    extra.push({ op: 'set', path: ['objects', fid, 'conformers'] });
    if ('conformer' in o) extra.push({ op: 'set', path: ['objects', fid, 'conformer'] });
  }
  return extra;
}
