import type { AtomRef, Font, FormChemDocument, Id, SpectrumObject } from '../../engine/model';
import type { SpectrumData } from '../../engine/spectra-api';
import { fmt, union, type Box, type V } from './geom';
import { measure } from './measure';
import type { ObjectCtx, ObjectKindDef, ObjectView } from './objects';
import { label } from './paint';
import { formatX, frameOf, hasYAxis, spectrumTitle, sx, sy, ticks, within, xTitle, yTitle, type PlotFrame, type Range } from './spectrum-axes';
import { pointsFor, spectrumCache, type SpectrumHave, type SpectrumWant } from './spectrum-data';
import type { Attrs, NodeSpec } from './svg';

export interface PlotPaint {
  ink: string;
  overlay: readonly string[];
  integral: string;
  lineWidth: number;
  font: Font;
  size: number;
}

export interface OverlayTrace { obj: SpectrumObject; data: SpectrumData | null; title: string }

export interface PlotInput {
  obj: SpectrumObject;
  data: SpectrumData | null;
  frame: PlotFrame;
  overlays: OverlayTrace[];
  status: string | null;
  paint: PlotPaint;
  clipId: string;
}

export type MarkKind = 'peak' | 'integral' | 'multiplet';
export interface PlotMark { kind: MarkKind; id: Id; at: V; hit: Box; atoms?: AtomRef }
export interface PlotOutput { specs: NodeSpec[]; box: Box; marks: PlotMark[] }

export const OVERLAY_COLOURS = ['#d9480f', '#1971c2', '#2b8a3e', '#9c36b5'];
const INTEGRAL_COLOUR = '#1971c2';
const MS_LABELS = 8;

function nearestIndex(d: SpectrumData, x: number): number {
  let best = -1, bd = Infinity;
  for (let i = 0; i < d.x.length; i++) {
    const e = Math.abs(d.x[i] - x);
    if (e < bd) { bd = e; best = i; }
  }
  return best;
}

export function valueAt(d: SpectrumData | null, x: number): number | null {
  if (!d || !d.x.length) return null;
  const i = nearestIndex(d, x);
  return i >= 0 ? d.y[i] : null;
}

function tracePath(f: PlotFrame, d: SpectrumData, map: (y: number) => number = (y) => y): string {
  const lo = Math.min(f.x.from, f.x.to), hi = Math.max(f.x.from, f.x.to);
  const pad = (hi - lo) * 0.01;
  let out = '';
  let pen = false;
  if (d.sticks) {
    const base = sy(f, Math.max(f.y.from, Math.min(0, f.y.to)));
    for (let i = 0; i < d.x.length; i++) {
      if (d.x[i] < lo || d.x[i] > hi) continue;
      out += `M${fmt(sx(f, d.x[i]))} ${fmt(base)}V${fmt(sy(f, map(d.y[i])))}`;
    }
    return out;
  }
  for (let i = 0; i < d.x.length; i++) {
    const x = d.x[i], y = d.y[i];
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < lo - pad || x > hi + pad) { pen = false; continue; }
    out += `${pen ? 'L' : 'M'}${fmt(sx(f, x))} ${fmt(sy(f, map(y)))}`;
    pen = true;
  }
  return out;
}

function overlayMap(main: SpectrumData | null, o: SpectrumData): (y: number) => number {
  if (!main) return (y) => y;
  const [a0, a1] = main.yRange, [b0, b1] = o.yRange;
  const k = (a1 - a0) / (b1 - b0 || 1);
  return (y) => a0 + (y - b0) * k;
}

function rotated(text: string, at: V, paint: PlotPaint, anchor: 'start' | 'middle' | 'end', colour: string, cls = 'fc-spec-text fc-spec-peak'): { spec: NodeSpec; box: Box; w: number } {
  const lab = label(text, [0, 0], paint.font, paint.size, colour, anchor, { cls });
  const face = measure.face(paint.font.family, !!paint.font.bold, !!paint.font.italic);
  const tx = at[0] + face.cap * paint.size * 0.5;
  lab.spec.a.transform = `translate(${fmt(tx)} ${fmt(at[1])}) rotate(-90)`;
  delete lab.spec.a.x;
  delete lab.spec.a.y;
  const asc = face.ascent * paint.size, desc = face.descent * paint.size;
  const y0 = anchor === 'start' ? at[1] - lab.w : anchor === 'middle' ? at[1] - lab.w / 2 : at[1];
  return { spec: lab.spec, box: { x: tx - asc, y: y0, w: asc + desc, h: lab.w }, w: lab.w };
}

