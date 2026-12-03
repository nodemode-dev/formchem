import type { IsotopePattern } from '../engine/client-api';
import { t } from '../i18n';
import { el, q, setAttr, setClass, setText } from './dom';

const NS = 'http://www.w3.org/2000/svg';
const W = 240, H = 92, TOP = 6, BASE = 70, LEFT = 6, RIGHT = 234;
const DASH = '–';
const IONS = ['[M+H]+', '[M+Na]+', '[M-H]-'] as const;

interface Stick { g: SVGGElement; line: SVGLineElement; label: SVGTextElement; tip: SVGTitleElement }

export interface IsotopePlot {
  readonly root: HTMLElement;
  update(p: IsotopePattern | null): void;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

const fx = (n: number): string => (Math.round(n * 100) / 100).toString();

export function mountIsotopePlot(host: HTMLElement): IsotopePlot {
  const root = el(`<div class="fc-iso">
<div class="fc-iso-head"><span class="fc-iso-title"></span><span class="fc-iso-mono" translate="no"></span></div>
<div class="fc-iso-frame"></div>
<dl class="fc-iso-ions">${IONS.map((i) => `<div class="fc-iso-ion" data-ion="${i}"><dt translate="no"></dt><dd translate="no">${DASH}</dd></div>`).join('')}</dl>
</div>`);
  setText(q(root, '.fc-iso-title'), t('Isotope pattern'));
  const plot = svg('svg', { class: 'fc-iso-plot', viewBox: `0 0 ${W} ${H}`, role: 'img' });
  setAttr(plot, 'aria-label', t('Isotope pattern'));
  plot.appendChild(svg('line', { class: 'fc-iso-axis', x1: String(LEFT), x2: String(RIGHT), y1: String(BASE), y2: String(BASE) }));
  const sticks = svg('g', { class: 'fc-iso-sticks' });
  plot.appendChild(sticks);
  q(root, '.fc-iso-frame').appendChild(plot);
  const ionRows = IONS.map((_, i) => q(root, `.fc-iso-ion:nth-child(${i + 1})`));
  host.appendChild(root);

  const live = new Map<string, Stick>();

  const stick = (key: string): Stick => {
    let s = live.get(key);
    if (s) return s;
    const g = svg('g', { class: 'fc-iso-stick', 'data-key': key });
    const line = svg('line', { y2: String(BASE) });
    const label = svg('text', { y: String(BASE + 13), 'text-anchor': 'middle' });
    const tip = svg('title', {});
    g.append(tip, line, label);
    sticks.appendChild(g);
    s = { g, line, label, tip };
    live.set(key, s);
    return s;
  };

  const set = (n: Element, name: string, value: string): void => { if (n.getAttribute(name) !== value) n.setAttribute(name, value); };

  return {
    root,
    update(p) {
      const peaks = p?.peaks ?? [];
      setClass(root, 'is-empty', !peaks.length);
      setText(q(root, '.fc-iso-mono'), p ? `${t('Monoisotopic')} ${p.monoisotopic.toFixed(4)}` : '');
      const keep = new Set<string>();
      if (peaks.length) {
        const lo = Math.min(...peaks.map((k) => k.mz)), hi = Math.max(...peaks.map((k) => k.mz));
        const span = Math.max(hi - lo, 4 / Math.max(1, Math.abs(p?.charge ?? 0) || 1));
        const mid = (lo + hi) / 2;
        const x0 = mid - span * 0.55, x1 = mid + span * 0.55;
        const xOf = (m: number): number => LEFT + ((m - x0) / (x1 - x0)) * (RIGHT - LEFT);
        let lastLabel = -Infinity;
        const mono = peaks[0].mz;
        for (const k of peaks) {
          const base = `M+${Math.round((k.mz - mono) * Math.max(1, Math.abs(p?.charge ?? 0)))}`;
          let key = base;
          for (let n = 1; keep.has(key); n++) key = `${base}.${n}`;
          keep.add(key);
          const s = stick(key);
          const x = fx(xOf(k.mz));
          set(s.line, 'x1', x);
          set(s.line, 'x2', x);
          set(s.line, 'y1', fx(BASE - (k.abundance / 100) * (BASE - TOP)));
          set(s.label, 'x', x);
          const labelled = k.abundance >= 5 && xOf(k.mz) - lastLabel >= 40;
          if (labelled) lastLabel = xOf(k.mz);
          setText(s.label, labelled ? k.mz.toFixed(2) : '');
          setText(s.tip, `m/z ${k.mz.toFixed(4)}  ${k.abundance.toFixed(2)}%`);
          setClass(s.g, 'is-base', k.abundance >= 99.995);
        }
      }
      for (const [key, s] of live) {
        if (keep.has(key)) continue;
        s.g.remove();
        live.delete(key);
      }
      const adducts = p?.adducts ?? [];
      ionRows.forEach((row, i) => {
        const a = adducts[i];
        setText(q(row, 'dt'), a ? a.ion : adducts.length ? '' : IONS[i]);
        setText(q(row, 'dd'), a ? a.mz.toFixed(4) : adducts.length ? '' : DASH);
        setClass(row, 'is-empty', !a);
      });
    },
  };
}
