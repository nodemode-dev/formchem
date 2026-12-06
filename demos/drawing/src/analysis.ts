import { fragmentsTouched, isEmpty } from '../../../frontend/src/canvas/selection';
import type { CanvasView } from '../../../frontend/src/canvas/view';
import { documentCounts, hillFormula, hillOrder, hillRuns, type FormulaCounts } from '../../../frontend/src/chem/formula';
import { averageMass } from '../../../frontend/src/chem/stoich';
import { isFragment, type FormChemDocument, type Fragment, type Id } from '../../../frontend/src/engine/model';
import { t } from '../../../frontend/src/i18n';
import { escapeHtml, mountOnce, q, setHidden, setHtml, setText } from '../../../frontend/src/ui/dom';
import { VERSION } from '../../../frontend/src/version';

const DASH = '–';
const ROWS: Array<[string, string]> = [
  ['scope', 'Showing'],
  ['formula', 'Formula'],
  ['mass', 'Average mass'],
  ['elemental', 'Elemental analysis'],
  ['atoms', 'Heavy atoms'],
  ['smiles', 'SMILES'],
];

export interface AnalysisValues { scope: string; formula: string; formulaHtml: string; mass: string; elemental: string; atoms: string }

function fragmentsOf(doc: FormChemDocument, ids: readonly Id[]): Fragment[] {
  const out: Fragment[] = [];
  const seen = new Set<Id>();
  const walk = (list: readonly Id[]): void => {
    for (const id of list) {
      if (seen.has(id)) continue;
      seen.add(id);
      const o = doc.objects[id];
      if (isFragment(o)) out.push(o);
      else if (o?.kind === 'group') walk(o.children);
    }
  };
  walk(ids);
  return out.filter((f) => Object.keys(f.atoms).length > 0);
}

function elemental(fc: FormulaCounts, total: number): string {
  return hillOrder(fc.counts)
    .map((el) => ({ el, w: averageMass({ [el]: fc.counts[el] }) }))
    .filter((r): r is { el: string; w: number } => r.w !== null)
    .map((r) => `${r.el} ${((r.w / total) * 100).toFixed(2)}%`)
    .join(', ');
}

export function analyse(doc: FormChemDocument, scope: readonly Id[] | null): AnalysisValues | null {
  const all = scope === null;
  const frags = fragmentsOf(doc, scope ?? doc.pages[0]?.order ?? []);
  if (!frags.length) return null;
  const counts = documentCounts(doc, frags.map((f) => f.id));
  const mass = averageMass(counts.counts);
  const heavy = Object.entries(counts.counts).filter(([el]) => el !== 'H').reduce((s, [, n]) => s + n, 0);
  return {
    scope: all ? t('The whole page') : t('The selection'),
    formula: hillFormula(counts),
    formulaHtml: hillRuns(counts).map((r) => (r.sub ? `<sub>${escapeHtml(r.t)}</sub>` : r.sup ? `<sup>${escapeHtml(r.t)}</sup>` : escapeHtml(r.t))).join(''),
    mass: mass === null ? DASH : `${mass.toFixed(2)} g/mol`,
    elemental: mass === null ? DASH : elemental(counts, mass),
    atoms: String(heavy),
  };
}

export function mountDemoAnalysis(host: HTMLElement, view: CanvasView): { refresh(): void } {
  const rows = ROWS.map(([key, label]) => `<div class="fc-ap-row" data-row="${key}"><dt>${escapeHtml(t(label))}</dt><dd class="fc-ap-val" translate="no">${DASH}</dd></div>`).join('');
  mountOnce(host, `<div class="fc-ap">
<div class="fc-ap-head"><span class="fc-ap-title">${escapeHtml(t('Analysis'))}</span></div>
<div class="fc-ap-body">
<p class="fc-ap-empty">${escapeHtml(t('Draw a structure to see its formula and mass.'))}</p>
<dl class="fc-ap-rows">${rows}</dl>
<p class="fc-demo-method">${escapeHtml(t(`Hill formula and average mass from standard atomic weights, computed in the window by chem/formula.ts and chem/stoich.ts (FormChem ${VERSION}).`))}</p>
<p class="fc-demo-method">${escapeHtml(t('SMILES, exact mass, names and properties come from the engine, which this demo does not include.'))}</p>
</div>
</div>`);
  const empty = q(host, '.fc-ap-empty');
  const list = q(host, '.fc-ap-rows');
  setText(q(host, '.fc-ap-row[data-row="smiles"] .fc-ap-val'), t('Needs the engine'));
  let queued = false;
  const refresh = (): void => {
    queued = false;
    const client = view.client;
    const sel = view.selection();
    let scope: Id[] | null = null;
    if (client && !isEmpty(sel)) {
      const ids = new Set<Id>(fragmentsTouched(sel));
      for (const id of sel.objects) if (client.doc.objects[id]) ids.add(id);
      scope = [...ids];
    }
    const v = client ? analyse(client.doc, scope) : null;
    setHidden(empty, !!v);
    list.classList.toggle('is-empty', !v);
    for (const key of ['scope', 'mass', 'elemental', 'atoms'] as const) {
      setText(q(host, `.fc-ap-row[data-row="${key}"] .fc-ap-val`), v ? v[key] : DASH);
    }
    setHtml(q(host, '.fc-ap-row[data-row="formula"] .fc-ap-val'), v ? v.formulaHtml : DASH, v ? v.formula : DASH);
  };
  const soon = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(refresh);
  };
  view.on('selection', soon);
  view.on('client', soon);
  refresh();
  return { refresh: soon };
}
