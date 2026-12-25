import type { Point, Run } from '../engine/model';
import { t } from '../i18n';
import { EMPHASIS_RED } from '../ui/colour-picker';
import { el, overlayRoot, setClass } from '../ui/dom';

export interface TextEditorHost {
  toClient(p: Point): { x: number; y: number };
  zoom(): number;
  fontSize(): number;
  fontFamily(): string;
  onViewport(fn: () => void): () => void;
  restoreFocus(): void;
}

export interface TextEditOptions {
  anchor?: 'centre' | 'start';
  multiline?: boolean;
  label?: string;
}

interface Session {
  at: Point;
  done: (text: string | null) => void;
  opts: TextEditOptions;
  rich?: (runs: Run[] | null) => void;
}

type Flags = Omit<Run, 't'>;

const FLAG_TAGS: Readonly<Record<string, keyof Flags>> = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', SUB: 'sub', SUP: 'sup' };
const BLOCKS = new Set(['DIV', 'P']);

const escapeText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string): string => escapeText(s).replace(/"/g, '&quot;');

export function runsToHtml(runs: readonly Run[]): string {
  let out = '';
  for (const r of runs) {
    let html = r.t.split('\n').map(escapeText).join('<br>');
    if (r.sub) html = `<sub>${html}</sub>`;
    if (r.sup) html = `<sup>${html}</sup>`;
    if (r.sub === false && !r.sup) html = `<span data-normal="1">${html}</span>`;
    if (r.u) html = `<u>${html}</u>`;
    if (r.i) html = `<i>${html}</i>`;
    if (r.b) html = `<b>${html}</b>`;
    const attrs: string[] = [];
    if (r.color) attrs.push(`style="color:${escapeAttr(r.color)}" data-color="${escapeAttr(r.color)}"`);
    if (r.font) attrs.push(`data-font="${escapeAttr(r.font)}"`);
    if (r.size !== undefined) attrs.push(`data-size="${r.size}"`);
    out += attrs.length ? `<span ${attrs.join(' ')}>${html}</span>` : html;
  }
  return out;
}

const sameFlags = (a: Flags, b: Flags): boolean =>
  !!a.b === !!b.b && !!a.i === !!b.i && !!a.u === !!b.u && a.sub === b.sub && !!a.sup === !!b.sup && a.color === b.color && a.font === b.font && a.size === b.size;

function cleanFlags(f: Flags): Flags {
  const out: Flags = {};
  if (f.b) out.b = true;
  if (f.i) out.i = true;
  if (f.u) out.u = true;
  if (f.sub) out.sub = true;
  else if (f.sup) out.sup = true;
  else if (f.sub === false && f.sup === false) out.sub = false;
  if (f.color) out.color = f.color;
  if (f.font) out.font = f.font;
  if (f.size !== undefined) out.size = f.size;
  return out;
}

export function htmlToRuns(root: Node): Run[] {
  const runs: Run[] = [];
  const push = (text: string, f: Flags): void => {
    if (!text) return;
    const last = runs[runs.length - 1];
    const flags = cleanFlags(f);
    if (last && sameFlags(last, flags)) last.t += text;
    else runs.push({ t: text, ...flags });
  };
  let started = false;
  const walk = (node: Node, f: Flags): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.nodeValue ?? '').replace(/ /g, ' ');
      if (text) started = true;
      push(text, f);
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.tagName === 'BR') { push('\n', f); started = true; return; }
    const next: Flags = { ...f };
    const flag = FLAG_TAGS[node.tagName];
    if (flag === 'sub') { next.sub = true; next.sup = false; } else if (flag === 'sup') { next.sup = true; next.sub = false; } else if (flag) next[flag] = true as never;
    const weight = node.style.fontWeight;
    if (weight === 'bold' || Number(weight) >= 600) next.b = true;
    if (node.style.fontStyle === 'italic') next.i = true;
    if (node.style.textDecorationLine.includes('underline') || node.style.textDecoration.includes('underline')) next.u = true;
    if (node.style.verticalAlign === 'sub') next.sub = true;
    if (node.style.verticalAlign === 'super') next.sup = true;
    if (node.dataset.normal) { next.sub = false; next.sup = false; }
    if (node.dataset.color) next.color = node.dataset.color;
    else if (node.dataset.color === '') delete next.color;
    if (node.dataset.font) next.font = node.dataset.font;
    if (node.dataset.size && Number.isFinite(Number(node.dataset.size))) next.size = Number(node.dataset.size);
    const block = BLOCKS.has(node.tagName);
    if (block && started && !(runs[runs.length - 1]?.t.endsWith('\n'))) push('\n', f);
    for (const c of Array.from(node.childNodes)) walk(c, next);
  };
  for (const c of Array.from(root.childNodes)) walk(c, {});
  const last = runs[runs.length - 1];
  if (last && last.t.endsWith('\n')) {
    last.t = last.t.replace(/\n+$/, '');
    if (!last.t) runs.pop();
  }
  return runs;
}