function axisSpecs(inp: PlotInput, boxes: Box[]): NodeSpec[] {
  const { obj, frame: f, paint } = inp;
  const { box } = f;
  const c = paint.ink, lw = fmt(paint.lineWidth);
  const out: NodeSpec[] = [];
  const line = (d: string, cls = 'fc-ln fc-spec-axis'): NodeSpec => ({ tag: 'path', a: { d, fill: 'none', stroke: c, 'stroke-width': lw, 'stroke-linecap': 'square', class: cls } });
  const yAxis = hasYAxis(obj.technique);
  const framed = obj.technique === 'ir' || obj.technique === 'raman' || obj.technique === 'uvvis';
  const x0 = box.x, x1 = box.x + box.w, y0 = box.y, y1 = box.y + box.h;
  if (framed) out.push({ tag: 'rect', a: { x: fmt(x0), y: fmt(y0), width: fmt(box.w), height: fmt(box.h), fill: 'none', stroke: c, 'stroke-width': lw, class: 'fc-ln fc-spec-axis' } });
  else out.push(line(yAxis ? `M${fmt(x0)} ${fmt(y0)}V${fmt(y1)}H${fmt(x1)}` : `M${fmt(x0)} ${fmt(y1)}H${fmt(x1)}`));
  const tl = paint.size * 0.35;
  const xt = ticks(f.x, Math.max(2, Math.floor(box.w / (paint.size * 4.2))));
  let td = '';
  for (const t of xt) {
    const px = sx(f, t.v);
    td += `M${fmt(px)} ${fmt(y1)}V${fmt(y1 + tl)}`;
    const lab = label(t.text, [px, y1 + tl + paint.size * 0.95], paint.font, paint.size, c, 'middle', { cls: 'fc-spec-text fc-spec-tick' });
    out.push(lab.spec);
    boxes.push(lab);
  }
  const ints = obj.technique === 'nmr' && (obj.integrals?.length ?? 0) > 0;
  const titleY = y1 + tl + paint.size * (ints ? 4.0 : 2.45);
  const xl = label(xTitle(obj, inp.data), [x0 + box.w / 2, titleY], paint.font, paint.size * 1.05, c, 'middle', { cls: 'fc-spec-text fc-spec-title' });
  out.push(xl.spec);
  boxes.push(xl);
  if (yAxis) {
    const yt = ticks(f.y, Math.max(2, Math.floor(box.h / (paint.size * 2.6))));
    let widest = 0;
    for (const t of yt) {
      const py = sy(f, t.v);
      td += `M${fmt(x0)} ${fmt(py)}H${fmt(x0 - tl)}`;
      const lab = label(t.text, [x0 - tl - paint.size * 0.3, py + paint.size * 0.35], paint.font, paint.size, c, 'end', { cls: 'fc-spec-text fc-spec-tick' });
      widest = Math.max(widest, lab.w);
      out.push(lab.spec);
      boxes.push(lab);
    }
    const r = rotated(yTitle(obj, inp.data, f), [x0 - tl - paint.size * 1.45 - widest, y0 + box.h / 2], { ...paint, size: paint.size * 1.05 }, 'middle', c, 'fc-spec-text fc-spec-title');
    out.push(r.spec);
    boxes.push(r.box);
  }
  if (td) out.push(line(td, 'fc-ln fc-spec-ticks'));
  return out;
}

function headerSpecs(inp: PlotInput, boxes: Box[]): NodeSpec[] {
  const { frame: f, paint, obj, data } = inp;
  const out: NodeSpec[] = [];
  const y = f.box.y - paint.size * 0.55;
  const size = paint.size * 1.05;
  if (!inp.overlays.length) {
    const lab = label(spectrumTitle(obj, data), [f.box.x, y], paint.font, size, paint.ink, 'start', { cls: 'fc-spec-text fc-spec-name' });
    out.push(lab.spec);
    boxes.push(lab);
    return out;
  }
  const entries = [{ title: spectrumTitle(obj, data), colour: paint.ink }, ...inp.overlays.map((o, i) => ({ title: o.title, colour: paint.overlay[i % paint.overlay.length] }))];
  let x = f.box.x + f.box.w;
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    const w = measure.width(e.title, size, paint.font.family);
    const lab = label(e.title, [x, y], paint.font, size, paint.ink, 'end', { cls: 'fc-spec-text fc-spec-legend' });
    out.push(lab.spec);
    boxes.push(lab);
    x -= w + paint.size * 0.4;
    const sample = paint.size * 1.6;
    out.push({ tag: 'path', a: { d: `M${fmt(x - sample)} ${fmt(y - size * 0.32)}h${fmt(sample)}`, stroke: e.colour, 'stroke-width': fmt(paint.lineWidth * 1.6), fill: 'none', class: 'fc-ln fc-spec-key' } });
    x -= sample + paint.size * 1.2;
  }
  return out;
}

