import { ELEMENTS, isFragment, type Atom, type Id } from '../../engine/model';
import { GROUP_SYMBOLS } from '../../chem/label-text';
import type { Hit, Selection } from '../types';
import { elementPatch } from './build';
import { splitKey } from './common';
import type { AtomRef, Draft } from './draft';

export function deleteHit(d: Draft, h: Hit): boolean {
  if (h.kind === 'atom') {
    if (!d.doc.objects[h.frag]) return false;
    d.deleteAtoms(h.frag, [h.atom]);
    return true;
  }
  if (h.kind === 'bond') {
    const f = d.doc.objects[h.frag];
    if (!isFragment(f) || !f.bonds[h.bond]) return false;
    d.deleteBonds(h.frag, [h.bond]);
    return true;
  }
  if (h.kind === 'object') {
    if (!d.doc.objects[h.object]) return false;
    d.removeObject(h.object);
    return true;
  }
  return false;
}

export function deleteSelection(d: Draft, sel: Selection): void {
  const atoms = new Map<Id, Id[]>();
  const bonds = new Map<Id, Id[]>();
  const add = (m: Map<Id, Id[]>, k: string): void => {
    const { frag, id } = splitKey(k);
    const list = m.get(frag) ?? [];
    list.push(id);
    m.set(frag, list);
  };
  for (const k of sel.atoms) add(atoms, k);
  for (const k of sel.bonds) add(bonds, k);
  for (const oid of sel.objects) if (d.doc.objects[oid]) d.removeObject(oid);
  for (const [fid, list] of bonds) {
    const f = d.doc.objects[fid];
    if (!isFragment(f)) continue;
    const gone = new Set(atoms.get(fid) ?? []);
    const keep = list.filter((b) => f.bonds[b] && !gone.has(f.bonds[b].a) && !gone.has(f.bonds[b].b));
    if (keep.length) d.deleteBonds(fid, keep, true);
  }
  for (const [fid, list] of atoms) if (isFragment(d.doc.objects[fid])) d.deleteAtoms(fid, list);
}

const SYMBOLS = new Set(ELEMENTS);

export function normaliseSymbol(s: string): string | null {
  if (!s) return null;
  const sym = s[0].toUpperCase() + s.slice(1).toLowerCase();
  return SYMBOLS.has(sym) ? sym : null;
}

export function parseCharge(s: string): number | null {
  const m = /^(\d*)([+-])$/.exec(s);
  if (!m) return null;
  const n = m[1] ? parseInt(m[1], 10) : 1;
  if (n > 15) return null;
  return m[2] === '+' ? n : -n;
}

export interface LabelResult { patch: Record<string, unknown>; kind: 'charge' | 'element' | 'label' | 'clear' }

export function interpretLabel(text: string, atom: Atom): LabelResult {
  const t = text.trim();
  if (!t) return { kind: 'clear', patch: { label: undefined, hydrogens: undefined } };
  if (atom.element === '*' && atom.label === t) return { kind: 'label', patch: {} };
  const charge = parseCharge(t);
  if (charge !== null) return { kind: 'charge', patch: { charge: charge || undefined } };
  if (t === 'D' || t === 'T') return { kind: 'element', patch: elementPatch('H', { isotope: t === 'D' ? 2 : 3, label: t }) };
  const plain = /^(\d+)?([A-Za-z][a-z]?)(\d*[+-])?$/.exec(t);
  if (plain) {
    const sym = normaliseSymbol(plain[2]);
    if (sym) {
      const extra: Partial<Atom> = {};
      if (plain[1]) extra.isotope = Math.min(300, Math.max(1, parseInt(plain[1], 10)));
      const c = plain[3] ? parseCharge(plain[3]) : null;
      if (GROUP_SYMBOLS.has(sym) && !plain[1] && c === null) extra.label = sym;
      const patch = elementPatch(sym, extra);
      patch.charge = c !== null ? c || undefined : atom.charge;
      return { kind: 'element', patch };
    }
  }
  const named = (s: string): boolean => SYMBOLS.has(s) && !GROUP_SYMBOLS.has(s);
  const after = /^([A-Z][a-z]?)H(\d*)(\d*[+-])?$/.exec(t);
  const before = /^H(\d*)([A-Z][a-z]?)(\d*[+-])?$/.exec(t);
  const [sym, n, tail] = after ? [after[1], after[2], after[3]] : before ? [before[2], before[1], before[3]] : ['H', '', undefined];
  if (named(sym) && sym !== 'H') {
    const count = n ? Math.min(12, parseInt(n, 10)) : 1;
    const patch = elementPatch(sym, { hydrogens: count, label: t });
    const c = tail ? parseCharge(tail) : null;
    if (c !== null) patch.charge = c || undefined;
    return { kind: 'element', patch };
  }
  const lead = /^([A-Z][a-z]?)/.exec(t);
  let element = '*';
  if (lead) element = named(lead[1]) ? lead[1] : SYMBOLS.has(lead[1][0]) ? lead[1][0] : '*';
  return { kind: 'label', patch: elementPatch(element, { label: t }) };
}

export function applyLabel(d: Draft, at: AtomRef, text: string): void {
  const atom = d.atom(at.frag, at.atom);
  d.setAtom(at.frag, at.atom, interpretLabel(text, atom).patch);
}

export function shiftCharge(d: Draft, at: AtomRef, delta: number): void {
  const a = d.atom(at.frag, at.atom);
  const next = Math.max(-15, Math.min(15, (a.charge ?? 0) + delta));
  d.setAtom(at.frag, at.atom, { charge: next === 0 ? undefined : next });
}

export function labelText(a: Atom): string {
  if (a.label) return a.label;
  if (a.element === 'C' && !a.charge && !a.isotope) return '';
  const c = a.charge ?? 0;
  const charge = c === 0 ? '' : `${Math.abs(c) === 1 ? '' : Math.abs(c)}${c > 0 ? '+' : '-'}`;
  return `${a.isotope ?? ''}${a.element}${charge}`;
}
