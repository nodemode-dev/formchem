import { isElement } from '../chem/elements';
import { fragmentCounts } from '../chem/formula';
import { edgesOf, graphOf } from '../chem/graph';
import { reverseLabel } from '../chem/label-text';
import { atomLabel } from '../chem/valence';
import { resolveStyle, type Derived, type FormChemDocument, type Fragment, type Id, type Run, type TableObject } from '../engine/model';
import { objectPath, type Op, type Path } from '../engine/ops';
import type { Box } from './hit';
import { fragmentSelection, makeSelection, pageObjects } from './selection';
import { selectionKey, type Selection } from './types';

export type FindKind = 'text' | 'caption' | 'cell' | 'label' | 'element' | 'formula' | 'smiles';

export interface FindHit {
  key: string;
  target: string;
  kind: FindKind;
  object: Id;
  atoms?: Id[];
  cell?: { row: Id; index: number; col: number };
  at?: number;
  length?: number;
  box: Box | null;
}

export interface FindGeometry {
  objectBox(id: Id): Box | null;
  atomBox(frag: Id, atom: Id): Box | null;
}

export interface FindOptions {
  matchCase?: boolean;
  smiles?: readonly string[];
}

interface TextEntry { kind: 'text' | 'caption' | 'cell'; object: Id; cell?: { row: Id; index: number; col: number }; text: string }
interface AtomEntry { frag: Id; atom: Id; element: string; texts: string[] }
interface FragEntry { frag: Fragment; counts: Record<string, number>; components: Id[][]; smiles: string[] }

export interface FindIndex { doc: FormChemDocument; texts: TextEntry[]; atoms: AtomEntry[]; frags: FragEntry[] }

const plain = (runs: readonly Run[] | undefined): string => (runs ?? []).map((r) => r.t).join('');

function components(frag: Fragment): Id[][] {
  const g = graphOf(frag);
  const seen = new Set<Id>();
  const out: Id[][] = [];
  for (const start of g.atoms) {
    if (seen.has(start)) continue;
    const comp: Id[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const id = stack.pop()!;
      comp.push(id);
      for (const e of edgesOf(g, id)) if (!seen.has(e.other)) { seen.add(e.other); stack.push(e.other); }
    }
    out.push(comp.sort());
  }
  return out;
}

export function parseFormula(text: string): Record<string, number> | null {
  const s = text.replace(/\s+/g, '').replace(/(\d*[+-]+\d*)$/, '');
  if (!s || !/^([A-Z][a-z]?\d*)+$/.test(s)) return null;
  const counts: Record<string, number> = {};
  for (const m of s.matchAll(/([A-Z][a-z]?)(\d*)/g)) {
    if (!isElement(m[1])) return null;
    const n = m[2] ? Number.parseInt(m[2], 10) : 1;
    if (!n) return null;
    counts[m[1]] = (counts[m[1]] ?? 0) + n;
  }
  return counts;
}

const sameCounts = (a: Record<string, number>, b: Record<string, number>): boolean => {
  const ka = Object.keys(a).filter((k) => a[k] > 0), kb = Object.keys(b).filter((k) => b[k] > 0);
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
};

export function formulaQuery(text: string): Record<string, number> | null {
  const counts = parseFormula(text);
  if (!counts) return null;
  const els = Object.keys(counts);
  return els.length > 1 || /\d/.test(text) ? counts : null;
}

