import { databaseApi, type Info } from '../../engine/database-api';
import { t } from '../../i18n';
import { VERSION } from '../../version';
import type { DbContext, DbPane } from '../database/workspace-types';
import { segOn, segSet } from '../dialogs';
import { el, q, setAttr, setChecked, setClass, setDisabled, setHidden, setText } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { BIN_METHOD, extent, FIT_METHOD, fmtNum, histogram, inPolygon, leastSquares, niceTicks, type Bins } from './plot-math';
import { count, errText, fieldOptions, fillSelect, onDatabaseChange, plotFields } from './shared';

const SVG = 'http://www.w3.org/2000/svg';
const M = { l: 64, r: 18, t: 14, b: 44 };
const KEY = 'formchem.dbPlot';
const NONE = '';

type Tool = 'rect' | 'lasso';

interface Settings { x: string; y: string; color: string; fit: boolean; tool: Tool }

function remembered(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return { x: raw.x ?? 'mw', y: raw.y ?? NONE, color: raw.color ?? NONE, fit: raw.fit === true, tool: raw.tool === 'lasso' ? 'lasso' : 'rect' };
  } catch {
    return { x: 'mw', y: NONE, color: NONE, fit: false, tool: 'rect' };
  }
}

function remember(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { return; }
}

const svg = <K extends keyof SVGElementTagNameMap>(tag: K, cls?: string): SVGElementTagNameMap[K] => {
  const n = document.createElementNS(SVG, tag);
  if (cls) n.setAttribute('class', cls);
  return n;
};

const put = (n: Element, name: string, v: string | number): void => {
  const s = typeof v === 'number' ? String(Math.round(v * 100) / 100) : v;
  if (n.getAttribute(name) !== s) n.setAttribute(name, s);
};

const shown = (n: Element, on: boolean): void => { if (n.hasAttribute('hidden') === on) n.toggleAttribute('hidden', !on); };

class Pool<T extends SVGElement> {
  private readonly items: T[] = [];
  constructor(private readonly host: SVGGElement, private readonly make: () => T) {}
  use(n: number): T[] {
    while (this.items.length < n) { const it = this.make(); this.host.appendChild(it); this.items.push(it); }
    this.items.forEach((it, i) => shown(it, i < n));
    return this.items.slice(0, n);
  }
}

