import type { Atom, Bond, Fragment, Id, Style } from '../../engine/model';
import { bondSpacing } from '../../engine/model';
import type { AtomView } from './atom';
import { add, dist, dot, exitParam, fmt, intersectLines, left, mul, pts, sideOf, sub, unit, type V } from './geom';
import { ringCentre, type Topology } from './rings';
import type { NodeSpec } from './svg';

export interface BondCtx {
  frag: Fragment;
  style: Style;
  topo: Topology;
  view(atom: Id): AtomView | undefined;
  circled: ReadonlySet<number>;
  colour: string;
}

type Side = 1 | -1 | 0;

const pos = (a: Atom): V => [a.x, a.y];

interface Ends {
  A: V; B: V; d: V; n: V; len: number;
  P: V; Q: V;
  la: boolean; lb: boolean;
}

function ends(bond: Bond, ctx: BondCtx): Ends | null {
  const a = ctx.frag.atoms[bond.a];
  const b = ctx.frag.atoms[bond.b];
  if (!a || !b) return null;
  const A = pos(a), B = pos(b);
  const len = dist(A, B);
  if (len < 1e-6) return null;
  const d = unit(sub(B, A));
  const va = ctx.view(bond.a), vb = ctx.view(bond.b);
  const la = !!va?.labelled, lb = !!vb?.labelled;
  const ta = la ? exitParam(A, d, va!.clip) : 0;
  const tb = lb ? exitParam(B, mul(d, -1), vb!.clip) : 0;
  if (ta + tb >= len - 0.05) return null;
  return { A, B, d, n: left(d), len, P: add(A, mul(d, ta)), Q: sub(B, mul(d, tb)), la, lb };
}

function others(ctx: BondCtx, atom: Id, skip: Id): V[] {
  const out: V[] = [];
  for (const { atom: w } of ctx.topo.adj.get(atom) ?? []) if (w !== skip) out.push(pos(ctx.frag.atoms[w]));
  return out;
}

const isMultiple = (b: Bond): boolean => b.order === 2 || b.order === 1.5;

function chooseRingSide(bond: Bond, ctx: BondCtx, e: Ends): Side {
  const list = ctx.topo.bondRings.get(bond.id);
  if (!list?.length) return 0;
  const m = [(e.A[0] + e.B[0]) / 2, (e.A[1] + e.B[1]) / 2] as V;
  let best = -1;
  let bestScore: [number, number, number] = [-1, 0, 0];
  for (const ri of list) {
    const ring = ctx.topo.rings[ri];
    const doubles = ring.bonds.filter((id) => isMultiple(ctx.frag.bonds[id])).length;
    const c = ringCentre(ctx.frag, ring);
    const score: [number, number, number] = [doubles, -ring.atoms.length, -dist(c, m)];
    if (best < 0 || score[0] > bestScore[0] || (score[0] === bestScore[0] && (score[1] > bestScore[1] || (score[1] === bestScore[1] && score[2] > bestScore[2])))) {
      best = ri;
      bestScore = score;
    }
  }
  return sideOf(e.A, e.B, ringCentre(ctx.frag, ctx.topo.rings[best])) as Side;
}

export function doubleSide(bond: Bond, ctx: BondCtx, e: Ends): Side {
  if (bond.double === 'left') return 1;
  if (bond.double === 'right') return -1;
  if (bond.double === 'centre') return 0;
  const ring = chooseRingSide(bond, ctx, e);
  if (ring) return ring;
  if (e.la && e.lb) return 0;
  const oa = others(ctx, bond.a, bond.b);
  const ob = others(ctx, bond.b, bond.a);
  if (!oa.length || !ob.length) return 0;
  let score = 0;
  for (const p of [...oa, ...ob]) score += sideOf(e.A, e.B, p);
  if (score > 0) return 1;
  if (score < 0) return -1;
  return sideOf(e.A, e.B, oa[0]) as Side;
}