function msAutoLabels(inp: PlotInput, specs: NodeSpec[], boxes: Box[]): void {
  const { data: d, frame: f, paint } = inp;
  if (!d || !d.sticks || inp.obj.peaks?.length) return;
  const idx = d.x.map((_, i) => i).filter((i) => within(f.x, d.x[i])).sort((a, b) => d.y[b] - d.y[a]);
  const taken: Box[] = [];
  let n = 0;
  for (const i of idx) {
    if (n >= MS_LABELS) break;
    const px = sx(f, d.x[i]), py = sy(f, d.y[i]);
    const lab = label(formatX(inp.obj, d.x[i]), [px, Math.max(f.box.y + paint.size, py - paint.size * 0.3)], paint.font, paint.size, paint.ink, 'middle', { cls: 'fc-spec-text fc-spec-mz' });
    if (taken.some((b) => b.x < lab.x + lab.w + 1 && lab.x < b.x + b.w + 1 && b.y < lab.y + lab.h && lab.y < b.y + b.h)) continue;
    taken.push(lab);
    specs.push(lab.spec);
    boxes.push(lab);
    n++;
  }
}

function peakSpecs(inp: PlotInput, specs: NodeSpec[], boxes: Box[], marks: PlotMark[], top: number): void {
  const { obj, data, frame: f, paint } = inp;
  const peaks = (obj.peaks ?? []).filter((p) => within(f.x, p.x)).map((p) => ({ p, px: sx(f, p.x), y: p.y ?? valueAt(data, p.x) ?? f.y.to }));
  if (!peaks.length) return;
  peaks.sort((a, b) => a.px - b.px);
  const dips = f.yMode === 'transmittance';
  const step = paint.size * 1.12;
  const lx: number[] = [];
  for (let i = 0; i < peaks.length; i++) lx.push(Math.max(peaks[i].px, i ? lx[i - 1] + step : -Infinity));
  const over = lx.length ? lx[lx.length - 1] - (f.box.x + f.box.w - paint.size * 0.3) : 0;
  if (over > 0) for (let i = lx.length - 1; i >= 0; i--) lx[i] = Math.min(lx[i] - over, i < lx.length - 1 ? lx[i + 1] - step : Infinity);
  const texts = peaks.map(({ p }) => p.label ?? formatX(obj, p.x));
  const widest = Math.max(...texts.map((t) => measure.width(t, paint.size, paint.font.family)));
  const row = obj.technique === 'nmr';
  const rowBase = top + widest + paint.size * 0.3;
  let leaders = '';
  peaks.forEach(({ p, px, y }, i) => {
    const py = Math.max(f.box.y, Math.min(f.box.y + f.box.h, sy(f, y)));
    const at: V = [px, py];
    const x = lx[i];
    let r;
    if (row) {
      r = rotated(texts[i], [x, rowBase], paint, 'start', paint.ink);
      const k1 = rowBase + paint.size * 0.35, k2 = k1 + paint.size * 0.9;
      leaders += `M${fmt(x)} ${fmt(k1)}L${fmt(px)} ${fmt(k2)}`;
      if (py - paint.size * 0.3 > k2) leaders += `V${fmt(py - paint.size * 0.3)}`;
    } else if (dips) {
      const base = Math.min(py + paint.size * 0.4, f.box.y + f.box.h - 1);
      const w = measure.width(texts[i], paint.size, paint.font.family);
      const end = Math.min(base, f.box.y + f.box.h - w - 1);
      r = rotated(texts[i], [x, end], paint, 'end', paint.ink);
      if (Math.abs(x - px) > 0.2) leaders += `M${fmt(px)} ${fmt(py + 0.6)}L${fmt(x)} ${fmt(end - 0.6)}`;
    } else {
      const w = measure.width(texts[i], paint.size, paint.font.family);
      const base = Math.max(py - paint.size * 0.4, f.box.y + w + 1);
      r = rotated(texts[i], [x, base], paint, 'start', paint.ink);
      if (Math.abs(x - px) > 0.2 || base < py - paint.size * 0.6) leaders += `M${fmt(px)} ${fmt(py - 0.6)}L${fmt(x)} ${fmt(base + 0.6)}`;
    }
    r.spec.a['data-mark'] = p.id;
    specs.push(r.spec);
    boxes.push(r.box);
    marks.push({ kind: 'peak', id: p.id, at, hit: union([r.box, { x: px - 2, y: py - 2, w: 4, h: 4 }])!, atoms: p.atoms });
  });
  if (leaders) specs.push({ tag: 'path', a: { d: leaders, fill: 'none', stroke: paint.ink, 'stroke-width': fmt(paint.lineWidth * 0.6), class: 'fc-ln fc-spec-leader' } });
}