export function mountPlot(host: HTMLElement, ctx: DbContext): DbPane {
  const root = el(`<div class="fc-dbf-plot" hidden>
    <div class="fc-dbf-plot-bar">
      <label class="fc-dbf-plot-pick"><span></span><select class="fc-input" data-x></select></label>
      <label class="fc-dbf-plot-pick"><span></span><select class="fc-input" data-y></select></label>
      <label class="fc-dbf-plot-pick"><span></span><select class="fc-input" data-c></select></label>
      <label class="fc-dbf-plot-fit"><input type="checkbox" data-fit>${icon('trendLine', 14)}<span></span></label>
      <div class="fc-seg fc-dbf-plot-tool" role="group"><button type="button" data-v="rect">${icon('marquee', 14)}</button><button type="button" data-v="lasso">${icon('lasso', 14)}</button></div>
      <button class="fc-btn fc-btn-sm fc-btn-primary" type="button" data-make>${icon('plus', 14)}<span></span></button>
    </div>
    <div class="fc-dbf-plot-area" tabindex="0"><div class="fc-dbf-plot-empty"></div></div>
    <div class="fc-dbf-plot-foot"><span class="fc-dbf-plot-count"></span><span class="fc-dbf-plot-method"></span><span class="fc-dbf-plot-legend"></span></div>
  </div>`);
  const xSel = q<HTMLSelectElement>(root, '[data-x]');
  const ySel = q<HTMLSelectElement>(root, '[data-y]');
  const cSel = q<HTMLSelectElement>(root, '[data-c]');
  const fit = q<HTMLInputElement>(root, '[data-fit]');
  const toolSeg = q(root, '.fc-dbf-plot-tool');
  const make = q<HTMLButtonElement>(root, '[data-make]');
  const area = q(root, '.fc-dbf-plot-area');
  const empty = q(root, '.fc-dbf-plot-empty');
  const countEl = q(root, '.fc-dbf-plot-count');
  const methodEl = q(root, '.fc-dbf-plot-method');
  const legendEl = q(root, '.fc-dbf-plot-legend');
  const picks = root.querySelectorAll('.fc-dbf-plot-pick > span');
  setText(picks[0], t('X'));
  setText(picks[1], t('Y'));
  setText(picks[2], t('Colour'));
  setText(q(root, '.fc-dbf-plot-fit > span:not(.icon)'), t('Fit line'));
  setAttr(fit.parentElement!, 'title', t('Draw the least squares line and its R squared'));
  const [bRect, bLasso] = Array.from(toolSeg.querySelectorAll<HTMLButtonElement>('button'));
  setAttr(bRect, 'title', t('Rectangle selection'));
  setAttr(bRect, 'aria-label', t('Rectangle selection'));
  setAttr(bLasso, 'title', t('Lasso selection'));
  setAttr(bLasso, 'aria-label', t('Lasso selection'));
  setText(q(make, 'span:not(.icon)'), t('Hit List from Selection'));
  setAttr(area, 'aria-label', t('Plot'));
  host.appendChild(root);

  const s = svg('svg', 'fc-dbf-plot-svg');
  const gGrid = svg('g', 'fc-dbf-plot-grid');
  const gAxes = svg('g', 'fc-dbf-plot-axes');
  const gXT = svg('g', 'fc-dbf-plot-xt');
  const gYT = svg('g', 'fc-dbf-plot-yt');
  const gBars = svg('g', 'fc-dbf-plot-bars');
  const gPts = svg('g', 'fc-dbf-plot-pts');
  const fitLine = svg('line', 'fc-dbf-plot-fitline');
  const lasso = svg('path', 'fc-dbf-plot-lasso');
  const xLabel = svg('text', 'fc-dbf-plot-label');
  const yLabel = svg('text', 'fc-dbf-plot-label');
  const axisX = svg('line', 'fc-dbf-plot-axis');
  const axisY = svg('line', 'fc-dbf-plot-axis');
  gAxes.append(axisX, axisY, xLabel, yLabel);
  s.append(gGrid, gBars, gPts, fitLine, gAxes, gXT, gYT, lasso);
  area.appendChild(s);
  const gridX = new Pool(gGrid, () => svg('line', 'fc-dbf-plot-gridline'));
  const gridY = new Pool(gGrid, () => svg('line', 'fc-dbf-plot-gridline'));
  const xTicks = new Pool(gXT, () => svg('text', 'fc-dbf-plot-tick'));
  const yTicks = new Pool(gYT, () => svg('text', 'fc-dbf-plot-tick'));
  const bars = new Pool(gBars, () => svg('rect', 'fc-dbf-plot-col'));
  const dots = new Map<string, SVGCircleElement>();
  const fills = new WeakMap<SVGCircleElement, string>();

  let info: Info | null = null;
  let st = remembered();
  let visible = false;
  let uids: string[] = [];
  let xs: number[] = [];
  let ys: number[] = [];
  let colors = new Map<string, number>();
  let bins: Bins | null = null;
  let selected = new Set<string>();
  let w = 0, h = 0;
  let sx = (v: number): number => v, sy = (v: number): number => v;
  let seq = 0;
  let stale = true;
  let timer = 0;

  const fields = (): void => {
    const list = fieldOptions(plotFields(info));
    fillSelect(xSel, list, false);
    fillSelect(ySel, [{ value: NONE, label: t('None (histogram)') }, ...list], false);
    fillSelect(cSel, [{ value: NONE, label: t('None') }, ...list], false);
    xSel.value = list.some((o) => o.value === st.x) ? st.x : list[0]?.value ?? 'mw';
    ySel.value = list.some((o) => o.value === st.y) ? st.y : NONE;
    cSel.value = list.some((o) => o.value === st.color) ? st.color : NONE;
    st = { ...st, x: xSel.value, y: ySel.value, color: cSel.value };
  };
  const isDate = (name: string): boolean => name === 'created' || name === 'modified' || info?.fields.find((f) => f.name === name)?.type === 'datetime';
  const tickText = (name: string, v: number): string => (isDate(name) ? new Date(v * 1000).toLocaleDateString() : fmtNum(v));

  const syncBar = (): void => {
    const scatter = st.y !== NONE;
    setChecked(fit, st.fit);
    setDisabled(fit, !scatter);
    setDisabled(cSel, !scatter);
    segSet(toolSeg, st.tool);
    setDisabled(make, !selected.size || !info);
    setText(q(make, 'span:not(.icon)'), selected.size ? t(`Hit List from ${count(selected.size)} Selected`) : t('Hit List from Selection'));
  };

  const load = async (): Promise<void> => {
    const db = info?.db;
    const mine = ++seq;
    stale = false;
    if (!db || !st.x) { uids = []; xs = []; ys = []; draw(); return; }
    setClass(root, 'is-loading', true);
    try {
      const hl = ctx.hitlist() ?? undefined;
      const scatter = st.y !== NONE;
      const [main, col] = await Promise.all([
        databaseApi.plot(db, st.x, scatter ? st.y : undefined, hl),
        scatter && st.color ? databaseApi.plot(db, st.color, undefined, hl) : Promise.resolve(null),
      ]);
      if (mine !== seq) return;
      const u: string[] = [], a: number[] = [], b: number[] = [];
      for (const p of main.points) {
        const x = p[1], y = scatter ? (p as [string, number | null, number | null])[2] : 0;
        if (x === null || x === undefined || !Number.isFinite(x) || (scatter && (y === null || y === undefined || !Number.isFinite(y)))) continue;
        u.push(p[0]);
        a.push(x);
        b.push(y as number);
      }
      uids = u; xs = a; ys = b;
      colors = new Map();
      if (col) for (const p of col.points) if (typeof p[1] === 'number' && Number.isFinite(p[1])) colors.set(p[0], p[1]);
      const keep = new Set(uids);
      selected = new Set([...selected].filter((x) => keep.has(x)));
      setText(xLabel, main.x_label || st.x);
      setText(yLabel, scatter ? main.y_label || st.y : t('Count'));
      draw();
    } catch (e) {
      if (mine === seq) { uids = []; xs = []; ys = []; draw(); toast(t(`Could not read the plot: ${errText(e)}`), 'error'); }
    } finally {
      if (mine === seq) setClass(root, 'is-loading', false);
    }
  };
  const soon = (): void => {
    if (!visible) { stale = true; return; }
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void load(), 150);
  };

  const axes = (xr: [number, number], yr: [number, number], xName: string, yName: string | null): void => {
    const x0 = M.l, x1 = w - M.r, y0 = h - M.b, y1 = M.t;
    sx = (v) => x0 + ((v - xr[0]) / (xr[1] - xr[0] || 1)) * (x1 - x0);
    sy = (v) => y0 - ((v - yr[0]) / (yr[1] - yr[0] || 1)) * (y0 - y1);
    put(axisX, 'x1', x0); put(axisX, 'x2', x1); put(axisX, 'y1', y0); put(axisX, 'y2', y0);
    put(axisY, 'x1', x0); put(axisY, 'x2', x0); put(axisY, 'y1', y0); put(axisY, 'y2', y1);
    const tx = niceTicks(xr[0], xr[1], Math.max(2, Math.floor((x1 - x0) / 90)));
    const ty = niceTicks(yr[0], yr[1], Math.max(2, Math.floor((y0 - y1) / 50)));
    xTicks.use(tx.length).forEach((n, i) => { put(n, 'x', sx(tx[i])); put(n, 'y', y0 + 16); put(n, 'text-anchor', 'middle'); setText(n, tickText(xName, tx[i])); });
    yTicks.use(ty.length).forEach((n, i) => { put(n, 'x', x0 - 6); put(n, 'y', sy(ty[i]) + 4); put(n, 'text-anchor', 'end'); setText(n, yName ? tickText(yName, ty[i]) : fmtNum(ty[i])); });
    gridX.use(tx.length).forEach((n, i) => { put(n, 'x1', sx(tx[i])); put(n, 'x2', sx(tx[i])); put(n, 'y1', y0); put(n, 'y2', y1); });
    gridY.use(ty.length).forEach((n, i) => { put(n, 'x1', x0); put(n, 'x2', x1); put(n, 'y1', sy(ty[i])); put(n, 'y2', sy(ty[i])); });
    put(xLabel, 'x', (x0 + x1) / 2); put(xLabel, 'y', h - 8); put(xLabel, 'text-anchor', 'middle');
    put(yLabel, 'transform', `translate(14 ${(y0 + y1) / 2}) rotate(-90)`); put(yLabel, 'text-anchor', 'middle');
  };

  const draw = (): void => {
    if (!w || !h) return;
    put(s, 'viewBox', `0 0 ${w} ${h}`);
    put(s, 'width', w);
    put(s, 'height', h);
    const scatter = st.y !== NONE;
    const n = uids.length;
    setHidden(empty, n > 0);
    setText(empty, !info ? '' : t('No values to plot. Pick fields that have numbers, or a hit list with records.'));
    setClass(root, 'is-histogram', !scatter);
    if (scatter) {
      bars.use(0);
      bins = null;
      axes(extent(xs), extent(ys), st.x, st.y);
      let cLo = Infinity, cHi = -Infinity;
      for (const v of colors.values()) { if (v < cLo) cLo = v; if (v > cHi) cHi = v; }
      const seen = new Set<string>();
      for (let i = 0; i < n; i++) {
        const uid = uids[i];
        seen.add(uid);
        let c = dots.get(uid);
        if (!c) { c = svg('circle', 'fc-dbf-plot-pt'); c.dataset.uid = uid; put(c, 'r', 3.2); gPts.appendChild(c); dots.set(uid, c); }
        put(c, 'cx', sx(xs[i]));
        put(c, 'cy', sy(ys[i]));
        const cv = colors.get(uid);
        const pct = cv === undefined || cHi === cLo ? null : Math.round(((cv - cLo) / (cHi - cLo)) * 100);
        const fill = pct === null ? '' : `color-mix(in srgb, var(--fc-dbf-hot) ${pct}%, var(--fc-dbf-cold))`;
        if (fills.get(c) !== fill) { fills.set(c, fill); c.style.fill = fill; }
        if (c.classList.contains('is-selected') !== selected.has(uid)) c.classList.toggle('is-selected', selected.has(uid));
      }
      for (const [uid, c] of dots) if (!seen.has(uid)) { c.remove(); dots.delete(uid); }
      const f = st.fit ? leastSquares(xs, ys) : null;
      shown(fitLine, !!f);
      if (f) {
        const [a, b] = extent(xs, 0);
        put(fitLine, 'x1', sx(a)); put(fitLine, 'y1', sy(f.slope * a + f.intercept));
        put(fitLine, 'x2', sx(b)); put(fitLine, 'y2', sy(f.slope * b + f.intercept));
      }
      setText(methodEl, f ? t(`y = ${fmtNum(f.slope)} x + ${fmtNum(f.intercept)}, R squared ${f.r2.toFixed(3)} over ${f.n} points (${FIT_METHOD}; FormChem ${VERSION} plot)`) : '');
      setText(legendEl, st.color && Number.isFinite(cLo) ? t(`Colour by ${cSel.selectedOptions[0]?.text ?? st.color}: ${fmtNum(cLo)} to ${fmtNum(cHi)}`) : '');
    } else {
      for (const c of dots.values()) c.remove();
      dots.clear();
      shown(fitLine, false);
      bins = histogram(xs);
      const top = Math.max(1, ...bins.counts);
      const k = bins.counts.length;
      axes(k ? [bins.lo, bins.lo + bins.width * k] : [0, 1], [0, top * 1.05], st.x, null);
      const b0 = bins;
      bars.use(k).forEach((r, i) => {
        const xa = sx(b0.lo + b0.width * i), xb = sx(b0.lo + b0.width * (i + 1));
        put(r, 'x', xa + 0.5); put(r, 'width', Math.max(0.5, xb - xa - 1));
        put(r, 'y', sy(b0.counts[i])); put(r, 'height', Math.max(0, sy(0) - sy(b0.counts[i])));
        r.dataset.bin = String(i);
        const on = b0.members[i].length > 0 && b0.members[i].every((m) => selected.has(uids[m]));
        if (r.classList.contains('is-selected') !== on) r.classList.toggle('is-selected', on);
        put(r, 'aria-label', t(`${b0.counts[i]} records from ${fmtNum(b0.lo + b0.width * i)} to ${fmtNum(b0.lo + b0.width * (i + 1))}`));
      });
      setText(methodEl, k ? t(`${n} values in ${k} bins ${fmtNum(b0.width)} wide (${BIN_METHOD}; FormChem ${VERSION} plot)`) : '');
      setText(legendEl, '');
    }
    setText(countEl, selected.size ? t(`${count(n)} points, ${count(selected.size)} selected`) : t(`${count(n)} points`));
    syncBar();
  };

  const select = (next: Set<string>, add: boolean): void => {
    const was = selected;
    selected = add ? new Set([...selected, ...next]) : next;
    if (st.y === NONE) { draw(); return; }
    for (const uid of was) if (!selected.has(uid)) dots.get(uid)?.classList.remove('is-selected');
    for (const uid of selected) if (!was.has(uid)) dots.get(uid)?.classList.add('is-selected');
    setText(countEl, selected.size ? t(`${count(uids.length)} points, ${count(selected.size)} selected`) : t(`${count(uids.length)} points`));
    syncBar();
  };

  let drag: { pts: Array<[number, number]>; add: boolean; id: number; uid?: string } | null = null;
  const local = (e: PointerEvent): [number, number] => {
    const r = s.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const shape = (): void => {
    if (!drag) { put(lasso, 'd', ''); return; }
    const p = drag.pts;
    if (st.tool === 'rect') {
      const [a, b] = [p[0], p[p.length - 1]];
      put(lasso, 'd', `M${a[0]} ${a[1]}H${b[0]}V${b[1]}H${a[0]}Z`);
    } else put(lasso, 'd', `M${p.map((x) => `${x[0]} ${x[1]}`).join('L')}Z`);
  };
  const hits = (): Set<string> => {
    const out = new Set<string>();
    if (!drag) return out;
    const p = drag.pts;
    const poly: Array<[number, number]> = st.tool === 'rect'
      ? (() => { const [a, b] = [p[0], p[p.length - 1]]; return [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]] as Array<[number, number]>; })()
      : p;
    if (st.y !== NONE) {
      for (let i = 0; i < uids.length; i++) if (inPolygon(sx(xs[i]), sy(ys[i]), poly)) out.add(uids[i]);
    } else if (bins) {
      const b0 = bins;
      b0.counts.forEach((c, i) => {
        if (!c) return;
        const cx = (sx(b0.lo + b0.width * i) + sx(b0.lo + b0.width * (i + 1))) / 2;
        const ys0 = sy(0), ys1 = sy(c);
        let inside = false;
        for (let y = ys1; y <= ys0 && !inside; y += Math.max(2, (ys0 - ys1) / 8)) inside = inPolygon(cx, y, poly);
        if (inside) for (const m of b0.members[i]) out.add(uids[m]);
      });
    }
    return out;
  };

  s.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !uids.length) return;
    area.focus({ preventScroll: true });
    const target = e.target as Element;
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    const uid = (target as SVGElement).dataset?.uid;
    s.setPointerCapture(e.pointerId);
    drag = { pts: [local(e)], add, id: e.pointerId, uid };
    shape();
  });
  s.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = local(e);
    if (st.tool === 'rect') drag.pts = [drag.pts[0], p];
    else {
      const last = drag.pts[drag.pts.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 3) drag.pts.push(p);
    }
    shape();
  });
  const finish = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return;
    const small = drag.pts.length < 2 || (st.tool === 'rect' && Math.hypot(drag.pts[1][0] - drag.pts[0][0], drag.pts[1][1] - drag.pts[0][1]) < 3);
    if (small && drag.uid) {
      const next = new Set(selected);
      if (drag.add && next.has(drag.uid)) next.delete(drag.uid); else next.add(drag.uid);
      select(drag.add ? next : new Set([drag.uid]), false);
    } else if (small && !drag.add && st.y === NONE && bins) {
      const bin = (e.target as SVGElement).dataset?.bin;
      select(bin !== undefined ? new Set(bins.members[Number(bin)].map((m) => uids[m])) : new Set(), false);
    } else if (small) {
      if (!drag.add) select(new Set(), false);
    } else select(hits(), drag.add);
    drag = null;
    shape();
  };
  s.addEventListener('pointerup', finish);
  s.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) { drag = null; shape(); } });

  area.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && selected.size) { e.preventDefault(); e.stopPropagation(); select(new Set(), false); }
    else if (e.key === 'Enter' && selected.size) { e.preventDefault(); make.click(); }
    else if ((e.key === 'a' || e.key === 'A') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); select(new Set(uids), false); }
  });

  make.addEventListener('click', () => {
    const db = info?.db;
    if (!db || !selected.size) return;
    const picked = uids.filter((u) => selected.has(u));
    setDisabled(make, true);
    void databaseApi.fromSelection(db, picked, t(`Plot selection of ${picked.length.toLocaleString()}`)).then((hl) => {
      toast(t(`Made the hit list "${hl.name}" with ${count(hl.count)} records`));
      selected = new Set();
      ctx.showHitlist(hl.id);
    }, (e: unknown) => toast(t(`Could not make the hit list: ${errText(e)}`), 'error')).finally(() => syncBar());
  });

  const changed = (): void => {
    st = { ...st, x: xSel.value, y: ySel.value, color: cSel.value, fit: fit.checked };
    remember(st);
    syncBar();
  };
  xSel.addEventListener('change', () => { changed(); selected = new Set(); soon(); });
  ySel.addEventListener('change', () => { changed(); soon(); });
  cSel.addEventListener('change', () => { changed(); soon(); });
  fit.addEventListener('change', () => { changed(); draw(); });
  segOn(toolSeg, (v) => { st = { ...st, tool: v as Tool }; remember(st); });

  const ro = new ResizeObserver(() => {
    const r = area.getBoundingClientRect();
    const nw = Math.floor(r.width), nh = Math.floor(r.height);
    if (nw === w && nh === h) return;
    w = nw; h = nh;
    draw();
  });
  ro.observe(area);

  const off = onDatabaseChange(() => info?.db ?? null, ['records', 'fields'], (m) => {
    if (m.change === 'fields') fields();
    soon();
  });

  fields();
  syncBar();

  return {
    show: () => {
      visible = true;
      setHidden(root, false);
      if (stale) { window.clearTimeout(timer); void load(); }
    },
    hide: () => { visible = false; setHidden(root, true); },
    setDb: (next) => {
      const other = next?.db !== info?.db;
      info = next;
      fields();
      if (other) { selected = new Set(); uids = []; xs = []; ys = []; draw(); }
      soon();
    },
    setHitlist: () => { selected = new Set(); soon(); },
    dispose: () => { off(); ro.disconnect(); window.clearTimeout(timer); root.remove(); },
  };
}
