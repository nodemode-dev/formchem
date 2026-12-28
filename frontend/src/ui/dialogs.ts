import { t } from '../i18n';
import { el, overlayRoot, q, setAttr, setClass, setText } from './dom';
import { icon } from './icons';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

let openCount = 0;
export const anyDialogOpen = (): boolean => openCount > 0;

const stack: Dialog[] = [];
let strayKeys = false;

function watchStrayKeys(): void {
  if (strayKeys) return;
  strayKeys = true;
  window.addEventListener('keydown', (e) => {
    const top = stack[stack.length - 1];
    if (!top || e.defaultPrevented || top.scrim.contains(document.activeElement)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); top.close(); }
    else if (e.key === 'Tab') { e.preventDefault(); top.frame.focus({ preventScroll: true }); }
  }, { capture: true });
}

export class Dialog {
  readonly scrim: HTMLElement;
  readonly frame: HTMLElement;
  readonly head: HTMLElement;
  readonly body: HTMLElement;
  readonly foot: HTMLElement;
  private readonly titleEl: HTMLElement;
  private lastFocus: HTMLElement | null = null;
  onClose: (() => void) | null = null;

  constructor(title: string, width = 440) {
    const close = t('Close');
    this.scrim = el(`<div class="fc-scrim" hidden><div class="fc-dialog" role="dialog" aria-modal="true" tabindex="-1"><div class="fc-dialog-head"><span class="fc-dialog-title"></span><button class="fc-icon-btn" type="button" data-close title="${close}" aria-label="${close}">${icon('close', 16)}</button></div><div class="fc-dialog-body"></div><div class="fc-dialog-foot"></div></div></div>`);
    this.frame = q<HTMLElement>(this.scrim, '.fc-dialog');
    this.frame.style.setProperty('--fc-dialog-w', `${width}px`);
    this.head = q(this.scrim, '.fc-dialog-head');
    this.titleEl = q(this.scrim, '.fc-dialog-title');
    this.body = q(this.scrim, '.fc-dialog-body');
    this.foot = q(this.scrim, '.fc-dialog-foot');
    this.setTitle(title);
    q(this.scrim, '[data-close]').addEventListener('click', () => this.close());
    this.scrim.addEventListener('pointerdown', (e) => { if (e.target === this.scrim) this.close(); });
    this.scrim.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.close(); return; }
      if (e.key === 'Tab') this.trap(e);
    });
    overlayRoot().appendChild(this.scrim);
  }

  get isOpen(): boolean { return !this.scrim.hidden; }

  setTitle(title: string): void {
    setText(this.titleEl, title);
    setAttr(this.frame, 'aria-label', title);
  }

  open(focus?: HTMLElement | null): void {
    if (this.isOpen) return;
    this.lastFocus = document.activeElement as HTMLElement | null;
    const root = overlayRoot();
    if (this.scrim.parentElement !== root || root.lastElementChild !== this.scrim) root.appendChild(this.scrim);
    this.scrim.hidden = false;
    openCount += 1;
    stack.push(this);
    watchStrayKeys();
    setClass(document.documentElement, 'fc-modal-open', true);
    const preferred = focus ?? this.scrim.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea, .fc-btn-primary:not(:disabled)');
    preferred?.focus({ preventScroll: true });
    if (!this.scrim.contains(document.activeElement)) this.frame.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.scrim.hidden = true;
    openCount = Math.max(0, openCount - 1);
    const at = stack.lastIndexOf(this);
    if (at >= 0) stack.splice(at, 1);
    setClass(document.documentElement, 'fc-modal-open', openCount > 0);
    this.onClose?.();
    if (this.scrim.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    if (this.lastFocus?.isConnected) this.lastFocus.focus();
  }

  button(label: string, kind: '' | 'primary' | 'ghost' | 'danger', run: () => void): HTMLButtonElement {
    const b = el<HTMLButtonElement>(`<button class="fc-btn${kind ? ` fc-btn-${kind}` : ''}" type="button"></button>`);
    b.textContent = label;
    b.addEventListener('click', run);
    this.foot.appendChild(b);
    return b;
  }

  field(label: string, control: HTMLElement): HTMLElement {
    const row = el('<label class="fc-field"><span></span></label>');
    setText(q(row, 'span'), label);
    row.appendChild(control);
    this.body.appendChild(row);
    return row;
  }

  private trap(e: KeyboardEvent): void {
    const items = Array.from(this.frame.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null || n === document.activeElement);
    if (!items.length) { e.preventDefault(); this.frame.focus(); return; }
    const first = items[0], last = items[items.length - 1];
    const at = document.activeElement;
    if (e.shiftKey && (at === first || at === this.frame || !this.frame.contains(at))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (at === last || !this.frame.contains(at))) { e.preventDefault(); first.focus(); }
  }
}

class Confirm extends Dialog {
  private readonly text = el('<p class="fc-note fc-confirm-text"></p>');
  private readonly cancel: HTMLButtonElement;
  private readonly ok: HTMLButtonElement;
  private resolve: ((v: boolean) => void) | null = null;

  constructor() {
    super(t('Confirm'), 400);
    this.body.appendChild(this.text);
    this.cancel = this.button(t('Cancel'), 'ghost', () => this.finish(false));
    this.ok = this.button(t('OK'), 'primary', () => this.finish(true));
    this.onClose = () => this.finish(false);
  }