function adjacentOnSide(at: V, toward: V, side: number, list: readonly V[]): V | null {
  let best: V | null = null;
  let bestCos = -2;
  const d = unit(sub(toward, at));
  for (const p of list) {
    const u = unit(sub(p, at));
    if (sideOf(at, toward, p) !== side) continue;
    const c = dot(u, d);
    if (c > bestCos) {
      bestCos = c;
      best = u;
    }
  }
  return best;
}

function innerEnd(at: V, toward: V, start: V, dir: V, side: number, s: number, labelled: boolean, clip: AtomView | undefined, adj: readonly V[]): number {
  if (labelled && clip) return exitParam(start, dir, clip.clip);
  if (!adj.length) return s;
  const u = adjacentOnSide(at, toward, side, adj);
  if (!u) return s;
  const bis = unit(add(unit(sub(toward, at)), u));
  const t = intersectLines(start, dir, at, bis);
  return t === null ? s : Math.max(0, Math.min(t, s * 3));
}

function centredEnd(at: V, toward: V, start: V, dir: V, side: number, s: number, labelled: boolean, clip: AtomView | undefined, adj: readonly V[]): number {
  if (labelled && clip) return exitParam(start, dir, clip.clip);
  const u = adjacentOnSide(at, toward, side, adj);
  if (!u) return 0;
  const t = intersectLines(start, dir, at, u);
  return t === null ? 0 : Math.max(-s * 2, Math.min(t, s * 2));
}

interface LineOpts { dash?: string; cap?: string; solid?: boolean }

export interface Cut { o: V; u: V; half: number }

function gaps(p: V, q: V, cuts: readonly Cut[]): [number, number][] {
  const d = sub(q, p);
  const len = Math.hypot(d[0], d[1]);
  if (!cuts.length || len < 1e-6) return [[0, 1]];
  const holes: [number, number][] = [];
  for (const c of cuts) {
    const t = intersectLines(p, d, c.o, c.u);
    if (t === null || t <= 0 || t >= 1) continue;
    const sin = Math.abs(d[0] * c.u[1] - d[1] * c.u[0]) / len;
    const g = Math.min(c.half / Math.max(sin, 0.2), c.half * 5) / len;
    holes.push([t - g, t + g]);
  }
  holes.sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  let at = 0;
  for (const [a, b] of holes) {
    if (a > at) out.push([at, Math.min(a, 1)]);
    at = Math.max(at, b);
  }
  if (at < 1) out.push([at, 1]);
  return out.filter(([a, b]) => b - a > 1e-3);
}

export class BondPainter {
  private specs: NodeSpec[] = [];
  constructor(private ctx: BondCtx, private cuts: readonly Cut[] = []) {}

  private get lw(): number { return this.ctx.style.line_width; }

  line(p: V, q: V, o: LineOpts = {}): void {
    const parts = o.solid ? [[0, 1] as [number, number]] : gaps(p, q, this.cuts);
    for (const [t0, t1] of parts) {
      const a0 = t0 === 0 ? p : add(p, mul(sub(q, p), t0));
      const a1 = t1 === 1 ? q : add(p, mul(sub(q, p), t1));
      const a: Record<string, string> = {
        x1: fmt(a0[0]), y1: fmt(a0[1]), x2: fmt(a1[0]), y2: fmt(a1[1]),
        stroke: this.ctx.colour, 'stroke-width': fmt(this.lw), 'stroke-linecap': t0 > 0 || t1 < 1 ? 'butt' : o.cap ?? 'butt', class: 'fc-ln',
      };
      if (o.dash) a['stroke-dasharray'] = o.dash;
      this.specs.push({ tag: 'line', a });
    }
  }

