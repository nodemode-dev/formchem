import type { FormChemDocument, OrbitalObject } from '../../engine/model';
import { fmt, type V } from './geom';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import { withRotation } from './paint';
import type { Attrs, NodeSpec } from './svg';

type Phase = 'a' | 'b';

export function orbitalCentre(obj: OrbitalObject, ctx: Pick<ObjectCtx, 'chem'>): V {
  const at = obj.atom ? ctx.chem.atomPos(obj.atom.object, obj.atom.atom) : null;
  return at ?? [obj.x, obj.y];
}

function lobe(c: V, deg: number, len: number, wd: number): string {
  const r = (deg * Math.PI) / 180;
  const u: V = [Math.cos(r), -Math.sin(r)], n: V = [-u[1], u[0]];
  const p = (along: number, across: number): string => `${fmt(c[0] + u[0] * along + n[0] * across)} ${fmt(c[1] + u[1] * along + n[1] * across)}`;
  return `M${p(0, 0)}C${p(0.25 * len, -1.2 * wd)} ${p(len, -wd)} ${p(len, 0)}C${p(len, wd)} ${p(0.25 * len, 1.2 * wd)} ${p(0, 0)}Z`;
}

function paint(obj: OrbitalObject, phase: Phase, colour: string, lw: number): Attrs {
  const swapped = obj.phase ? (phase === 'a' ? 'b' : 'a') : phase;
  const fill = obj.fill ?? 'shaded';
  const a: Attrs = { stroke: colour, 'stroke-width': fmt(lw), 'stroke-linejoin': 'round', class: 'fc-ln fc-lobe' };
  if (fill === 'hollow' || (fill === 'shaded' && swapped === 'b')) a.fill = 'none';
  else {
    a.fill = colour;
    if (fill === 'filled' && swapped === 'b') a['fill-opacity'] = '0.3';
  }
  return a;
}

function orbitalView(obj: OrbitalObject, ctx: ObjectCtx): ObjectView {
  const c = orbitalCentre(obj, ctx);
  const s = Math.max(1, obj.size);
  const lw = ctx.style.line_width, col = ctx.colour;
  const specs: NodeSpec[] = [];
  const addLobe = (deg: number, len: number, wd: number, ph: Phase): void => {
    specs.push({ tag: 'path', a: { d: lobe(c, deg, len, wd), ...paint(obj, ph, col, lw) } });
  };
  const ellipse = (cx: number, cy: number, rx: number, ry: number, ph: Phase): void => {
    specs.push({ tag: 'ellipse', a: { cx: fmt(cx), cy: fmt(cy), rx: fmt(rx), ry: fmt(ry), ...paint(obj, ph, col, lw) } });
  };
  switch (obj.type) {
    case 's':
      ellipse(c[0], c[1], s * 0.5, s * 0.5, 'a');
      break;
    case 'p':
      addLobe(0, s, 0.55 * s, 'a');
      addLobe(180, s, 0.55 * s, 'b');
      break;
    case 'd':
      [45, 135, 225, 315].forEach((deg, i) => addLobe(deg, s, 0.42 * s, i % 2 ? 'b' : 'a'));
      break;
    case 'dz2':
      addLobe(90, s, 0.5 * s, 'a');
      addLobe(270, s, 0.5 * s, 'a');
      ellipse(c[0], c[1], 0.5 * s, 0.18 * s, 'b');
      break;
    case 'sp':
      addLobe(0, s, 0.6 * s, 'a');
      addLobe(180, 0.38 * s, 0.25 * s, 'b');
      break;
    case 'sigma':
      ellipse(c[0], c[1], s, 0.42 * s, 'a');
      break;
    case 'pi':
      ellipse(c[0], c[1] - 0.42 * s, 0.9 * s, 0.3 * s, 'a');
      ellipse(c[0], c[1] + 0.42 * s, 0.9 * s, 0.3 * s, 'b');
      break;
  }
  const m = lw / 2;
  return { specs: withRotation(specs, obj.rot, c[0], c[1]), box: { x: c[0] - s - m, y: c[1] - s - m, w: 2 * s + lw, h: 2 * s + lw } };
}

function orbitalDeps(obj: OrbitalObject, doc: FormChemDocument): unknown[] {
  return obj.atom ? [doc.objects[obj.atom.object]] : [];
}

export const orbitalKind: ObjectKindDef<'orbital'> = { view: orbitalView, deps: orbitalDeps };
