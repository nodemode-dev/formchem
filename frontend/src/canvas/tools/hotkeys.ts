import { ELEMENTS, isFragment, type Atom, type GenericClass, type Id, type QueryGeneric } from '../../engine/model';
import type { Hit, ToolContext } from '../types';
import { addChain, bondKindPatch, elementPatch, fuseRing, RING_SPECS, spiroRing, substituentRing, type BondKindId } from './build';
import { commitDraft, draftFor } from './common';
import type { AtomRef, Draft } from './draft';
import { applyLabel, deleteHit, labelText, shiftCharge } from './edit';

export const TWO_LETTER_MS = 600;
export const clock = { now: (): number => Date.now() };

interface Pending { frag: Id; atom: Id; first: string; at: number }
let pending: Pending | null = null;

export const resetHoverKeys = (): void => {
  pending = null;
};

type AtomSpec = { element: string; extra?: Partial<Atom> };

const generic = (g: GenericClass, label: string): AtomSpec => ({ element: '*', extra: { generic: g, label } });
const query = (g: QueryGeneric): AtomSpec => ({ element: '*', extra: { query: { generic: g }, label: g } });

export const ATOM_LETTERS: Readonly<Record<string, AtomSpec>> = {
  c: { element: 'C' },
  n: { element: 'N' },
  o: { element: 'O' },
  s: { element: 'S' },
  p: { element: 'P' },
  f: { element: 'F' },
  i: { element: 'I' },
  h: { element: 'H' },
  b: { element: 'B' },
  k: { element: 'K' },
  l: { element: 'Cl' },
  r: generic('R', 'R'),
  a: query('A'),
  q: query('Q'),
  x: query('X'),
  m: query('M'),
  d: { element: 'H', extra: { isotope: 2, label: 'D' } },
};

export const ATOM_SHIFT_LETTERS: Readonly<Record<string, AtomSpec>> = { b: { element: 'Br' } };

export const BOND_LETTERS: Readonly<Record<string, BondKindId>> = { w: 'wedge', h: 'hash', y: 'wavy' };
export const BOND_DIGITS: Readonly<Record<string, BondKindId>> = { '1': 'single', '2': 'double', '3': 'triple', '4': 'aromatic' };

export interface KeyRow { target: 'atom' | 'bond'; keys: string; action: string }

export const HOVER_KEY_MAP: readonly KeyRow[] = [
  { target: 'atom', keys: 'C N O S P F I H B K', action: 'set that element' },
  { target: 'atom', keys: 'L', action: 'chlorine' },
  { target: 'atom', keys: 'Shift+B', action: 'bromine' },
  { target: 'atom', keys: 'R', action: 'generic R group' },
  { target: 'atom', keys: 'A Q X M', action: 'query any atom, heteroatom, halogen, metal' },
  { target: 'atom', keys: 'D', action: 'deuterium' },
  { target: 'atom', keys: 'letter, letter within 600 ms', action: 'two-letter element (N A = Na, C L = Cl, S I = Si, B R = Br)' },
  { target: 'atom', keys: '1 to 9', action: 'attach a zig-zag carbon chain of that many atoms' },
  { target: 'atom', keys: 'Shift+3 to Shift+8', action: 'attach a saturated ring through a new bond' },
  { target: 'atom', keys: 'Alt+Shift+3 to Alt+Shift+8', action: 'spiro ring at the atom' },
  { target: 'atom', keys: 'Alt+B', action: 'attach phenyl' },
  { target: 'atom', keys: '+ -', action: 'formal charge up or down by 1' },
  { target: 'atom', keys: '.', action: 'toggle a radical dot' },
  { target: 'atom', keys: ':', action: 'add a lone pair (cycles 0 to 4)' },
  { target: 'atom', keys: 'Enter', action: 'type a label' },
  { target: 'atom', keys: 'Space', action: 'revert to implicit carbon' },
  { target: 'atom', keys: 'Delete Backspace', action: 'delete the atom and its bonds' },
  { target: 'bond', keys: '1 2 3', action: 'single, double, triple' },
  { target: 'bond', keys: '4', action: 'aromatic' },
  { target: 'bond', keys: '0', action: 'query any bond' },
  { target: 'bond', keys: 'W', action: 'solid wedge, again reverses' },
  { target: 'bond', keys: 'H', action: 'hashed wedge, again reverses' },
  { target: 'bond', keys: 'Y', action: 'wavy' },
  { target: 'bond', keys: 'B', action: 'toggle bold' },
  { target: 'bond', keys: 'D', action: 'toggle dashed' },
  { target: 'bond', keys: 'C L R', action: 'double bond centred, left, right' },
  { target: 'bond', keys: 'F', action: 'bring to front at crossings' },
  { target: 'bond', keys: 'Shift+3 to Shift+8', action: 'fuse a saturated ring of that size' },
  { target: 'bond', keys: 'Shift+B', action: 'fuse a benzene ring' },
  { target: 'bond', keys: 'Delete Backspace', action: 'delete the bond and any bare carbon left alone' },
];