  poly(list: readonly V[], filled = true): void {
    const a: Record<string, string> = { points: pts(list) };
    if (filled) {
      a.fill = this.ctx.colour;
      a.class = 'fc-fill';
    } else {
      a.fill = 'none';
      a.stroke = this.ctx.colour;
      a['stroke-width'] = fmt(this.lw);
      a['stroke-linejoin'] = 'miter';
      a.class = 'fc-ln';
    }
    this.specs.push({ tag: 'polygon', a });
  }

  path(d: string): void {
    this.specs.push({ tag: 'path', a: { d, fill: 'none', stroke: this.ctx.colour, 'stroke-width': fmt(this.lw), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'fc-ln' } });
  }

  joins(pieces: readonly JoinPiece[]): void {
    for (const p of pieces) {
      if (p.kind === 'mitre') this.poly(p.points);
      else this.specs.push({ tag: 'circle', a: { cx: fmt(p.at[0]), cy: fmt(p.at[1]), r: fmt(this.lw / 2), fill: this.ctx.colour, class: 'fc-fill' } });
    }
  }

  done(): NodeSpec[] { return this.specs; }

  plain(e: Ends, offset = 0, round = false): [V, V] {
    const pull = round ? this.lw / 2 : 0;
    const o = mul(e.n, offset);
    const p = add(e.la ? add(e.P, mul(e.d, pull)) : e.P, o);
    const q = add(e.lb ? sub(e.Q, mul(e.d, pull)) : e.Q, o);
    return [p, q];
  }

  clipped(e: Ends, offset: number, bond: Bond): [V, V] {
    const o = mul(e.n, offset);
    const A2 = add(e.A, o), B2 = add(e.B, o);
    const va = this.ctx.view(bond.a), vb = this.ctx.view(bond.b);
    const ta = e.la && va ? exitParam(A2, e.d, va.clip) : 0;
    const tb = e.lb && vb ? exitParam(B2, mul(e.d, -1), vb.clip) : 0;
    return [add(A2, mul(e.d, ta)), sub(B2, mul(e.d, tb))];
  }
}

function wedgeCorner(B: V, tip: V, corner: V, adj: readonly V[], side: number, A: V): V {
  const u = adjacentOnSide(B, A, side, adj);
  if (!u) return corner;
  const edge = sub(corner, tip);
  const t = intersectLines(tip, edge, B, u);
  if (t === null || t < 0.85 || t > 1.6) return corner;
  return add(tip, mul(edge, t));
}

const MITRE_MIN_ANGLE = Math.PI / 3;

function lineThrough(bond: Bond, ctx: BondCtx): boolean {
  if (bond.bold || bond.hashed || bond.dashed) return false;
  const order = bond.order ?? 1;
  const stereo = bond.stereo ?? 'none';
  if (order === 1) return stereo === 'none';
  if (order === 3) return true;
  if (order !== 2 && order !== 1.5) return false;
  if (stereo === 'either' && order === 2) return false;
  const e = ends(bond, ctx);
  return !!e && doubleSide(bond, ctx, e) !== 0;
}

export type JoinPiece = { kind: 'mitre'; points: V[] } | { kind: 'round'; at: V };

