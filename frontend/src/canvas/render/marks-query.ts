import type { Atom, AtomQuery, Bond, BondQuery, DocObject, Fragment, Id, RGroupDef, Style } from '../../engine/model';
import { dirOf, fmt, type Box, type V } from './geom';
import { freeAngles } from './label';
import { adjacency, block, clearOf, edgeReach, fragmentBox, markAngle, type Line, type MarkSpec } from './marks-stereo';
import { cssFamily, measure } from './measure';
import type { NodeSpec } from './svg';

export interface QueryMarkOptions { atoms: boolean; bonds: boolean; rgroups: boolean }

export const QUERY_COLOUR = '#7a3fc4';

const BOND_QUERY_TEXT: Readonly<Record<BondQuery, string>> = {
  any: 'any', single_or_double: 'S/D', single_or_aromatic: 'S/A', double_or_aromatic: 'D/A',
};
const MARK_SCALE = 0.7;

const asDrawn = (n: number, prefix: string): string => `${prefix}${n === -2 ? '*' : n}`;

export function atomListText(q: AtomQuery): string | null {
  if (!q.list?.length) return null;
  const list = `[${q.list.join(',')}]`;
  return q.not ? `not ${list}` : list;
}

export function atomQueryText(q: AtomQuery | undefined): string | null {
  if (!q) return null;
  const parts: string[] = [];
  const list = atomListText(q);
  if (list) parts.push(list);
  else if (q.generic) parts.push(q.generic);
  if (q.ring_bonds !== undefined) parts.push(asDrawn(q.ring_bonds, 'rb'));
  if (q.subst !== undefined) parts.push(asDrawn(q.subst, 's'));
  if (q.unsat) parts.push('u');
  if (q.h_min !== undefined) parts.push(`H${q.h_min}`);
  if (q.aromatic !== undefined) parts.push(q.aromatic ? 'arom' : 'aliph');
  return parts.length ? parts.join(' ') : null;
}

export function bondQueryText(b: Bond): string | null {
  const parts: string[] = [];
  if (b.query) parts.push(BOND_QUERY_TEXT[b.query]);
  if (b.topology) parts.push(b.topology);
  return parts.length ? parts.join(' ') : null;
}

export function rgroupSummary(n: string, def: RGroupDef): string {
  const parts = [`R${n}`];
  parts.push(`occ ${def.occurrence?.trim() || '>0'}`);
  if (def.rest_h) parts.push('rest H');
  if (def.if_then) parts.push(`if R${n} then R${def.if_then}`);
  return parts.join(', ');
}

type RGroupDefWithAttach = RGroupDef & { attach?: Record<Id, Id[]> };

export function attachmentAtoms(member: Fragment, def?: RGroupDef): Id[] {
  const declared = (def as RGroupDefWithAttach | undefined)?.attach?.[member.id];
  if (declared?.length) return declared.filter((id) => !!member.atoms[id]);
  const degree = new Map<Id, number>();
  for (const b of Object.values(member.bonds)) {
    degree.set(b.a, (degree.get(b.a) ?? 0) + 1);
    degree.set(b.b, (degree.get(b.b) ?? 0) + 1);
  }
  return Object.values(member.atoms).filter((a) => a.element === '*' && !a.generic && (degree.get(a.id) ?? 0) === 1).map((a) => a.id);
}

function tagLines(text: string, fill: string, cls: string): Line[] {
  return [{ text, italic: false, fill, cls }];
}

function halo(specs: NodeSpec[], background: string): NodeSpec[] {
  return specs.map((s) => ({ ...s, a: { ...s.a, stroke: background, 'stroke-width': '2.4', 'stroke-linejoin': 'round', 'paint-order': 'stroke' } }));
}

function wavy(at: V, u: V, L: number, colour: string, width: number): NodeSpec {
  const n: V = [-u[1], u[0]];
  const half = 0.32 * L, amp = 0.09 * L, waves = 4;
  const seg = (2 * half) / waves;
  let x = at[0] - n[0] * half, y = at[1] - n[1] * half;
  let d = `M${fmt(x)} ${fmt(y)}`;
  for (let k = 0; k < waves; k++) {
    const s = k % 2 ? -1 : 1;
    const cx = x + n[0] * seg / 2 + u[0] * amp * 2 * s, cy = y + n[1] * seg / 2 + u[1] * amp * 2 * s;
    x += n[0] * seg;
    y += n[1] * seg;
    d += `Q${fmt(cx)} ${fmt(cy)} ${fmt(x)} ${fmt(y)}`;
  }
  return { tag: 'path', a: { d, fill: 'none', stroke: colour, 'stroke-width': fmt(width), 'stroke-linecap': 'round', class: 'fc-mk fc-mk-attach' } };
}