export function smilesCandidate(text: string): boolean {
  const s = text.trim();
  return s.length >= 2 && s.length <= 400 && /^[A-Za-z0-9@+\-[\]()=#$\\/%.:*]+$/.test(s) && /[BCNOPSFIcnops]/.test(s);
}

function subFragment(frag: Fragment, atoms: readonly Id[]): Fragment {
  const keep = new Set(atoms);
  const sub: Fragment = { id: frag.id, kind: 'fragment', atoms: {}, bonds: {} };
  for (const id of atoms) sub.atoms[id] = frag.atoms[id];
  for (const b of Object.values(frag.bonds)) if (keep.has(b.a) && keep.has(b.b)) sub.bonds[b.id] = b;
  return sub;
}

export function findIndex(doc: FormChemDocument, pageId: Id | null, derived: Derived | null): FindIndex {
  const index: FindIndex = { doc, texts: [], atoms: [], frags: [] };
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0];
  if (!page) return index;
  for (const id of pageObjects(doc, page)) {
    const o = doc.objects[id];
    if (!o || o.hidden) continue;
    if (o.kind === 'text' || o.kind === 'caption') index.texts.push({ kind: o.kind, object: id, text: plain(o.runs) });
    else if (o.kind === 'table') {
      o.rows.forEach((row, ri) => row.cells.forEach((cell, col) => {
        const text = plain(cell.runs);
        if (text) index.texts.push({ kind: 'cell', object: id, cell: { row: row.id, index: ri, col }, text });
      }));
    } else if (o.kind === 'fragment') {
      const style = resolveStyle(doc, o);
      const d = derived?.fragments[id] ?? null;
      for (const a of Object.values(o.atoms)) {
        const texts: string[] = [];
        const lab = atomLabel(o, a.id, { showHeteroH: style.show_hetero_h, terminalCarbon: style.terminal_carbon, bondLength: style.bond_length, derived: d });
        if (lab.show && lab.text) texts.push(lab.text, reverseLabel(lab.text));
        if (a.label) texts.push(a.label);
        const exp = a.expansion ? doc.expansions?.[a.expansion]?.label : undefined;
        if (exp) texts.push(exp);
        if (a.generic) texts.push(a.generic);
        index.atoms.push({ frag: id, atom: a.id, element: a.element, texts: [...new Set(texts)] });
      }
      const fromEngine = d?.formula ? parseFormula(d.formula) : null;
      const counts = fromEngine ?? fragmentCounts(o, { expansions: doc.expansions, derived }).counts;
      const smiles = d?.smiles ? [d.smiles, ...d.smiles.split('.')] : [];
      if (Object.keys(o.atoms).length) index.frags.push({ frag: o, counts, components: components(o), smiles });
    }
  }
  return index;
}

function occurrences(hay: string, needle: string, matchCase: boolean): number[] {
  const out: number[] = [];
  if (!needle) return out;
  let h = hay, n = needle;
  if (!matchCase) {
    const lh = hay.toLowerCase(), ln = needle.toLowerCase();
    if (lh.length === hay.length && ln.length === needle.length) { h = lh; n = ln; }
  }
  for (let i = h.indexOf(n); i >= 0; i = h.indexOf(n, i + n.length)) out.push(i);
  return out;
}

const contains = (hay: string, needle: string, matchCase: boolean): boolean =>
  matchCase ? hay.includes(needle) : hay.toLowerCase().includes(needle.toLowerCase());

function elementQuery(text: string): string | null {
  const s = text.trim();
  if (!s || s.length > 3) return null;
  const sym = s[0].toUpperCase() + s.slice(1).toLowerCase();
  return isElement(sym) ? sym : null;
}

function cellBox(t: TableObject, ri: number, col: number): Box | null {
  const row = t.rows[ri];
  if (!row || col >= t.cols.length) return null;
  let x = t.x, y = t.y;
  for (let i = 0; i < col; i++) x += t.cols[i];
  for (let i = 0; i < ri; i++) y += t.rows[i].h;
  return { x, y, w: t.cols[col], h: row.h };
}