export const SYMBOLS = 'αβγδεηθκλμνπρστφχψωΔΣΩ°±×→↑↓•·‡≡′″½';

const FORMAT_KEYS: ReadonlyArray<{ test: (e: KeyboardEvent) => boolean; cmd: string }> = [
  { test: (e) => !e.shiftKey && (e.key === '-' || e.code === 'Minus'), cmd: 'subscript' },
  { test: (e) => e.shiftKey && (e.key === '+' || e.key === '=' || e.code === 'Equal'), cmd: 'superscript' },
  { test: (e) => !e.shiftKey && (e.key === '0' || e.code === 'Digit0'), cmd: 'removeFormat' },
  { test: (e) => !e.shiftKey && e.key.toLowerCase() === 'b', cmd: 'bold' },
  { test: (e) => !e.shiftKey && e.key.toLowerCase() === 'i', cmd: 'italic' },
  { test: (e) => !e.shiftKey && e.key.toLowerCase() === 'u', cmd: 'underline' },
];

export class TextEditor {
  readonly node: HTMLDivElement;
  private session: Session | null = null;
  private offView: (() => void) | null = null;
  private lastLeft = '';
  private lastTop = '';
  private lastSize = '';
  private readonly plainMode: string;
  private readonly symbols: HTMLDivElement;

