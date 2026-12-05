import type { Run, Style, TextFields } from '../../engine/model';
import { fmt, type Box } from './geom';
import { SUB_SCALE, SUB_SHIFT, SUP_SHIFT } from './label';
import { bundledFamily, cssFamily, measure } from './measure';
import type { NodeSpec, SpanSpec } from './svg';

interface Seg { t: string; run: Run; sub: boolean; sup: boolean }
interface Placed { seg: Seg; x: number; w: number; size: number }

function formulaSplit(run: Run): Seg[] {
  if (run.sub !== undefined || run.sup !== undefined) return [{ t: run.t, run, sub: !!run.sub, sup: !!run.sup }];
  const out: Seg[] = [];
  const re = /([A-Za-z)\]])([0-9]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(run.t))) {
    const cut = m.index + 1;
    if (cut > last) out.push({ t: run.t.slice(last, cut), run, sub: false, sup: false });
    out.push({ t: m[2], run, sub: true, sup: false });
    last = cut + m[2].length;
  }
  if (last < run.t.length) out.push({ t: run.t.slice(last), run, sub: false, sup: false });
  return out;
}

export interface TextView { specs: NodeSpec[]; box: Box }

function justifyGap(line: Placed[], boxW: number, widthOf: (s: Seg, t: string) => number): number {
  let breaks = 0;
  let width = 0;
  line.forEach((p, i) => {
    const text = i === line.length - 1 ? p.seg.t.replace(/ +$/, '') : p.seg.t;
    width += i === line.length - 1 ? widthOf(p.seg, text) : p.w;
    breaks += text.split(/(?<= )/).filter((w) => w.endsWith(' ')).length;
  });
  const spare = boxW - width;
  return breaks && spare > 0 ? spare / breaks : 0;
}

export function textView(obj: TextFields, style: Style, colour: string): TextView {
  const font = style.caption_font;
  const baseSize = font.size;
  const sizeOf = (s: Seg): number => (s.run.size ?? baseSize) * (s.sub || s.sup ? SUB_SCALE : 1);
  const famOf = (s: Seg): string => s.run.font ?? font.family;
  const boldOf = (s: Seg): boolean => s.run.b ?? !!font.bold;
  const italOf = (s: Seg): boolean => s.run.i ?? !!font.italic;
  const widthOf = (s: Seg, t = s.t): number => measure.width(t, sizeOf(s), famOf(s), boldOf(s), italOf(s));

  const lines: Seg[][] = [[]];
  for (const run of obj.runs ?? []) {
    const parts = run.t.split('\n');
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (!part) return;
      const r = { ...run, t: part };
      const segs = obj.formula ? formulaSplit(r) : [{ t: part, run: r, sub: !!r.sub, sup: !!r.sup }];
      lines[lines.length - 1].push(...segs);
    });
  }

  const wrapped: Placed[][] = [];
  const soft = new Set<number>();
  const maxW = obj.w && obj.w > 0 ? obj.w : Infinity;
  for (const line of lines) {
    let cur: Placed[] = [];
    let x = 0;
    for (const seg of line) {
      const words = Number.isFinite(maxW) ? seg.t.split(/(?<= )/) : [seg.t];
      for (const word of words) {
        const w = widthOf(seg, word);
        if (x + w > maxW && cur.length && word.trim()) {
          soft.add(wrapped.length);
          wrapped.push(cur);
          cur = [];
          x = 0;
        }
        const last = cur[cur.length - 1];
        if (last && last.seg.run === seg.run && last.seg.sub === seg.sub && last.seg.sup === seg.sup) {
          last.seg = { ...last.seg, t: last.seg.t + word };
          last.w += w;
        } else {
          cur.push({ seg: { ...seg, t: word }, x, w, size: sizeOf(seg) });
        }
        x += w;
      }
    }
    wrapped.push(cur);
  }

  const face = measure.face(font.family, !!font.bold, !!font.italic);
  const lineH = typeof obj.line_spacing === 'number' ? obj.line_spacing : baseSize * 1.2;
  const lineWidths = wrapped.map((l) => l.reduce((a, p) => a + p.w, 0));
  const boxW = Number.isFinite(maxW) ? maxW : Math.max(0, ...lineWidths);
  const spans: SpanSpec[] = [];
  wrapped.forEach((line, li) => {
    const lw = lineWidths[li];
    const align = obj.align ?? 'l';
    const x0 = obj.x + (align === 'c' ? (boxW - lw) / 2 : align === 'r' ? boxW - lw : 0);
    const base = obj.y + face.ascent * baseSize + li * lineH;
    const emit = (p: Placed, text: string, x: number): void => {
      const fullSize = p.seg.run.size ?? baseSize;
      const y = base + (p.seg.sub ? fullSize * SUB_SHIFT : p.seg.sup ? -fullSize * SUP_SHIFT : 0);
      const a: Record<string, string> = { x: fmt(x), y: fmt(y), 'font-size': fmt(p.size) };
      if (p.seg.run.font && bundledFamily(p.seg.run.font) !== bundledFamily(font.family)) a['font-family'] = cssFamily(p.seg.run.font);
      if (p.seg.run.b !== undefined) a['font-weight'] = p.seg.run.b ? 'bold' : 'normal';
      if (p.seg.run.i !== undefined) a['font-style'] = p.seg.run.i ? 'italic' : 'normal';
      if (p.seg.run.u) a['text-decoration'] = 'underline';
      if (p.seg.run.color) a.fill = p.seg.run.color;
      spans.push({ a, text });
    };
    const gaps = align === 'j' && soft.has(li) && Number.isFinite(maxW) ? justifyGap(line, boxW, widthOf) : 0;
    if (!gaps) {
      for (const p of line) emit(p, p.seg.t, x0 + p.x);
      return;
    }
    let shift = 0;
    for (const p of line) {
      let x = x0 + p.x + shift;
      for (const word of p.seg.t.split(/(?<= )/)) {
        if (!word) continue;
        emit(p, word, x);
        x += widthOf(p.seg, word);
        if (word.endsWith(' ')) { x += gaps; shift += gaps; }
      }
    }
  });

  const h = Math.max(1, wrapped.length) * lineH + (face.descent * baseSize - (lineH - baseSize));
  const box: Box = { x: obj.x, y: obj.y, w: boxW, h: Math.max(h, baseSize) };
  const a: Record<string, string> = { class: 'fc-text', 'font-family': cssFamily(font.family), 'font-size': fmt(baseSize), fill: colour };
  if (font.bold) a['font-weight'] = 'bold';
  if (font.italic) a['font-style'] = 'italic';
  if (obj.rot) a.transform = `rotate(${fmt(-obj.rot)} ${fmt(box.x + box.w / 2)} ${fmt(box.y + box.h / 2)})`;
  return { specs: [{ tag: 'text', a, spans }], box };
}
