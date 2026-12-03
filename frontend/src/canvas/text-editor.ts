import type { Point } from '../engine/model';
import { t } from '../i18n';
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
}

export class TextEditor {
  readonly node: HTMLDivElement;
  private session: Session | null = null;
  private offView: (() => void) | null = null;
  private lastLeft = '';
  private lastTop = '';
  private lastSize = '';

  constructor(private readonly host: TextEditorHost) {
    this.node = el<HTMLDivElement>('<div class="fc-text-edit" role="textbox" spellcheck="false" autocapitalize="off" autocomplete="off" translate="no" hidden></div>');
    try { this.node.contentEditable = 'plaintext-only'; } catch { this.node.contentEditable = 'true'; }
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
  }

  get isOpen(): boolean { return !!this.session; }

  open(at: Point, initial: string, done: (text: string | null) => void, opts: TextEditOptions = {}): void {
    if (this.session) this.finish(true);
    this.session = { at, done, opts };
    this.node.textContent = initial;
    this.node.setAttribute('aria-label', opts.label ?? t('Edit text'));
    this.node.setAttribute('aria-multiline', opts.multiline ? 'true' : 'false');
    setClass(this.node, 'is-centre', (opts.anchor ?? 'centre') === 'centre');
    setClass(this.node, 'is-multiline', !!opts.multiline);
    this.node.style.fontFamily = `'${this.host.fontFamily()}', Arimo, Arial, sans-serif`;
    this.place();
    this.offView = this.host.onViewport(() => this.place());
    this.node.hidden = false;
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
  }

  private onKey(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.isComposing) return;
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
    const hadFocus = document.activeElement === this.node;
    this.node.hidden = true;
    this.node.textContent = '';
    if (hadFocus) this.host.restoreFocus();
    s.done(keep ? text : null);
  }

  destroy(): void {
    this.cancel();
    this.node.remove();
  }
}
