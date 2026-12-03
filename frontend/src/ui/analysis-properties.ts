import { formatAnalysisText, lipinskiRules, PROPERTY_ROWS, rowMethod, rowValue, type PropertyRowDef } from '../app/analysis-text';
import { analysisApi, type Properties, type Source } from '../engine/analysis-api';
import type { IsotopePattern } from '../engine/client-api';
import type { FormChemDocument, Fragment } from '../engine/model';
import { t } from '../i18n';
import { copyButtonHtml, copyText, flashCopied } from './dialogs';
import { el, patchList, pendingClass, q, setClass, setDisabled, setHidden, setStyleVar, setText, setTitle } from './dom';
import { mountIsotopePlot } from './isotope-plot';
import { toast } from './toast';

const DASH = '–';
const DEBOUNCE_MS = 120;

export interface PropertiesSection {
  readonly root: HTMLElement;
  update(doc: FormChemDocument | null, fragments: readonly Fragment[]): void;
  current(): Properties | null;
  copyText(methods?: boolean): string;
  destroy(): void;
}

function merged(doc: FormChemDocument, frags: readonly Fragment[]): Source {
  const fragment: Fragment = frags.length === 1 ? frags[0] : { id: 'f~analysis', kind: 'fragment', atoms: {}, bonds: {} };
  if (frags.length > 1) for (const f of frags) { Object.assign(fragment.atoms, f.atoms); Object.assign(fragment.bonds, f.bonds); }
  const src: Source = { fragment };
  if (doc.expansions && Object.keys(doc.expansions).length) src.expansions = doc.expansions;
  return src;
}

const NBSP = String.fromCharCode(0xa0);
const glued = (v: string): string => v.replace(/([A-Z][a-z]?) (?=\d)/g, `$1${NBSP}`).replace(/(\d) (?=[^\s\d(][^\s,]*$)/, `$1${NBSP}`);

const PROTON = 1.007276467;

function ionMz(p: Properties, pattern: IsotopePattern | null): string {
  const m = p.values.exact_mass?.value;
  const given = p.values.charge?.value;
  const z = pattern ? pattern.charge : typeof given === 'number' ? given : 0;
  if (z) {
    const a = pattern?.adducts[0];
    if (a) return a.mz.toFixed(4);
    return typeof m === 'number' ? (m / Math.abs(z)).toFixed(4) : '';
  }
  const a = pattern?.adducts.find((x) => x.ion === '[M+H]+');
  if (a) return `${a.ion} ${a.mz.toFixed(4)}`;
  return typeof m === 'number' ? `[M+H]+ ${(m + PROTON).toFixed(4)}` : '';
}

const sameRefs = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export function mountAnalysisProperties(host: HTMLElement): PropertiesSection {
  const rows = PROPERTY_ROWS.map((d) => `<div class="fc-apx-row" data-row="${d.key}"><dt></dt><dd class="fc-apx-val" translate="no">${DASH}</dd></div>`).join('');
  const root = el(`<section class="fc-apx" aria-busy="false">
<div class="fc-apx-head"><span class="fc-apx-title"></span>${copyButtonHtml()}</div>
<dl class="fc-apx-rows">${rows}</dl>
<p class="fc-apx-note fc-note" hidden></p>
</section>`);
  setText(q(root, '.fc-apx-title'), t('Properties'));
  const note = q(root, '.fc-apx-note');
  const copyBtn = q<HTMLButtonElement>(root, '[data-copy]');
  const cells = new Map<string, { row: HTMLElement; dt: HTMLElement; dd: HTMLElement; def: PropertyRowDef }>();
  for (const def of PROPERTY_ROWS) {
    const row = q(root, `.fc-apx-row[data-row="${def.key}"]`);
    const dt = q(row, 'dt'), dd = q(row, 'dd');
    setText(dt, t(def.label));
    setStyleVar(dd, '--fc-apx-w', `${def.width}ch`);
    cells.set(def.key, { row, dt, dd, def });
  }
  const iso = mountIsotopePlot(root);
  root.insertBefore(iso.root, note);
  host.appendChild(root);

  let props: Properties | null = null;
  let pattern: IsotopePattern | null = null;
  let inputs: unknown[] = [];
  let timer = 0;
  let ctrl: AbortController | null = null;
  let pending: (() => void) | null = null;
  let ticket = 0;

  const paint = (): void => {
    for (const { row, dt, dd, def } of cells.values()) {
      const v = props ? rowValue(def, props) || (def.key === 'mz' ? ionMz(props, pattern) : '') : '';
      setText(dd, v ? glued(v) : DASH);
      const method = `${t('Method')}: ${rowMethod(def, props)}`;
      setTitle(dt, method);
      setTitle(dd, v ? `${v}\n${method}` : method);
      setClass(row, 'is-empty', !v);
      if (def.key === 'lipinski') {
        const l = props ? lipinskiRules(props) : null;
        setClass(row, 'is-pass', !!l && l.violations === 0);
        setClass(row, 'is-fail', !!l && l.violations > 0);
      }
    }
    iso.update(pattern);
    setDisabled(copyBtn, !props);
    showNotes([...new Set(props?.warnings.map((w) => w.text) ?? [])], false);
  };

  const showNotes = (texts: string[], error: boolean): void => {
    patchList(note, texts, {
      key: (s) => s,
      create: (s) => { const n = document.createElement('span'); n.className = 'fc-apx-note-item'; setText(n, s); return n; },
      update: () => undefined,
    });
    setClass(note, 'is-error', error);
    setHidden(note, !texts.length);
  };

  const settle = (): void => {
    pending?.();
    pending = null;
    root.setAttribute('aria-busy', 'false');
  };

  const fetchNow = (src: Source): void => {
    ctrl?.abort();
    const c = new AbortController();
    ctrl = c;
    const mine = ++ticket;
    pending ??= pendingClass(root, 200, 250);
    root.setAttribute('aria-busy', 'true');
    Promise.all([analysisApi.properties(src, c.signal), analysisApi.isotopePattern(src, c.signal).catch(() => null)]).then(([p, ip]) => {
      if (mine !== ticket) return;
      props = p;
      pattern = ip;
      paint();
      settle();
    }, (e: unknown) => {
      if (mine !== ticket || c.signal.aborted) return;
      settle();
      showNotes([`${t('Properties could not be computed')}: ${t(e instanceof Error ? e.message : String(e))}`], true);
    });
  };

  paint();
  copyBtn.addEventListener('click', () => {
    if (!props) return;
    void copyText(formatAnalysisText(props, { methods: false, isotopes: pattern })).then((ok) => flashCopied(copyBtn, ok, () => toast(t('Could not copy to the clipboard'), 'error')));
  });

  return {
    root,
    update(doc, fragments) {
      const frags = fragments.filter((f) => Object.keys(f.atoms).length > 0);
      const next = [doc?.expansions, ...frags];
      if (doc && frags.length && sameRefs(next, inputs)) return;
      inputs = next;
      window.clearTimeout(timer);
      if (!doc || !frags.length) {
        ticket++;
        ctrl?.abort();
        settle();
        props = null;
        pattern = null;
        paint();
        return;
      }
      const src = merged(doc, frags);
      timer = window.setTimeout(() => fetchNow(src), DEBOUNCE_MS);
    },
    current: () => props,
    copyText: (methods = false) => (props ? formatAnalysisText(props, { methods, isotopes: pattern }) : ''),
    destroy() {
      window.clearTimeout(timer);
      ctrl?.abort();
      settle();
      root.remove();
    },
  };
}
