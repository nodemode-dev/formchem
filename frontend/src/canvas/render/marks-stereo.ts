import type { Atom, Bond, Fragment, Id, StereoGroup, Style } from '../../engine/model';
import { dirOf, fmt, type Box, type V } from './geom';
import { freeAngles, type Neighbour } from './label';
import { cssFamily, measure } from './measure';
import type { NodeSpec, SpanSpec } from './svg';

export interface MarkSpec { key: string; specs: NodeSpec[] }

export interface StereoMarkOptions { cip: boolean; enhanced: boolean; groupColours?: boolean }

export const GROUP_COLOURS: Readonly<Record<StereoGroup['kind'], string | null>> = { abs: null, and: '#2b6fd6', or: '#c2521f' };

const CENTRE_CODES = new Set(['R', 'S', 'r', 's']);
const BOND_CODES = new Set(['E', 'Z', 'M', 'P']);
const WEDGES = new Set(['wedge', 'hash', 'hollow', 'wavy']);
const MARK_SCALE = 0.7;
const LINE_GAP = 1.05;

export function stereoGroupLabel(g: StereoGroup): string {
  return g.kind === 'abs' ? 'abs' : `${g.kind}${g.n ?? 1}`;
}

export function stereoCentres(frag: Fragment, cip?: Readonly<Record<Id, string>>): Set<Id> {
  const out = new Set<Id>();
  if (cip) for (const [id, code] of Object.entries(cip)) if (frag.atoms[id] && CENTRE_CODES.has(code)) out.add(id);
  for (const b of Object.values(frag.bonds)) if (b.stereo && WEDGES.has(b.stereo) && frag.atoms[b.a]) out.add(b.a);
  return out;
}

export interface GroupAssignment { byAtom: Map<Id, StereoGroup>; allAbs: boolean }

export function assignGroups(frag: Fragment, centres: ReadonlySet<Id>): GroupAssignment {
  const byAtom = new Map<Id, StereoGroup>();
  const groups = frag.stereo_groups ?? [];
  let absAll: StereoGroup | null = null;
  for (const g of groups) {
    if (g.kind === 'abs' && !g.atoms?.length) absAll = g;
    for (const a of g.atoms ?? []) if (frag.atoms[a]) byAtom.set(a, g);
  }
  if (absAll) for (const a of centres) if (!byAtom.has(a)) byAtom.set(a, absAll);
  let allAbs = groups.length > 0 && centres.size > 0;
  for (const a of centres) if (byAtom.get(a)?.kind !== 'abs') allAbs = false;
  return { byAtom, allAbs };
}

export function adjacency(frag: Fragment): Map<Id, Neighbour[]> {
  const out = new Map<Id, Neighbour[]>();
  const push = (id: Id, n: Neighbour): void => {
    const list = out.get(id);
    if (list) list.push(n);
    else out.set(id, [n]);
  };
  for (const b of Object.values(frag.bonds)) {
    const p = frag.atoms[b.a], q = frag.atoms[b.b];
    if (!p || !q) continue;
    push(b.a, { atom: q, bond: b });
    push(b.b, { atom: p, bond: b });
  }
  return out;
}

export function markAngle(atom: Atom, nbrs: readonly Neighbour[], labelled: boolean): number {
  const taken: number[] = [];
  if (!labelled && atom.charge) taken.push(atom.charge_angle !== undefined ? (atom.charge_angle * Math.PI) / 180 : freeAngles(atom, nbrs)[0]);
  if (!labelled && atom.radical && atom.radical !== 'none') taken.push(freeAngles(atom, nbrs, taken)[0]);
  for (let i = 0; i < Math.min(4, atom.lone_pairs ?? 0); i++) taken.push(freeAngles(atom, nbrs, taken)[0]);
  if (atom.map !== undefined) taken.push(freeAngles(atom, nbrs, taken)[0]);
  return freeAngles(atom, nbrs, taken)[0];
}

export function edgeReach(box: Box | null, centre: V, d: V, fallback: number): number {
  if (!box) return fallback;
  const hx = Math.max(Math.abs(box.x - centre[0]), Math.abs(box.x + box.w - centre[0]));
  const hy = Math.max(Math.abs(box.y - centre[1]), Math.abs(box.y + box.h - centre[1]));
  const tx = Math.abs(d[0]) > 1e-6 ? hx / Math.abs(d[0]) : Infinity;
  const ty = Math.abs(d[1]) > 1e-6 ? hy / Math.abs(d[1]) : Infinity;
  return Math.min(tx, ty);
}

export interface Line { text: string; italic: boolean; fill: string; cls: string }

export function block(at: V, d: V, gap: number, lines: Line[], style: Style): { specs: NodeSpec[]; box: Box } {
  const family = style.label_font.family;
  const size = style.label_font.size * MARK_SCALE;
  const widths = lines.map((l) => measure.width(l.text, size, family, false, l.italic));
  const w = Math.max(...widths);
  const h = size * (1 + LINE_GAP * (lines.length - 1));
  const out = gap + Math.abs(d[0]) * (w / 2) + Math.abs(d[1]) * (h / 2);
  const cx = at[0] + d[0] * out, cy = at[1] + d[1] * out;
  const cap = measure.face(family).cap * size;
  const top = cy - h / 2 + size / 2;
  const specs: NodeSpec[] = lines.map((l, i) => {
    const span: SpanSpec = { a: { x: fmt(cx), y: fmt(top + i * size * LINE_GAP + cap / 2) }, text: l.text };
    const a: Record<string, string> = {
      'font-family': cssFamily(family), 'font-size': fmt(size), 'text-anchor': 'middle', fill: l.fill, class: `fc-mk ${l.cls}`,
    };
    if (l.italic) a['font-style'] = 'italic';
    return { tag: 'text', a, spans: [span] };
  });
  return { specs, box: { x: cx - w / 2, y: cy - h / 2, w, h } };
}