  ask(title: string, text: string, okLabel: string, danger: boolean): Promise<boolean> {
    this.resolve?.(false);
    this.setTitle(title);
    setText(this.text, text);
    setText(this.ok, okLabel);
    setText(this.cancel, t('Cancel'));
    setClass(this.ok, 'fc-btn-danger', danger);
    setClass(this.ok, 'fc-btn-primary', !danger);
    this.open(danger ? this.cancel : this.ok);
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: boolean): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

class Prompt extends Dialog {
  private readonly input = el<HTMLInputElement>('<input class="fc-input" type="text" spellcheck="false">');
  private readonly label: HTMLElement;
  private readonly ok: HTMLButtonElement;
  private resolve: ((v: string | null) => void) | null = null;

  constructor() {
    super(t('Name'), 400);
    this.label = q(this.field(t('Name'), this.input), 'span');
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.ok = this.button(t('OK'), 'primary', () => this.finish(this.input.value.trim() || null));
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.ok.click(); } });
    this.onClose = () => this.finish(null);
  }

  ask(title: string, value: string, okLabel: string, label: string): Promise<string | null> {
    this.resolve?.(null);
    this.setTitle(title);
    setText(this.label, label);
    setText(this.ok, okLabel);
    this.input.value = value;
    this.open(this.input);
    this.input.select();
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: string | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

export type SaveChoice = 'save' | 'discard' | 'cancel';

class SaveChanges extends Dialog {
  private readonly text = el('<p class="fc-note fc-confirm-text"></p>');
  private readonly save: HTMLButtonElement;
  private resolve: ((v: SaveChoice) => void) | null = null;

  constructor() {
    super(t('Save changes?'), 440);
    this.body.appendChild(this.text);
    this.button(t("Don't Save"), 'ghost', () => this.finish('discard'));
    this.button(t('Cancel'), 'ghost', () => this.finish('cancel'));
    this.save = this.button(t('Save'), 'primary', () => this.finish('save'));
    this.onClose = () => this.finish('cancel');
  }

  ask(name: string): Promise<SaveChoice> {
    this.resolve?.('cancel');
    setText(this.text, t(`Do you want to save the changes you made to ${name}? Your changes are lost if you don't save them.`));
    this.open(this.save);
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: SaveChoice): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

export interface ChoiceButton<T extends string> { id: T; label: string; kind?: 'primary' | 'ghost' | 'danger' }

class Choose extends Dialog {
  private readonly text = el('<p class="fc-note fc-confirm-text"></p>');
  private resolve: ((v: string | null) => void) | null = null;

  constructor() {
    super('', 500);
    this.body.appendChild(this.text);
    this.onClose = () => this.finish(null);
  }

  ask(title: string, text: string, options: ChoiceButton<string>[]): Promise<string | null> {
    this.finish(null);
    this.setTitle(title);
    setText(this.text, text);
    this.foot.replaceChildren();
    const made = options.map((o) => this.button(o.label, o.kind ?? 'ghost', () => this.finish(o.id)));
    this.open(made[made.length - 1]);
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: string | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let chooseDialog: Choose | null = null;

export function askChoice<T extends string>(title: string, text: string, options: ChoiceButton<T>[]): Promise<T | null> {
  chooseDialog ??= new Choose();
  return chooseDialog.ask(title, text, options) as Promise<T | null>;
}

let confirmDialog: Confirm | null = null;
let promptDialog: Prompt | null = null;
let saveDialog: SaveChanges | null = null;

export function askSaveChanges(name: string): Promise<SaveChoice> {
  saveDialog ??= new SaveChanges();
  return saveDialog.ask(name);
}

export function confirmAction(title: string, text: string, okLabel = t('OK'), danger = false): Promise<boolean> {
  confirmDialog ??= new Confirm();
  return confirmDialog.ask(title, text, okLabel, danger);
}

export function promptName(title: string, value: string, okLabel = t('OK'), label = t('Name')): Promise<string | null> {
  promptDialog ??= new Prompt();
  return promptDialog.ask(title, value, okLabel, label);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.className = 'fc-offscreen';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

export function segSet(seg: HTMLElement, v: string): void {
  for (const b of Array.from(seg.querySelectorAll<HTMLElement>('button[data-v]'))) {
    setClass(b, 'is-on', b.dataset.v === v);
    setAttr(b, 'aria-pressed', String(b.dataset.v === v));
  }
}

export function segOn(seg: HTMLElement, fn: (v: string) => void): void {
  seg.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-v]');
    if (!b?.dataset.v || b.disabled) return;
    segSet(seg, b.dataset.v);
    fn(b.dataset.v);
  });
}

export const copyButtonHtml = (): string => `<button class="fc-btn fc-btn-sm fc-btn-ghost fc-copy" type="button" data-copy>${icon('copy', 14)}<span class="fc-copy-label">${t('Copy')}</span></button>`;

export function flashCopied(btn: HTMLElement, ok: boolean, onFail: () => void): void {
  if (!ok) { onFail(); return; }
  const label = btn.querySelector('.fc-copy-label');
  setText(label, t('Copied'));
  setClass(btn, 'is-done', true);
  window.clearTimeout(Number(btn.dataset.timer || 0));
  btn.dataset.timer = String(window.setTimeout(() => { setText(label, t('Copy')); setClass(btn, 'is-done', false); }, 1600));
}