function atomsBox(doc: FormChemDocument, frag: Id, atoms: readonly Id[], geo: FindGeometry): Box | null {
  const f = doc.objects[frag];
  if (f?.kind !== 'fragment') return null;
  const r = 0.3 * resolveStyle(doc, f).bond_length;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of atoms) {
    const a = f.atoms[id];
    if (!a) continue;
    const b = geo.atomBox(frag, id) ?? { x: a.x - r, y: a.y - r, w: 2 * r, h: 2 * r };
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const ROW_PT = 8;

export function search(index: FindIndex, query: string, opts: FindOptions, geo: FindGeometry): FindHit[] {
  const q = query.trim();
  if (!q) return [];
  const doc = index.doc;
  const matchCase = !!opts.matchCase;
  const hits: FindHit[] = [];
  const seen = new Set<string>();
  const push = (h: FindHit): void => {
    if (seen.has(h.key)) return;
    seen.add(h.key);
    hits.push(h);
  };

  for (const e of index.texts) {
    const target = e.cell ? `c:${e.object}:${e.cell.row}:${e.cell.col}` : `o:${e.object}`;
    const o = doc.objects[e.object];
    const box = e.cell && o?.kind === 'table' ? cellBox(o, e.cell.index, e.cell.col) : geo.objectBox(e.object);
    for (const at of occurrences(e.text, q, matchCase)) {
      push({ key: `${target}@${at}`, target, kind: e.kind, object: e.object, ...(e.cell ? { cell: e.cell } : {}), at, length: q.length, box });
    }
  }

  const symbol = elementQuery(q);
  for (const a of index.atoms) {
    const label = a.texts.some((s) => contains(s, q, matchCase));
    const element = !label && symbol !== null && a.element === symbol && (matchCase ? q.trim() === symbol : true);
    if (!label && !element) continue;
    const target = `a:${a.frag}/${a.atom}`;
    push({ key: target, target, kind: label ? 'label' : 'element', object: a.frag, atoms: [a.atom], box: atomsBox(doc, a.frag, [a.atom], geo) });
  }

  const formula = formulaQuery(q);
  const smiles = new Set(opts.smiles ?? []);
  for (const f of index.frags) {
    const whole = `f:${f.frag.id}`;
    const wholeBox = (): Box | null => geo.objectBox(f.frag.id) ?? atomsBox(doc, f.frag.id, Object.keys(f.frag.atoms), geo);
    if (formula && sameCounts(f.counts, formula)) {
      push({ key: whole, target: whole, kind: 'formula', object: f.frag.id, box: wholeBox() });
    } else if (formula && f.components.length > 1) {
      for (const comp of f.components) {
        if (!sameCounts(fragmentCounts(subFragment(f.frag, comp), { expansions: doc.expansions }).counts, formula)) continue;
        const key = `f:${f.frag.id}:${comp[0]}`;
        push({ key, target: key, kind: 'formula', object: f.frag.id, atoms: comp, box: atomsBox(doc, f.frag.id, comp, geo) });
      }
    }
    if (smiles.size && f.smiles.some((s) => smiles.has(s))) push({ key: whole, target: whole, kind: 'smiles', object: f.frag.id, box: wholeBox() });
  }

  const order = hits.map((h, i) => ({ h, i, y: h.box ? Math.round(h.box.y / ROW_PT) : Infinity, x: h.box?.x ?? Infinity }));
  order.sort((a, b) => a.y - b.y || a.x - b.x || a.i - b.i);
  return order.map((o) => o.h);
}

export function hitSelection(doc: FormChemDocument, hit: FindHit): Selection {
  const o = doc.objects[hit.object];
  if (!o) return makeSelection();
  if (o.kind !== 'fragment') return makeSelection([], [], [hit.object]);
  if (!hit.atoms) return fragmentSelection(o);
  const keep = new Set(hit.atoms);
  const bonds = Object.values(o.bonds).filter((b) => keep.has(b.a) && keep.has(b.b)).map((b) => selectionKey(o.id, b.id));
  return makeSelection(hit.atoms.map((a) => selectionKey(o.id, a)), bonds);
}

export const replaceable = (hit: FindHit): boolean => (hit.kind === 'text' || hit.kind === 'caption' || hit.kind === 'cell') && hit.at !== undefined;

export function spliceRuns(runs: readonly Run[], at: number, length: number, text: string): Run[] {
  const out: Run[] = [];
  let pos = 0, placed = false;
  for (const r of runs) {
    const start = pos, end = pos + r.t.length;
    pos = end;
    if (end <= at || start >= at + length) { out.push(r); continue; }
    const head = r.t.slice(0, Math.max(0, at - start));
    const tail = r.t.slice(Math.min(r.t.length, at + length - start));
    const t = head + (placed ? '' : text) + tail;
    placed = true;
    if (t) out.push({ ...r, t });
  }
  return out.length ? out : [{ ...(runs[0] ?? {}), t: '' }];
}

export function replaceOps(doc: FormChemDocument, hits: readonly FindHit[], text: string): Op[] {
  const groups = new Map<string, FindHit[]>();
  for (const h of hits) {
    if (!replaceable(h)) continue;
    const list = groups.get(h.target);
    if (list) list.push(h);
    else groups.set(h.target, [h]);
  }
  const ops: Op[] = [];
  for (const list of groups.values()) {
    const first = list[0];
    const o = doc.objects[first.object];
    let runs: Run[] | undefined;
    let path: Path;
    if (first.cell && o?.kind === 'table') {
      const ri = o.rows.findIndex((r) => r.id === first.cell!.row);
      runs = o.rows[ri]?.cells[first.cell.col]?.runs;
      path = objectPath(o.id, 'rows', { id: first.cell.row }, 'cells', first.cell.col, 'runs');
    } else if (o?.kind === 'text' || o?.kind === 'caption') {
      runs = o.runs;
      path = objectPath(o.id, 'runs');
    } else continue;
    if (!runs) continue;
    let next: Run[] = runs;
    for (const h of [...list].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))) next = spliceRuns(next, h.at!, h.length ?? 0, text);
    if (plain(next) !== plain(runs)) ops.push({ op: 'set', path, value: next });
  }
  return ops;
}
