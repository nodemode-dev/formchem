import { commands } from '../commands/registry';
import { t } from '../i18n';
import type { LiveClient, LiveStatus } from '../io/live';
import { VERSION } from '../version';
import { PRODUCT_NAME } from './brand';
import { q, setAttr, setClass, setHidden, setText } from './dom';

export interface StatusHosts {
  status: HTMLElement;
  statusHint: HTMLElement;
}

let hintNode: HTMLElement | null = null;
let formulaNode: HTMLElement | null = null;
let pinned = '';
let flashTimer: number | undefined;

function idleHint(): string {
  const keys = commands.keyLabel('command-palette');
  return keys ? t(`Press ${keys} to find a command`) : t('Find a Command from the title bar');
}

function showHint(): void {
  if (!hintNode || flashTimer !== undefined) return;
  const text = pinned || idleHint();
  setText(hintNode, text);
  setAttr(hintNode, 'title', text);
}

export function setHint(text: string): void {
  pinned = text;
  showHint();
}

export function flashHint(text: string, ms = 2400): void {
  if (!hintNode) return;
  if (flashTimer !== undefined) clearTimeout(flashTimer);
  setText(hintNode, text);
  setAttr(hintNode, 'title', text);
  flashTimer = window.setTimeout(() => { flashTimer = undefined; showHint(); }, ms);
}

export function setStatusFormula(text: string, pending = false): void {
  if (!formulaNode) return;
  setText(formulaNode, text);
  setHidden(formulaNode, !text);
  setClass(formulaNode, 'is-pending', !!text && pending);
  setAttr(formulaNode, 'title', text ? (pending ? t('Formula (the engine is still checking it)') : t('Formula')) : null);
}

export function mountStatus(h: StatusHosts, live: LiveClient): () => void {
  formulaNode = h.status.querySelector<HTMLElement>('.fc-st-formula');
  const dot = q(h.status, '.fc-st-engine .fc-st-dot');
  const text = q(h.status, '.fc-st-engine .fc-st-text');
  const engine = q(h.status, '.fc-st-engine');
  setText(q(h.status, '.fc-st-version'), `${PRODUCT_NAME} ${VERSION}`);
  hintNode = h.statusHint;
  let seen = false;
  const offStatus = live.onStatus((s: LiveStatus) => {
    if (s === 'open') seen = true;
    setClass(dot, 'is-ok', s === 'open');
    setClass(dot, 'is-warn', s !== 'open' && seen);
    const label = s === 'open' ? t('Engine ready') : seen ? t('Offline, reconnecting') : t('Connecting to the engine');
    setText(text, label);
    setAttr(engine, 'title', label);
  });
  const offChange = commands.onChange(showHint);
  showHint();
  return () => {
    offStatus();
    offChange();
    if (flashTimer !== undefined) clearTimeout(flashTimer);
    flashTimer = undefined;
    hintNode = null;
    formulaNode = null;
  };
}