function textAt(x: number, y: number, text: string, style: Style, fill: string, anchor: 'start' | 'middle' | 'end', cls: string): NodeSpec {
  const size = style.label_font.size * MARK_SCALE;
  const cap = measure.face(style.label_font.family).cap * size;
  return {
    tag: 'text',
    a: { 'font-family': cssFamily(style.label_font.family), 'font-size': fmt(size), 'text-anchor': anchor, fill, class: `fc-mk ${cls}` },
    spans: [{ a: { x: fmt(x), y: fmt(y + cap / 2) }, text }],
  };
}

function atomTag(fid: Id, atom: Atom, text: string, adj: ReturnType<typeof adjacency>, style: Style, boxOf: (atom: Id) => Box | null, fill: string): MarkSpec {
  const nbrs = adj.get(atom.id) ?? [];
  const box = boxOf(atom.id);
  const near = nbrs.map((n) => boxOf(n.atom.id)).filter((b): b is Box => !!b);
  const angle = freeAngles(atom, nbrs, [markAngle(atom, nbrs, !!box)])[0];
  const d = dirOf(angle);
  const at: V = [atom.x, atom.y];
  const gap = box ? edgeReach(box, at, d, 0) + 0.12 * style.bond_length : 0.3 * style.bond_length;
  return { key: `${fid}/${atom.id}`, specs: halo(clearOf(at, d, gap, tagLines(text, fill, 'fc-mk-query'), style, near, style.bond_length), style.background) };
}

export function queryMarkSpecs(
  fid: Id,
  frag: Fragment,
  objects: Readonly<Record<Id, DocObject>>,
  style: Style,
  labelBox: (frag: Id, atom: Id) => Box | null,
  opts: QueryMarkOptions,
  fill = QUERY_COLOUR,
): MarkSpec[] {
  const out: MarkSpec[] = [];
  const L = style.bond_length;
  if (opts.atoms) {
    let adj: ReturnType<typeof adjacency> | null = null;
    for (const atom of Object.values(frag.atoms)) {
      const text = atomQueryText(atom.query);
      if (!text) continue;
      adj ??= adjacency(frag);
      out.push(atomTag(fid, atom, text, adj, style, (a) => labelBox(fid, a), fill));
    }
  }
  if (opts.bonds) {
    for (const bond of Object.values(frag.bonds)) {
      const text = bondQueryText(bond);
      const p = frag.atoms[bond.a], q = frag.atoms[bond.b];
      if (!text || !p || !q) continue;
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      let nrm: V = [-(q.y - p.y) / l, (q.x - p.x) / l];
      if (nrm[1] > 0 || (Math.abs(nrm[1]) < 1e-6 && nrm[0] < 0)) nrm = [-nrm[0], -nrm[1]];
      const m: V = [(p.x + q.x) / 2, (p.y + q.y) / 2];
      out.push({ key: `${fid}/${bond.id}`, specs: halo(block(m, nrm, 0.22 * L, tagLines(text, fill, 'fc-mk-qbond'), style).specs, style.background) });
    }
  }
  if (opts.rgroups && frag.rgroups) {
    const own = fragmentBox(frag, (a) => labelBox(fid, a));
    const size = style.label_font.size * MARK_SCALE;
    let line = 0;
    for (const [n, def] of Object.entries(frag.rgroups).sort((p, q) => Number(p[0]) - Number(q[0]))) {
      if (own) {
        const y = own.y + own.h + 0.45 * L + size * (1.6 + 1.2 * line);
        out.push({ key: `${fid}/~rg${n}`, specs: [textAt(own.x, y, rgroupSummary(n, def), style, fill, 'start', 'fc-mk-rgdef')] });
        line++;
      }
      for (const mid of def.members) {
        const member = objects[mid];
        if (member?.kind !== 'fragment') continue;
        const mb = fragmentBox(member, (a) => labelBox(mid, a));
        if (!mb) continue;
        const specs: NodeSpec[] = [textAt(mb.x - 0.5 * L, mb.y + mb.h / 2, `R${n} =`, style, fill, 'end', 'fc-mk-rglabel')];
        const attach = attachmentAtoms(member, def);
        const madj = adjacency(member);
        attach.forEach((aid, i) => {
          const a = member.atoms[aid];
          const nb = madj.get(aid)?.[0]?.atom;
          if (!a || !nb) return;
          const l = Math.hypot(a.x - nb.x, a.y - nb.y) || 1;
          const u: V = [(a.x - nb.x) / l, (a.y - nb.y) / l];
          const box = labelBox(mid, aid);
          const back = Math.min(l * 0.45, box ? edgeReach(box, [a.x, a.y], [-u[0], -u[1]], 0) + 0.18 * L : 0.3 * L);
          specs.push(wavy([a.x - u[0] * back, a.y - u[1] * back], u, L, style.foreground, style.line_width));
          if (attach.length > 1) specs.push(textAt(a.x + u[0] * 0.35 * L, a.y + u[1] * 0.35 * L - 0.3 * L, String(i + 1), style, fill, 'middle', 'fc-mk-attach-n'));
        });
        out.push({ key: `${mid}/~rg${n}`, specs });
      }
    }
  }
  return out;
}
