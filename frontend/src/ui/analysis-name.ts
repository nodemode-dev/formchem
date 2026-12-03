import type { FormChemDocument, Fragment } from '../engine/model';
import { namesApi, type NameItem, type NamesOfStructure, type NameSource } from '../engine/names-api';
import { t } from '../i18n';
import { copyButtonHtml, copyText, flashCopied } from './dialogs';
import { el, patchList, pendingClass, q, setClass, setDisabled, setHidden, setText, setTitle } from './dom';
import { confidenceLabel, engineLabel, methodLabel } from './name-dialog';
import { toast } from './toast';

const DASH = '–';
const DEBOUNCE_MS = 160;

export interface NameSection {
  readonly root: HTMLElement;
  update(doc: FormChemDocument | null, fragments: readonly Fragment[]): void;
  current(): NamesOfStructure | null;
  copyText(): string;
  destroy(): void;
}

let latest: NameSection | null = null;

export function currentNameSection(): NameSection | null {
  return latest;
}

export function nameSource(doc: FormChemDocument, frags: readonly Fragment[]): NameSource | null {
  if (!frags.length) return null;
  const fragment: Fragment = frags.length === 1 ? frags[0] : { id: 'f~names', kind: 'fragment', atoms: {}, bonds: {} };
  if (frags.length > 1) for (const f of frags) { Object.assign(fragment.atoms, f.atoms); Object.assign(fragment.bonds, f.bonds); }
  const src: NameSource = { fragment };
  if (doc.expansions && Object.keys(doc.expansions).length) src.expansions = doc.expansions;
  return src;
}

export function nameTitle(item: NameItem, r: NamesOfStructure): string {
  return `${item.text}\n${t('Method')}: ${methodLabel(item.method)} · ${engineLabel(r)}\n${confidenceLabel(item.confidence)}`;
}

const sameRefs = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export function mountAnalysisName(host: HTMLElement): NameSection {
  const root = el(`<section class="fc-apx fc-apn" aria-busy="false">
<div class="fc-apx-head"><span class="fc-apx-title"></span>${copyButtonHtml()}</div>
<ul class="fc-apn-list"></ul>
<p class="fc-apn-empty" translate="no">${DASH}</p>
<p class="fc-apx-note fc-note" hidden></p>
</section>`);
  setText(q(root, '.fc-apx-title'), t('Name'));
  const list = q(root, '.fc-apn-list');
  const empty = q(root, '.fc-apn-empty');
  const note = q(root, '.fc-apx-note');
  const copyBtn = q<HTMLButtonElement>(root, '[data-copy]');
  host.appendChild(root);

  let result: NamesOfStructure | null = null;
  let inputs: unknown[] = [];
  let timer = 0;
  let ctrl: AbortController | null = null;
  let pending: (() => void) | null = null;
  let ticket = 0;

  const settle = (): void => {
    pending?.();
    pending = null;
    root.setAttribute('aria-busy', 'false');
  };

  const showNote = (text: string, error: boolean): void => {
    setText(note, text);
    setClass(note, 'is-error', error);
    setHidden(note, !text);
  };

  const fill = (li: HTMLElement, n: NameItem): void => {
    setText(q(li, '.fc-apn-meta'), `${n.kind === 'trivial' ? t('Common name') : t('Systematic')} · ${methodLabel(n.method)}`);
    setClass(li, 'is-medium', n.confidence !== 'high');
    if (result) setTitle(li, nameTitle(n, result));
  };

  const paint = (): void => {
    const items = result?.names ?? [];
    patchList(list, items, {
      key: (n) => `${n.kind}:${n.text}`,
      create: (n) => {
        const li = el(`<li class="fc-apn-row"><span class="fc-apn-text" translate="no"></span><span class="fc-apn-meta"></span></li>`);
        setText(q(li, '.fc-apn-text'), n.text);
        fill(li, n);
        return li;
      },
      update: fill,
    });
    setHidden(list, !items.length);
    setHidden(empty, !!items.length);
    setDisabled(copyBtn, !items.length);
    showNote(items.length ? (result?.warnings.find((w) => w.code === 'round_trip')?.text ?? '') : (result?.reason ?? ''), false);
  };

  const fetchNow = (src: NameSource): void => {
    ctrl?.abort();
    const c = new AbortController();
    ctrl = c;
    const mine = ++ticket;
    pending ??= pendingClass(root, 200, 250);
    root.setAttribute('aria-busy', 'true');
    namesApi.toName(src, c.signal).then((r) => {
      if (mine !== ticket) return;
      result = r;
      paint();
      settle();
    }, (e: unknown) => {
      if (mine !== ticket || c.signal.aborted) return;
      settle();
      showNote(`${t('Names could not be computed')}: ${t(e instanceof Error ? e.message : String(e))}`, true);
    });
  };

  const text = (): string => result?.names[0]?.text ?? '';

  copyBtn.addEventListener('click', () => {
    const value = text();
    if (!value) return;
    void copyText(value).then((ok) => flashCopied(copyBtn, ok, () => toast(t('Could not copy to the clipboard'), 'error')));
  });

  paint();

  const section: NameSection = {
    root,
    update(doc, fragments) {
      const frags = fragments.filter((f) => Object.keys(f.atoms).length > 0);
      const next = [doc?.expansions, ...frags];
      if (doc && frags.length && sameRefs(next, inputs)) return;
      inputs = next;
      window.clearTimeout(timer);
      const src = doc ? nameSource(doc, frags) : null;
      if (!src) {
        ticket++;
        ctrl?.abort();
        settle();
        result = null;
        paint();
        return;
      }
      timer = window.setTimeout(() => fetchNow(src), DEBOUNCE_MS);
    },
    current: () => result,
    copyText: text,
    destroy() {
      window.clearTimeout(timer);
      ctrl?.abort();
      settle();
      root.remove();
      if (latest === section) latest = null;
    },
  };
  latest = section;
  return section;
}