function digitOf(e: KeyboardEvent): number | null {
  const m = /^Digit(\d)$/.exec(e.code ?? '') ?? /^Numpad(\d)$/.exec(e.code ?? '');
  if (m) return parseInt(m[1], 10);
  return /^\d$/.test(e.key) ? parseInt(e.key, 10) : null;
}

function letterOf(e: KeyboardEvent): string | null {
  const m = /^Key([A-Z])$/.exec(e.code ?? '');
  if (m) return m[1].toLowerCase();
  return /^[a-zA-Z]$/.test(e.key) ? e.key.toLowerCase() : null;
}

function done(ctx: ToolContext, e: KeyboardEvent, label: string, d: Draft, coalesce?: string): boolean {
  e.preventDefault?.();
  commitDraft(ctx, label, d, coalesce ? { coalesce } : undefined);
  return true;
}

function atomKey(ctx: ToolContext, e: KeyboardEvent, at: AtomRef): boolean {
  const d = draftFor(ctx, [at.frag]);
  const f = d.doc.objects[at.frag];
  if (!isFragment(f) || !f.atoms[at.atom]) return false;
  const style = ctx.style();
  const now = clock.now();
  const letter = letterOf(e);
  const digit = digitOf(e);
  const coalesce = `label:${at.atom}`;

  if (letter && !e.shiftKey && !e.altKey && pending && pending.atom === at.atom && now - pending.at <= TWO_LETTER_MS) {
    const pair = pending.first.toUpperCase() + letter;
    pending = null;
    if (ELEMENTS.includes(pair)) {
      d.setAtom(at.frag, at.atom, elementPatch(pair));
      return done(ctx, e, 'Set element', d, coalesce);
    }
  }
  pending = null;

  if (letter === 'b' && e.altKey && !e.shiftKey) {
    substituentRing(d, at, RING_SPECS.benzene, style);
    return done(ctx, e, 'Add phenyl', d);
  }
  if (letter && e.shiftKey && !e.altKey && ATOM_SHIFT_LETTERS[letter]) {
    const s = ATOM_SHIFT_LETTERS[letter];
    d.setAtom(at.frag, at.atom, elementPatch(s.element, s.extra));
    return done(ctx, e, 'Set element', d, coalesce);
  }
  if (letter && !e.shiftKey && !e.altKey && ATOM_LETTERS[letter]) {
    const s = ATOM_LETTERS[letter];
    d.setAtom(at.frag, at.atom, elementPatch(s.element, s.extra));
    pending = { frag: at.frag, atom: at.atom, first: letter, at: now };
    return done(ctx, e, 'Set element', d, coalesce);
  }
  if (digit !== null && e.shiftKey && digit >= 3 && digit <= 8) {
    const spec = RING_SPECS[`ring${digit}`];
    if (e.altKey) spiroRing(d, at, spec, style);
    else substituentRing(d, at, spec, style);
    return done(ctx, e, 'Add ring', d);
  }
  if (digit !== null && !e.shiftKey && !e.altKey && digit >= 1) {
    addChain(d, at, digit, style);
    return done(ctx, e, 'Add chain', d);
  }
  switch (e.key) {
    case '+':
      shiftCharge(d, at, 1);
      return done(ctx, e, 'Set charge', d, coalesce);
    case '-':
      shiftCharge(d, at, -1);
      return done(ctx, e, 'Set charge', d, coalesce);
    case '.': {
      const r = d.atom(at.frag, at.atom).radical;
      d.setAtom(at.frag, at.atom, { radical: r && r !== 'none' ? undefined : 'doublet' });
      return done(ctx, e, 'Set radical', d);
    }
    case ':': {
      const n = d.atom(at.frag, at.atom).lone_pairs ?? 0;
      d.setAtom(at.frag, at.atom, { lone_pairs: n >= 4 ? undefined : n + 1 });
      return done(ctx, e, 'Add lone pair', d);
    }
    case ' ':
      d.setAtom(at.frag, at.atom, elementPatch('C'));
      return done(ctx, e, 'Clear label', d);
    case 'Delete':
    case 'Backspace':
      deleteHit(d, { kind: 'atom', frag: at.frag, atom: at.atom, d: 0 });
      return done(ctx, e, 'Delete atom', d);
    case 'Enter': {
      e.preventDefault?.();
      const atom = d.atom(at.frag, at.atom);
      ctx.editText([atom.x, atom.y], labelText(atom), (text) => {
        if (text === null) return;
        const d2 = draftFor(ctx, [at.frag]);
        if (!isFragment(d2.doc.objects[at.frag]) || !d2.frag(at.frag).atoms[at.atom]) return;
        applyLabel(d2, at, text);
        commitDraft(ctx, 'Set label', d2);
      });
      return true;
    }
    default:
      return false;
  }
}