function integralCurve(f: PlotFrame, d: SpectrumData | null, r: Range, y0: number, height: number): string {
  const x0 = sx(f, r.from), x1 = sx(f, r.to);
  if (!d || d.sticks) return `M${fmt(x0)} ${fmt(y0)}L${fmt(x1)} ${fmt(y0 - height)}`;
  const pts: [number, number][] = [];
  for (let i = 0; i < d.x.length; i++) if (within(r, d.x[i])) pts.push([sx(f, d.x[i]), d.y[i]]);
  if (pts.length < 2) return `M${fmt(x0)} ${fmt(y0)}L${fmt(x1)} ${fmt(y0 - height)}`;
  pts.sort((a, b) => a[0] - b[0]);
  const base = Math.min(...pts.map((p) => p[1]));
  let total = 0;
  const cum = pts.map((p) => (total += Math.max(0, p[1] - base)));
  const k = total > 0 ? height / total : 0;
  return pts.map((p, i) => `${i ? 'L' : 'M'}${fmt(p[0])} ${fmt(y0 - cum[i] * k)}`).join('');
}

function integralSpecs(inp: PlotInput, specs: NodeSpec[], boxes: Box[], marks: PlotMark[]): void {
  const { obj, data, frame: f, paint } = inp;
  const list = (obj.integrals ?? []).filter((g) => within(f.x, g.from) || within(f.x, g.to));
  if (!list.length) return;
  const maxV = Math.max(...list.map((g) => g.value ?? 1), 1e-9);
  const y0 = f.box.y + f.box.h * 0.86;
  const rowY = f.box.y + f.box.h + paint.size * 0.35 + paint.size * 2.6;
  const c = paint.integral;
  for (const g of list) {
    const h = ((g.value ?? 1) / maxV) * f.box.h * 0.42;
    const d = integralCurve(f, data, { from: g.from, to: g.to }, y0, h);
    specs.push({ tag: 'path', a: { d, fill: 'none', stroke: c, 'stroke-width': fmt(paint.lineWidth * 1.1), class: 'fc-ln fc-spec-integral', 'data-mark': g.id } });
    const a = sx(f, g.from), b = sx(f, g.to);
    const lo = Math.max(f.box.x, Math.min(a, b)), hi = Math.min(f.box.x + f.box.w, Math.max(a, b));
    const br = rowY - paint.size * 0.95;
    specs.push({ tag: 'path', a: { d: `M${fmt(lo)} ${fmt(br - paint.size * 0.25)}V${fmt(br)}H${fmt(hi)}V${fmt(br - paint.size * 0.25)}`, fill: 'none', stroke: c, 'stroke-width': fmt(paint.lineWidth * 0.8), class: 'fc-ln fc-spec-ibracket' } });
    const text = g.value === undefined ? '' : g.value >= 10 ? g.value.toFixed(1) : g.value.toFixed(2);
    const lab = label(text, [(lo + hi) / 2, rowY], paint.font, paint.size, c, 'middle', { cls: 'fc-spec-text fc-spec-ivalue' });
    if (text) {
      lab.spec.a['data-mark'] = g.id;
      specs.push(lab.spec);
      boxes.push(lab);
    }
    marks.push({ kind: 'integral', id: g.id, at: [(lo + hi) / 2, y0 - h / 2], hit: { x: lo, y: Math.min(y0 - h, br - paint.size * 0.3), w: Math.max(2, hi - lo), h: Math.max(rowY, y0) - Math.min(y0 - h, br - paint.size * 0.3) + 1 }, atoms: g.atoms });
  }
}