export function mitreHalves(bond: Bond, ctx: BondCtx, at: Id, other: Id): JoinPiece[] {
  const list = ctx.topo.adj.get(at) ?? [];
  if (list.length < 2 || ctx.view(at)?.labelled) return [];
  const X = pos(ctx.frag.atoms[at]);
  const dir = unit(sub(pos(ctx.frag.atoms[other]), X));
  const a0 = Math.atan2(dir[1], dir[0]);
  const TAU = 2 * Math.PI;
  let ccw: { gap: number; u: V; bond: Id } | null = null;
  let cw: { gap: number; u: V; bond: Id } | null = null;
  for (const n of list) {
    if (n.bond === bond.id) continue;
    const u = unit(sub(pos(ctx.frag.atoms[n.atom]), X));
    const g = (((Math.atan2(u[1], u[0]) - a0) % TAU) + TAU) % TAU;
    if (g < 1e-6) continue;
    if (!ccw || g < ccw.gap) ccw = { gap: g, u, bond: n.bond };
    if (!cw || TAU - g < cw.gap) cw = { gap: TAU - g, u, bond: n.bond };
  }
  const h = ctx.style.line_width / 2;
  const out: JoinPiece[] = [];
  for (const [side, nb] of [[1, ccw], [-1, cw]] as const) {
    if (!nb || nb.gap <= Math.PI + 1e-6) continue;
    const theta = TAU - nb.gap;
    const nbBond = ctx.frag.bonds[nb.bond];
    if (theta < MITRE_MIN_ANGLE || !nbBond || !lineThrough(nbBond, ctx)) {
      if (!out.some((p) => p.kind === 'round')) out.push({ kind: 'round', at: X });
      continue;
    }
    const nOut: V = side === 1 ? [-dir[1], dir[0]] : [dir[1], -dir[0]];
    const w = mul(unit(add(dir, nb.u)), -1);
    out.push({ kind: 'mitre', points: [X, add(X, mul(nOut, h)), add(X, mul(w, h / Math.sin(theta / 2)))] });
  }
  return out;
}

function wavy(p: V, q: V, d: V, n: V, L: number, amp: number): string {
  const len = dist(p, q);
  const halves = Math.max(6, Math.round((len / (L / 4)) * 2));
  const h = len / halves;
  let s = `M${fmt(p[0])},${fmt(p[1])}`;
  for (let i = 0; i < halves; i++) {
    const sign = i % 2 === 0 ? 1 : -1;
    const c = add(add(p, mul(d, h * (i + 0.5))), mul(n, 2 * amp * sign));
    const e = add(p, mul(d, h * (i + 1)));
    s += ` Q${fmt(c[0])},${fmt(c[1])} ${fmt(e[0])},${fmt(e[1])}`;
  }
  return s;
}

function hashes(painter: BondPainter, p: V, q: V, n: V, start: number, end: number, lw: number, spacing: number): void {
  const len = dist(p, q);
  const d = unit(sub(q, p));
  const usable = Math.max(len - lw, 0.1);
  const k = Math.max(3, Math.floor(usable / spacing) + 1);
  const sp = Math.min(spacing, usable / (k - 1));
  for (let i = 0; i < k; i++) {
    const t = len - i * sp;
    if (t < 0) break;
    const w = (start + (end - start) * (t / len)) / 2;
    const c = add(p, mul(d, t));
    painter.line(add(c, mul(n, w)), sub(c, mul(n, w)), { cap: 'butt', solid: true });
  }
}

export function bondHalfWidth(bond: Bond, style: Style): number {
  const stereo = bond.stereo ?? 'none';
  if (bond.bold || bond.hashed) return style.bold_width / 2;
  if ((bond.order ?? 1) === 1 && (stereo === 'wedge' || stereo === 'hash' || stereo === 'hollow')) return (style.bold_width * 1.5) / 2;
  if (bond.order === 2 || bond.order === 1.5) return bondSpacing(style) / 2 + style.line_width / 2;
  if (bond.order === 3) return bondSpacing(style) + style.line_width / 2;
  return style.line_width / 2;
}

export function segmentsCross(p1: V, p2: V, q1: V, q2: V): boolean {
  const d = sub(p2, p1), e = sub(q2, q1);
  const den = d[0] * e[1] - d[1] * e[0];
  if (Math.abs(den) < 1e-9) return false;
  const w = sub(q1, p1);
  const t = (w[0] * e[1] - w[1] * e[0]) / den;
  const u = (w[0] * d[1] - w[1] * d[0]) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}