const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function clearOf(at: V, d: V, gap: number, lines: Line[], style: Style, avoid: readonly Box[], L: number): NodeSpec[] {
  const clear = (p: { box: Box }): boolean => !avoid.some((b) => overlaps(p.box, b));
  let placed = block(at, d, gap, lines, style);
  for (let i = 1; i <= 2 && !clear(placed); i++) placed = block(at, d, gap + i * 0.15 * L, lines, style);
  if (clear(placed)) return placed.specs;
  for (const turn of [0.44, -0.44, 0.87, -0.87]) {
    const c = Math.cos(turn), s = Math.sin(turn);
    const dd: V = [d[0] * c - d[1] * s, d[0] * s + d[1] * c];
    for (let i = 0; i <= 3; i++) {
      const p = block(at, dd, gap + i * 0.15 * L, lines, style);
      if (clear(p)) return p.specs;
    }
  }
  for (let i = 3; i <= 6 && !clear(placed); i++) placed = block(at, d, gap + i * 0.15 * L, lines, style);
  return placed.specs;
}

function bondSide(frag: Fragment, bond: Bond, m: V, nrm: V, L: number): V {
  let plus = 0, minus = 0;
  for (const a of Object.values(frag.atoms)) {
    if (a.id === bond.a || a.id === bond.b) continue;
    const dx = a.x - m[0], dy = a.y - m[1];
    if (Math.hypot(dx, dy) > 1.6 * L) continue;
    if (dx * nrm[0] + dy * nrm[1] > 0) plus++;
    else minus++;
  }
  return plus > minus ? [-nrm[0], -nrm[1]] : nrm;
}

export function fragmentBox(frag: Fragment, labelBox: (atom: Id) => Box | null): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of Object.values(frag.atoms)) {
    const b = labelBox(a.id) ?? { x: a.x, y: a.y, w: 0, h: 0 };
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function stereoMarkSpecs(
  fid: Id,
  frag: Fragment,
  cip: Readonly<Record<Id, string>> | undefined,
  style: Style,
  colour: string,
  labelBox: (atom: Id) => Box | null,
  opts: StereoMarkOptions,
): MarkSpec[] {
  if (!opts.cip && !opts.enhanced) return [];
  const L = style.bond_length;
  const out: MarkSpec[] = [];
  const adj = adjacency(frag);
  const centres = stereoCentres(frag, cip);
  const groups = opts.enhanced ? assignGroups(frag, centres) : { byAtom: new Map<Id, StereoGroup>(), allAbs: false };
  const groupFill = (g: StereoGroup): string => (opts.groupColours ? GROUP_COLOURS[g.kind] ?? colour : colour);

  const atomIds = new Set<Id>();
  if (opts.cip && cip) for (const [id, code] of Object.entries(cip)) if (frag.atoms[id] && CENTRE_CODES.has(code)) atomIds.add(id);
  if (opts.enhanced && !groups.allAbs) for (const id of groups.byAtom.keys()) atomIds.add(id);

  for (const id of atomIds) {
    const atom = frag.atoms[id];
    const lines: Line[] = [];
    const code = opts.cip ? cip?.[id] : undefined;
    if (code && CENTRE_CODES.has(code)) lines.push({ text: `(${code})`, italic: true, fill: colour, cls: 'fc-mk-cip' });
    const g = opts.enhanced && !groups.allAbs ? groups.byAtom.get(id) : undefined;
    if (g) lines.push({ text: stereoGroupLabel(g), italic: false, fill: groupFill(g), cls: `fc-mk-group fc-mk-${g.kind}` });
    if (!lines.length) continue;
    const box = labelBox(id);
    const nbrs = adj.get(id) ?? [];
    const d = dirOf(markAngle(atom, nbrs, !!box));
    const at: V = [atom.x, atom.y];
    const gap = box ? edgeReach(box, at, d, 0) + 0.12 * L : 0.3 * L;
    const near = nbrs.map((n) => labelBox(n.atom.id)).filter((b): b is Box => !!b);
    out.push({ key: `${fid}/${id}`, specs: clearOf(at, d, gap, lines, style, near, L) });
  }

  if (opts.cip && cip) {
    for (const [id, code] of Object.entries(cip)) {
      const bond = frag.bonds[id];
      if (!bond || !BOND_CODES.has(code)) continue;
      const p = frag.atoms[bond.a], q = frag.atoms[bond.b];
      if (!p || !q) continue;
      const m: V = [(p.x + q.x) / 2, (p.y + q.y) / 2];
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const side = bondSide(frag, bond, m, [-(q.y - p.y) / l, (q.x - p.x) / l], L);
      out.push({ key: `${fid}/${id}`, specs: block(m, side, 0.28 * L, [{ text: `(${code})`, italic: true, fill: colour, cls: 'fc-mk-cip' }], style).specs });
    }
  }

  if (opts.enhanced) {
    const flag = frag.chiral ?? (groups.allAbs ? 'abs' : null);
    const fb = flag ? fragmentBox(frag, labelBox) : null;
    if (flag && fb) {
      const size = style.label_font.size * MARK_SCALE;
      const cap = measure.face(style.label_font.family).cap * size;
      out.push({
        key: `${fid}/~chiral`,
        specs: [{
          tag: 'text',
          a: { 'font-family': cssFamily(style.label_font.family), 'font-size': fmt(size), 'text-anchor': 'end', fill: colour, class: 'fc-mk fc-mk-flag' },
          spans: [{ a: { x: fmt(fb.x + fb.w), y: fmt(fb.y + fb.h + 0.45 * L + cap) }, text: flag }],
        }],
      });
    }
  }
  return out;
}