  constructor(private readonly host: TextEditorHost) {
    this.node = el<HTMLDivElement>('<div class="fc-text-edit" role="textbox" spellcheck="false" autocapitalize="off" autocomplete="off" translate="no" hidden></div>');
    try { this.node.contentEditable = 'plaintext-only'; } catch { this.node.contentEditable = 'true'; }
    this.plainMode = this.node.contentEditable;
    this.node.addEventListener('keydown', (e) => this.onKey(e));
    this.node.addEventListener('blur', () => { if (this.session) this.finish(true); });
    this.node.addEventListener('paste', (e) => {
      const text = e.clipboardData?.getData('text/plain');
      if (text === undefined) return;
      e.preventDefault();
      document.execCommand('insertText', false, this.session?.opts.multiline ? text : text.replace(/\s*\n\s*/g, ' '));
    });
    for (const ev of ['pointerdown', 'wheel', 'contextmenu'] as const) this.node.addEventListener(ev, (e) => e.stopPropagation());
    overlayRoot().appendChild(this.node);
    this.symbols = el<HTMLDivElement>(`<div class="fc-seg fc-text-symbols" role="toolbar" aria-label="${t('Insert a character')}" hidden>${[...SYMBOLS].map((ch) => `<button type="button" tabindex="-1" data-ch="${ch}" aria-label="${ch}">${ch}</button>`).join('')}</div>`);
    this.symbols.style.position = 'fixed';
    this.symbols.style.zIndex = 'var(--z-raised)';
    this.symbols.style.transform = 'translate(0, -100%)';
    this.symbols.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
    this.symbols.appendChild(el(`<button type="button" tabindex="-1" data-colour="${EMPHASIS_RED}" title="${t('Emphasis red for the selected characters')}" aria-label="${t('Emphasis red for the selected characters')}"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect x="1" y="1" width="10" height="10" rx="2" fill="${EMPHASIS_RED}"/></svg></button>`));
    this.symbols.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const colour = target.closest<HTMLElement>('[data-colour]')?.dataset.colour;
      if (colour && this.session?.rich) { this.colourSelection(colour); return; }
      const ch = target.closest<HTMLElement>('[data-ch]')?.dataset.ch;
      if (ch && this.session?.rich) document.execCommand('insertText', false, ch);
    });
    overlayRoot().appendChild(this.symbols);
  }

  get isOpen(): boolean { return !!this.session; }

  get at(): Point | null { return this.session?.at ?? null; }

  openRuns(at: Point, runs: readonly Run[], done: (runs: Run[] | null) => void, opts: TextEditOptions = {}): void {
    this.open(at, '', () => undefined, { multiline: true, anchor: 'start', ...opts, label: opts.label ?? t('Edit text: Ctrl or Cmd with minus for subscript, with Shift and plus for superscript, with 0 for normal') }, runs, done);
  }

  open(at: Point, initial: string, done: (text: string | null) => void, opts: TextEditOptions = {}, runs?: readonly Run[], rich?: (runs: Run[] | null) => void): void {
    if (this.session) this.finish(true);
    this.session = { at, done, opts, rich };
    const mode = rich ? 'true' : this.plainMode;
    if (this.node.contentEditable !== mode) this.node.contentEditable = mode;
    if (rich) this.node.innerHTML = runsToHtml(runs ?? []);
    else this.node.textContent = initial;
    this.node.setAttribute('aria-label', opts.label ?? t('Edit text'));
    this.node.setAttribute('aria-multiline', opts.multiline ? 'true' : 'false');
    setClass(this.node, 'is-centre', (opts.anchor ?? 'centre') === 'centre');
    setClass(this.node, 'is-multiline', !!opts.multiline);
    this.node.style.fontFamily = `'${this.host.fontFamily()}', Arimo, Arial, sans-serif`;
    this.place();
    this.offView = this.host.onViewport(() => this.place());
    this.node.hidden = false;
    if (this.symbols.hidden !== !rich) this.symbols.hidden = !rich;
    this.node.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(this.node);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  commit(): void { if (this.session) this.finish(true); }

  cancel(): void { if (this.session) this.finish(false); }

  place(): void {
    const s = this.session;
    if (!s) return;
    const p = this.host.toClient(s.at);
    const left = `${Math.round(p.x)}px`, top = `${Math.round(p.y)}px`;
    const size = `${Math.max(8, this.host.fontSize() * this.host.zoom()).toFixed(2)}px`;
    if (left !== this.lastLeft) this.node.style.left = this.lastLeft = left;
    if (top !== this.lastTop) this.node.style.top = this.lastTop = top;
    if (size !== this.lastSize) this.node.style.fontSize = this.lastSize = size;
    if (s.rich) {
      const symTop = `${Math.round(p.y) - 4}px`;
      if (this.symbols.style.left !== left) this.symbols.style.left = left;
      if (this.symbols.style.top !== symTop) this.symbols.style.top = symTop;
    }
  }

  private onKey(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.isComposing) return;
    if (this.session?.rich && (e.ctrlKey || e.metaKey) && !e.altKey) {
      const hit = FORMAT_KEYS.find((k) => k.test(e));
      if (hit) {
        e.preventDefault();
        this.format(hit.cmd);
        return;
      }
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      this.finish(false);
    } else if (e.key === 'Enter' && !(e.shiftKey && this.session?.opts.multiline)) {
      e.preventDefault();
      this.finish(true);
    }
  }

  private finish(keep: boolean): void {
    const s = this.session;
    if (!s) return;
    this.session = null;
    this.offView?.();
    this.offView = null;
    const text = (this.node.innerText ?? this.node.textContent ?? '').replace(/ /g, ' ').replace(/\n$/, '');
    const runs = s.rich && keep ? htmlToRuns(this.node) : null;
    const hadFocus = document.activeElement === this.node;
    this.node.hidden = true;
    this.symbols.hidden = true;
    this.node.textContent = '';
    if (hadFocus) this.host.restoreFocus();
    if (s.rich) s.rich(runs);
    else s.done(keep ? text : null);
  }

  colourSelection(colour: string): boolean {
    const sel = window.getSelection();
    if (!this.session?.rich || !sel || !sel.rangeCount || !this.node.contains(sel.anchorNode)) return false;
    const range = sel.getRangeAt(0);
    if (range.collapsed) return false;
    const inside = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
    const off = inside?.closest<HTMLElement>('[data-color]')?.dataset.color === colour;
    const span = document.createElement('span');
    if (!off) {
      span.dataset.color = colour;
      span.style.color = colour;
    } else {
      span.dataset.color = '';
    }
    span.appendChild(range.extractContents());
    range.insertNode(span);
    sel.selectAllChildren(span);
    return true;
  }

  format(cmd: string): boolean {
    const s = this.session;
    if (!s?.rich) return false;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !this.node.contains(sel.anchorNode)) return false;
    if (cmd === 'subscript' && document.queryCommandState('superscript')) document.execCommand('superscript');
    if (cmd === 'superscript' && document.queryCommandState('subscript')) document.execCommand('subscript');
    if (cmd !== 'removeFormat') return document.execCommand(cmd);
    document.execCommand('removeFormat');
    const range = sel.rangeCount ? sel.getRangeAt(0) : null;
    if (!range || range.collapsed) return true;
    const span = document.createElement('span');
    span.dataset.normal = '1';
    span.appendChild(range.extractContents());
    range.insertNode(span);
    sel.selectAllChildren(span);
    return true;
  }

  destroy(): void {
    this.cancel();
    this.node.remove();
    this.symbols.remove();
  }
}