function multipletSpecs(inp: PlotInput, specs: NodeSpec[], boxes: Box[], marks: PlotMark[]): number {
  const { obj, frame: f, paint } = inp;
  const list = (obj.multiplets ?? []).filter((m) => within(f.x, m.shift));
  if (!list.length) return f.box.y;
  const y = f.box.y + paint.size * 1.6;
  let d = '';
  for (const m of list) {
    const a = sx(f, m.from), b = sx(f, m.to);
    const lo = Math.max(f.box.x, Math.min(a, b)), hi = Math.min(f.box.x + f.box.w, Math.max(a, b));
    d += `M${fmt(lo)} ${fmt(y + paint.size * 0.3)}V${fmt(y)}H${fmt(hi)}V${fmt(y + paint.size * 0.3)}`;
    const j = m.j?.length ? `, J = ${m.j.map((v) => v.toFixed(1)).join(', ')}` : '';
    const text = `${formatX(obj, m.shift)} (${m.kind ?? 'm'}${j})`;
    const lab = label(text, [(lo + hi) / 2, y - paint.size * 0.3], paint.font, paint.size * 0.9, paint.ink, 'middle', { cls: 'fc-spec-text fc-spec-mult' });
    lab.spec.a['data-mark'] = m.id;
    specs.push(lab.spec);
    boxes.push(lab);
    marks.push({ kind: 'multiplet', id: m.id, at: [(lo + hi) / 2, y], hit: union([lab, { x: lo, y, w: hi - lo, h: paint.size * 0.3 }])!, atoms: m.atoms });
  }
  specs.push({ tag: 'path', a: { d, fill: 'none', stroke: paint.ink, 'stroke-width': fmt(paint.lineWidth * 0.8), class: 'fc-ln fc-spec-mbracket' } });
  return y + paint.size * 0.5;
}

export function plotSpecs(inp: PlotInput): PlotOutput {
  const { frame: f, paint, data } = inp;
  const boxes: Box[] = [{ x: f.box.x - paint.lineWidth, y: f.box.y - paint.lineWidth, w: f.box.w + 2 * paint.lineWidth, h: f.box.h + 2 * paint.lineWidth }];
  const marks: PlotMark[] = [];
  const axes = axisSpecs(inp, boxes);
  const head = headerSpecs(inp, boxes);
  const traces: NodeSpec[] = [];
  const lw = fmt(paint.lineWidth * (data?.sticks ? 1.1 : 0.9));
  inp.overlays.forEach((o, i) => {
    traces.push({ tag: 'path', a: { d: o.data ? tracePath(f, o.data, overlayMap(data, o.data)) : '', fill: 'none', stroke: paint.overlay[i % paint.overlay.length], 'stroke-width': lw, 'stroke-linejoin': 'round', class: 'fc-ln fc-spec-overlay', 'data-overlay': o.obj.id } });
  });
  traces.push({ tag: 'path', a: { d: data ? tracePath(f, data) : '', fill: 'none', stroke: paint.ink, 'stroke-width': lw, 'stroke-linejoin': 'round', class: 'fc-ln fc-spec-trace' } });
  const ann: NodeSpec[] = [];
  const top = multipletSpecs(inp, ann, boxes, marks);
  integralSpecs(inp, ann, boxes, marks);
  peakSpecs(inp, ann, boxes, marks, top + paint.size * 0.2);
  msAutoLabels(inp, ann, boxes);
  const status: NodeSpec[] = [];
  if (inp.status) {
    const lab = label(inp.status, [f.box.x + f.box.w / 2, f.box.y + f.box.h / 2], paint.font, paint.size * 1.05, paint.ink, 'middle', { cls: 'fc-spec-text fc-spec-status' });
    lab.spec.a['fill-opacity'] = '0.5';
    status.push(lab.spec);
  }
  const clip: NodeSpec = { tag: 'clipPath', a: { id: inp.clipId }, kids: [{ tag: 'rect', a: { x: fmt(f.box.x), y: fmt(f.box.y - 0.5), width: fmt(f.box.w), height: fmt(f.box.h + 1) } }] };
  const specs: NodeSpec[] = [
    { tag: 'g', a: { class: 'fc-spec-axes' }, kids: [...axes, ...head] },
    clip,
    { tag: 'g', a: { class: 'fc-spec-traces', 'clip-path': `url(#${inp.clipId})` }, kids: traces },
    { tag: 'g', a: { class: 'fc-spec-ann' }, kids: ann },
    { tag: 'g', a: { class: 'fc-spec-status' }, kids: status },
  ];
  return { specs, box: union(boxes)!, marks };
}