export function bondView(bond: Bond, ctx: BondCtx, cuts: readonly Cut[] = []): NodeSpec[] {
  const e = ends(bond, ctx);
  if (!e) return [];
  const st = ctx.style;
  const lw = st.line_width;
  const s = bondSpacing(st);
  const g = new BondPainter(ctx, cuts);
  const order = bond.order ?? 1;
  const stereo = bond.stereo ?? 'none';
  const wide = st.bold_width * 1.5;
  const adjA = others(ctx, bond.a, bond.b);
  const adjB = others(ctx, bond.b, bond.a);

  if (order === 'zero' || order === 'hydrogen' || order === 'ionic') {
    const [p, q] = g.plain(e, 0, true);
    g.line(p, q, { dash: `0 ${fmt(Math.max(lw * 2.5, 1.2))}`, cap: 'round' });
    return g.done();
  }

  const mainLine = (): void => {
    const [p, q] = g.plain(e);
    if (bond.bold) {
      const h = mul(e.n, st.bold_width / 2);
      let pl = add(e.P, h), ql = add(e.Q, h), qr = sub(e.Q, h), pr = sub(e.P, h);
      if (!e.lb) {
        const nl = wedgeCorner(e.B, pl, ql, adjB, sideOf(e.B, e.A, ql), e.A);
        const nr = wedgeCorner(e.B, pr, qr, adjB, sideOf(e.B, e.A, qr), e.A);
        ql = nl; qr = nr;
      }
      if (!e.la) {
        const nl = wedgeCorner(e.A, ql, pl, adjA, sideOf(e.A, e.B, pl), e.B);
        const nr = wedgeCorner(e.A, qr, pr, adjA, sideOf(e.A, e.B, pr), e.B);
        pl = nl; pr = nr;
      }
      g.poly([pl, ql, qr, pr]);
    } else if (bond.hashed) {
      hashes(g, e.P, e.Q, e.n, st.bold_width, st.bold_width, lw, st.hash_spacing);
    } else if (bond.dashed) {
      g.line(p, q, { dash: `${fmt(st.hash_spacing * 0.6)} ${fmt(st.hash_spacing * 0.6)}`, cap: 'butt' });
    } else {
      g.line(p, q);
      g.joins([...mitreHalves(bond, ctx, bond.a, bond.b), ...mitreHalves(bond, ctx, bond.b, bond.a)]);
    }
  };

  if (order !== 2 && order !== 1.5) {
    if (order === 1 && e.lb && (stereo === 'wedge' || stereo === 'hash' || stereo === 'hollow')) {
      const vb = ctx.view(bond.b)!;
      let tb = dist(e.B, e.Q);
      for (const o of [wide / 2, -wide / 2]) tb = Math.max(tb, exitParam(add(e.B, mul(e.n, o)), mul(e.d, -1), vb.clip));
      if (tb >= dist(e.B, e.P) - 0.5) return [];
      e.Q = sub(e.B, mul(e.d, tb));
    }
    if (order === 1 && (stereo === 'wedge' || stereo === 'hollow')) {
      let c1 = add(e.Q, mul(e.n, wide / 2));
      let c2 = sub(e.Q, mul(e.n, wide / 2));
      if (!e.lb) {
        c1 = wedgeCorner(e.B, e.P, c1, adjB, sideOf(e.B, e.A, c1), e.A);
        c2 = wedgeCorner(e.B, e.P, c2, adjB, sideOf(e.B, e.A, c2), e.A);
      }
      g.poly([e.P, c1, c2], stereo === 'wedge');
      return g.done();
    }
    if (order === 1 && stereo === 'hash') {
      hashes(g, e.P, e.Q, e.n, lw, wide, lw, st.hash_spacing);
      return g.done();
    }
    if (order === 1 && stereo === 'wavy') {
      g.path(wavy(e.P, e.Q, e.d, e.n, st.bond_length, 1.5 * lw));
      return g.done();
    }
    if (order === 'dative') {
      const hl = Math.max(6 * lw, 3);
      const hw = Math.max(2.5 * lw, 1.2);
      const base = sub(e.Q, mul(e.d, hl));
      const [p] = g.plain(e);
      g.line(p, add(base, mul(e.d, hl * 0.2)), { cap: 'butt' });
      g.poly([e.Q, add(base, mul(e.n, hw)), add(e.Q, mul(e.d, -hl * 0.75)), sub(base, mul(e.n, hw))]);
      return g.done();
    }
    if (order === 3) {
      mainLine();
      for (const o of [s, -s]) {
        const [p, q] = g.clipped(e, o, bond);
        g.line(p, q);
      }
      return g.done();
    }
    if (order === 4) {
      for (const o of [-1.5 * s, -0.5 * s, 0.5 * s, 1.5 * s]) {
        const [p, q] = g.clipped(e, o, bond);
        g.line(p, q);
      }
      return g.done();
    }
    mainLine();
    return g.done();
  }

  const aromatic = order === 1.5;
  if (aromatic) {
    const rings = ctx.topo.bondRings.get(bond.id) ?? [];
    if (rings.some((r) => ctx.circled.has(r))) {
      mainLine();
      return g.done();
    }
  }
  const innerDash = aromatic ? `${fmt(s * 0.55)} ${fmt(s * 0.45)}` : undefined;

  if (stereo === 'either' && !aromatic) {
    const [p1, q1] = g.clipped(e, s / 2, bond);
    const [p2, q2] = g.clipped(e, -s / 2, bond);
    g.line(p1, q2);
    g.line(p2, q1);
    return g.done();
  }

  const side = doubleSide(bond, ctx, e);
  if (side === 0) {
    for (const o of [s / 2, -s / 2]) {
      const sgn = o > 0 ? 1 : -1;
      const A2 = add(e.A, mul(e.n, o));
      const B2 = add(e.B, mul(e.n, o));
      const ta = centredEnd(e.A, e.B, A2, e.d, sgn, s, e.la, ctx.view(bond.a), adjA);
      const tb = centredEnd(e.B, e.A, B2, mul(e.d, -1), -sgn, s, e.lb, ctx.view(bond.b), adjB);
      const p = add(A2, mul(e.d, ta));
      const q = sub(B2, mul(e.d, tb));
      if (dot(sub(q, p), e.d) <= 0) continue;
      g.line(p, q, innerDash && o < 0 ? { dash: innerDash, cap: 'butt' } : {});
    }
    return g.done();
  }

  mainLine();
  const A2 = add(e.A, mul(e.n, side * s));
  const B2 = add(e.B, mul(e.n, side * s));
  const ta = innerEnd(e.A, e.B, A2, e.d, side, s, e.la, ctx.view(bond.a), adjA);
  const tb = innerEnd(e.B, e.A, B2, mul(e.d, -1), -side, s, e.lb, ctx.view(bond.b), adjB);
  const p = add(A2, mul(e.d, ta));
  const q = sub(B2, mul(e.d, tb));
  if (dot(sub(q, p), e.d) > 0) g.line(p, q, innerDash ? { dash: innerDash, cap: 'butt' } : {});
  return g.done();
}

export function circleView(frag: Fragment, topo: Topology, ring: number, style: Style, colour: string): NodeSpec[] {
  const r = topo.rings[ring];
  const c = ringCentre(frag, r);
  let inr = Infinity;
  for (let i = 0; i < r.atoms.length; i++) {
    const p = pos(frag.atoms[r.atoms[i]]);
    const q = pos(frag.atoms[r.atoms[(i + 1) % r.atoms.length]]);
    const d = unit(sub(q, p));
    inr = Math.min(inr, Math.abs(d[0] * (c[1] - p[1]) - d[1] * (c[0] - p[0])));
  }
  if (!Number.isFinite(inr)) return [];
  const rad = Math.max(inr - bondSpacing(style) * 1.5, inr * 0.4);
  return [{ tag: 'circle', a: { cx: fmt(c[0]), cy: fmt(c[1]), r: fmt(rad), fill: 'none', stroke: colour, 'stroke-width': fmt(style.line_width), class: 'fc-ln' } }];
}
