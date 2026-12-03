import type { Fragment, Id, Style } from '../../engine/model';
import { fmt, type Box, type V } from './geom';
import { cssFamily } from './measure';
import type { NodeSpec } from './svg';

export interface StereoMark { key: string; specs: NodeSpec[] }

function textSpec(at: V, text: string, style: Style, colour: string): NodeSpec {
  const size = style.label_font.size * 0.7;
  return {
    tag: 'text',
    a: {
      x: fmt(at[0]), y: fmt(at[1]), 'font-family': cssFamily(style.label_font.family), 'font-size': fmt(size), 'font-style': 'italic',
      'text-anchor': 'middle', 'dominant-baseline': 'central', fill: colour, class: 'fc-stereo',
    },
    spans: [{ a: {}, text: `(${text})` }],
  };
}

function awayFrom(origin: V, others: readonly V[]): V {
  let x = 0, y = 0;
  for (const o of others) {
    const dx = o[0] - origin[0], dy = o[1] - origin[1];
    const l = Math.hypot(dx, dy) || 1;
    x -= dx / l;
    y -= dy / l;
  }
  const l = Math.hypot(x, y);
  return l < 1e-3 ? [0, -1] : [x / l, y / l];
}

export function stereoMarks(fid: Id, frag: Fragment, cip: Readonly<Record<Id, string>>, style: Style, colour: string, labelBox: (atom: Id) => Box | null): StereoMark[] {
  const L = style.bond_length;
  const out: StereoMark[] = [];
  const nbrs = new Map<Id, V[]>();
  for (const b of Object.values(frag.bonds)) {
    const p = frag.atoms[b.a], q = frag.atoms[b.b];
    if (!p || !q) continue;
    (nbrs.get(b.a) ?? nbrs.set(b.a, []).get(b.a)!).push([q.x, q.y]);
    (nbrs.get(b.b) ?? nbrs.set(b.b, []).get(b.b)!).push([p.x, p.y]);
  }
  let cx = 0, cy = 0, n = 0;
  for (const a of Object.values(frag.atoms)) { cx += a.x; cy += a.y; n++; }
  const centre: V = n ? [cx / n, cy / n] : [0, 0];
  for (const [id, code] of Object.entries(cip)) {
    const atom = frag.atoms[id];
    if (atom) {
      const at: V = [atom.x, atom.y];
      const dir = awayFrom(at, nbrs.get(id) ?? []);
      const box = labelBox(id);
      const reach = box ? Math.max(box.w, box.h) / 2 + 0.3 * L : 0.45 * L;
      out.push({ key: `${fid}/${id}`, specs: [textSpec([at[0] + dir[0] * reach, at[1] + dir[1] * reach], code, style, colour)] });
      continue;
    }
    const bond = frag.bonds[id];
    const p = bond && frag.atoms[bond.a], q = bond && frag.atoms[bond.b];
    if (!p || !q) continue;
    const m: V = [(p.x + q.x) / 2, (p.y + q.y) / 2];
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    let nrm: V = [-(q.y - p.y) / l, (q.x - p.x) / l];
    if ((m[0] - centre[0]) * nrm[0] + (m[1] - centre[1]) * nrm[1] < 0) nrm = [-nrm[0], -nrm[1]];
    out.push({ key: `${fid}/${id}`, specs: [textSpec([m[0] + nrm[0] * 0.5 * L, m[1] + nrm[1] * 0.5 * L], code, style, colour)] });
  }
  return out;
}
