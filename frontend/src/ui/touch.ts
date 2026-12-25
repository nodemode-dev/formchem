const COARSE = '(pointer: coarse)';
const ALWAYS = '(min-width: 0px)';
const FINGER_REACH = 20;
const FINGER_SLOP = 8;
const FIELD = 'input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="color"], [type="file"]), textarea, select';

const query = typeof matchMedia === 'function' ? matchMedia(COARSE) : null;
const written = new WeakMap<CSSMediaRule, string>();
let finger = false;

const handheld = (): boolean => ['tablet', 'phone'].includes(document.documentElement.getAttribute('data-form') ?? '');

export const coarse = (): boolean => handheld() || query?.matches === true;

export function fitFinger(): void {
  const on = handheld();
  const walk = (rules: CSSRuleList): void => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSMediaRule) {
        const own = written.get(rule) ?? rule.media.mediaText;
        if (own.includes(COARSE)) {
          written.set(rule, own);
          const next = on ? own.replace(COARSE, ALWAYS) : own;
          if (rule.media.mediaText !== next) rule.media.mediaText = next;
        }
      }
      if (rule instanceof CSSGroupingRule) walk(rule.cssRules);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) walk(sheet.cssRules);
}

export function noteFinger(e: PointerEvent): void { finger = e.pointerType === 'touch'; }

export const reach = (mousePx: number): number => (finger ? Math.max(FINGER_REACH, mousePx) : mousePx);

export const byFinger = (): boolean => finger;

export const slop = (mousePx: number): number => (finger ? Math.max(FINGER_SLOP, mousePx) : mousePx);

const isField =(node: Element | null): node is HTMLElement => node instanceof HTMLElement && (node.matches(FIELD) || node.isContentEditable);

export function typingIn(within: Node): HTMLElement | null {
  const at = document.activeElement;
  return isField(at) && within.contains(at) ? at : null;
}

export function closeUnlessKeyboard(close: () => void, place: () => void): () => void {
  let wide = window.innerWidth;
  const resized = (): void => {
    if (window.innerWidth === wide && coarse()) { place(); return; }
    wide = window.innerWidth;
    close();
  };
  window.addEventListener('resize', resized);
  return () => window.removeEventListener('resize', resized);
}

export function keepFieldInView(): void {
  let frame = 0;
  window.addEventListener('resize', () => {
    if (frame || !coarse()) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const field = typingIn(document);
      if (field && !field.closest('.xterm')) field.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  });
}
