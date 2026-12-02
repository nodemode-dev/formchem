import type { Font } from '../../engine/model';

export interface FaceMetrics { cap: number; ascent: number; descent: number }

const FAMILY_MAP: Readonly<Record<string, string>> = {
  arial: 'Arimo',
  helvetica: 'Arimo',
  'helvetica neue': 'Arimo',
  arimo: 'Arimo',
  times: 'Tinos',
  'times new roman': 'Tinos',
  tinos: 'Tinos',
};

const SERIF = new Set(['Tinos']);

export function bundledFamily(family: string): string {
  return FAMILY_MAP[family.trim().toLowerCase()] ?? family;
}

export function cssFamily(family: string): string {
  const f = bundledFamily(family);
  return SERIF.has(f)
    ? `"${f}", "Times New Roman", Times, serif`
    : `"${f}", Arimo, Arial, Helvetica, sans-serif`;
}

const FALLBACK: Readonly<Record<string, FaceMetrics>> = {
  Arimo: { cap: 0.716, ascent: 0.905, descent: 0.212 },
  Tinos: { cap: 0.662, ascent: 0.891, descent: 0.216 },
};

const REF = 100;

export class TextMeasure {
  private ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
  private widths = new Map<string, number>();
  private metrics = new Map<string, FaceMetrics>();
  epoch = 0;

  private context(): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null {
    if (this.ctx) return this.ctx;
    if (typeof OffscreenCanvas !== 'undefined') this.ctx = new OffscreenCanvas(4, 4).getContext('2d');
    else if (typeof document !== 'undefined') this.ctx = document.createElement('canvas').getContext('2d');
    return this.ctx;
  }

  private faceKey(family: string, bold: boolean, italic: boolean): string {
    return `${bundledFamily(family)}|${bold ? 'b' : ''}${italic ? 'i' : ''}`;
  }

  private setFont(family: string, bold: boolean, italic: boolean): boolean {
    const ctx = this.context();
    if (!ctx) return false;
    ctx.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${REF}px ${cssFamily(family)}`;
    return true;
  }

  width(text: string, size: number, family: string, bold = false, italic = false): number {
    if (!text) return 0;
    const face = this.faceKey(family, bold, italic);
    const key = `${face}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      w = this.setFont(family, bold, italic) ? this.ctx!.measureText(text).width / REF : text.length * 0.6;
      this.widths.set(key, w);
    }
    return w * size;
  }

  fontWidth(text: string, font: Font, size = font.size): number {
    return this.width(text, size, font.family, !!font.bold, !!font.italic);
  }

  face(family: string, bold = false, italic = false): FaceMetrics {
    const face = this.faceKey(family, bold, italic);
    let m = this.metrics.get(face);
    if (m) return m;
    const base = FALLBACK[bundledFamily(family)] ?? FALLBACK.Arimo;
    m = base;
    if (this.setFont(family, bold, italic)) {
      const t = this.ctx!.measureText('H');
      const cap = t.actualBoundingBoxAscent / REF;
      const asc = t.fontBoundingBoxAscent / REF;
      const desc = t.fontBoundingBoxDescent / REF;
      if (cap > 0.3 && cap < 1) m = { cap, ascent: asc > 0.5 ? asc : base.ascent, descent: desc > 0 ? desc : base.descent };
    }
    this.metrics.set(face, m);
    return m;
  }

  reset(): void {
    this.widths.clear();
    this.metrics.clear();
    this.epoch++;
  }
}

export const measure = new TextMeasure();