function bondKey(ctx: ToolContext, e: KeyboardEvent, frag: Id, bid: Id): boolean {
  const d = draftFor(ctx, [frag]);
  const f = d.doc.objects[frag];
  if (!isFragment(f) || !f.bonds[bid]) return false;
  const b = f.bonds[bid];
  const style = ctx.style();
  const letter = letterOf(e);
  const digit = digitOf(e);
  pending = null;

  if (digit !== null && e.shiftKey && digit >= 3 && digit <= 8) {
    fuseRing(d, frag, bid, RING_SPECS[`ring${digit}`], style);
    return done(ctx, e, 'Fuse ring', d);
  }
  if (letter === 'b' && e.shiftKey) {
    fuseRing(d, frag, bid, RING_SPECS.benzene, style);
    return done(ctx, e, 'Fuse ring', d);
  }
  if (digit !== null && !e.shiftKey && !e.altKey) {
    if (BOND_DIGITS[String(digit)]) {
      d.setBond(frag, bid, bondKindPatch(BOND_DIGITS[String(digit)]));
      return done(ctx, e, 'Set bond order', d);
    }
    if (digit === 0) {
      d.setBond(frag, bid, { query: 'any' });
      return done(ctx, e, 'Set bond query', d);
    }
    return false;
  }
  if (!letter || e.altKey) {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      deleteHit(d, { kind: 'bond', frag, bond: bid, d: 0, t: 0.5 });
      return done(ctx, e, 'Delete bond', d);
    }
    return false;
  }
  if (BOND_LETTERS[letter]) {
    const kind = BOND_LETTERS[letter];
    const stereo = kind === 'wedge' ? 'wedge' : kind === 'hash' ? 'hash' : null;
    if (stereo && b.stereo === stereo) d.reverseBond(frag, bid);
    else d.setBond(frag, bid, bondKindPatch(kind));
    return done(ctx, e, 'Set bond type', d);
  }
  switch (letter) {
    case 'b':
      d.setBond(frag, bid, { bold: b.bold ? undefined : true });
      return done(ctx, e, 'Set bond type', d);
    case 'd':
      d.setBond(frag, bid, { dashed: b.dashed ? undefined : true });
      return done(ctx, e, 'Set bond type', d);
    case 'c':
      d.setBond(frag, bid, { double: 'centre' });
      return done(ctx, e, 'Place double bond', d);
    case 'l':
      d.setBond(frag, bid, { double: 'left' });
      return done(ctx, e, 'Place double bond', d);
    case 'r':
      d.setBond(frag, bid, { double: 'right' });
      return done(ctx, e, 'Place double bond', d);
    case 'f': {
      const top = Math.max(0, ...Object.values(f.bonds).map((x) => x.z ?? 0));
      if ((b.z ?? 0) >= top && Object.values(f.bonds).filter((x) => (x.z ?? 0) === top).length === 1) return true;
      d.setBond(frag, bid, { z: top + 1 });
      return done(ctx, e, 'Bring bond to front', d);
    }
    default:
      return false;
  }
}

export function hoverKey(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean {
  if (e.ctrlKey || e.metaKey) return false;
  if (hover.kind === 'atom') return atomKey(ctx, e, { frag: hover.frag, atom: hover.atom });
  if (hover.kind === 'bond') return bondKey(ctx, e, hover.frag, hover.bond);
  pending = null;
  return false;
}