export function pagePaint(ctx: Pick<ObjectCtx, 'style' | 'colour'>): PlotPaint {
  const font = ctx.style.caption_font;
  return { ink: ctx.colour, overlay: OVERLAY_COLOURS, integral: INTEGRAL_COLOUR, lineWidth: ctx.style.line_width, font, size: font.size * 0.72 };
}

export const wantFor = (obj: SpectrumObject, points: number): SpectrumWant => ({ from: obj.view?.x_from, to: obj.view?.x_to, points, yMode: obj.view?.y_mode ?? null });

export interface SpectrumState { data: SpectrumData | null; have: SpectrumHave | null; frame: PlotFrame; overlays: OverlayTrace[] }

export function spectrumState(doc: FormChemDocument, obj: SpectrumObject, scale: number | undefined, box: Box = obj): SpectrumState {
  const request = scale !== undefined;
  const points = pointsFor(box.w, scale ?? 1);
  const have = spectrumCache.have(doc, obj, wantFor(obj, points), request);
  const frame = frameOf(obj, have.data, box);
  const overlays: OverlayTrace[] = [];
  for (const o of overlayObjects(doc, obj)) {
    const oh = spectrumCache.have(doc, o, overlayWant(o, obj, frame, points), request);
    overlays.push({ obj: o, data: oh.data, title: spectrumTitle(o, oh.data) });
  }
  return { data: have.data, have, frame, overlays };
}

function overlayObjects(doc: FormChemDocument, obj: SpectrumObject): SpectrumObject[] {
  const out: SpectrumObject[] = [];
  for (const id of obj.overlays ?? []) {
    const o = doc.objects[id];
    if (o?.kind === 'spectrum' && o.id !== obj.id) out.push(o);
  }
  return out;
}

const overlayWant = (o: SpectrumObject, obj: SpectrumObject, frame: PlotFrame, points: number): SpectrumWant =>
  ({ from: frame.x.from, to: frame.x.to, points, yMode: o.technique === obj.technique ? frame.yMode : o.view?.y_mode ?? null });

export async function preloadSpectrum(doc: FormChemDocument, obj: SpectrumObject, scale: number, box: Box = obj): Promise<void> {
  const points = pointsFor(box.w, scale);
  const main = await spectrumCache.ready(doc, obj, wantFor(obj, points));
  const frame = frameOf(obj, main.data, box);
  await Promise.all(overlayObjects(doc, obj).map((o) => spectrumCache.ready(doc, o, overlayWant(o, obj, frame, points))));
}

function statusText(s: SpectrumState): string | null {
  if (s.data) return null;
  if (s.have?.error) return `Spectrum unavailable: ${s.have.error}`;
  return 'Loading spectrum';
}

export function spectrumPlot(doc: FormChemDocument, obj: SpectrumObject, paint: PlotPaint, scale: number | undefined, box: Box = obj, clipId = `fc-spec-clip-${obj.id}`): PlotOutput & { state: SpectrumState } {
  const state = spectrumState(doc, obj, scale, box);
  const out = plotSpecs({ obj, data: state.data, frame: state.frame, overlays: state.overlays, status: statusText(state), paint, clipId });
  return { ...out, state };
}

function spectrumView(obj: SpectrumObject, ctx: ObjectCtx): ObjectView {
  const out = spectrumPlot(ctx.doc, obj, pagePaint(ctx), ctx.scale);
  return { specs: out.specs, box: out.box };
}

function spectrumDeps(obj: SpectrumObject, doc: FormChemDocument): unknown[] {
  const deps: unknown[] = [doc.id, spectrumCache.epoch];
  if ('predicted' in obj.source) deps.push(doc.objects[obj.source.predicted.fragment]);
  for (const id of obj.overlays ?? []) deps.push(doc.objects[id]);
  return deps;
}

export function spectrumMarks(doc: FormChemDocument, obj: SpectrumObject, style: ObjectCtx['style'], colour: string): PlotMark[] {
  return spectrumPlot(doc, obj, pagePaint({ style, colour }), undefined).marks;
}

export const spectrumKind: ObjectKindDef<'spectrum'> = {
  view: spectrumView,
  deps: spectrumDeps,
  scaled: true,
  watch: (fn) => spectrumCache.subscribe(fn),
};
