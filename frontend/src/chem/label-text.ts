import { isElement } from './elements';

export interface LabelRun { t: string; sub?: boolean; sup?: boolean }

export interface LabelParts { isotope: string; body: string; charge: string }

const CHARGE_TAIL = /(\d*)([+-]+)$/;
const NAMES_ELEMENT = /^\d*(?:H\d*)?([A-Z][a-z]?)(?:H\d*)?(?:\d*[+-]+\d*)?$/;
export const GROUP_SYMBOLS: ReadonlySet<string> = new Set(['Ac', 'Pr', 'Np', 'Ts']);

export function isTextLabel(a: { element: string; label?: string; data?: Record<string, unknown> }): boolean {
  if (!a.label || a.element === '*' || a.element === 'R#') return false;
  if (a.element === 'H' && (a.label === 'D' || a.label === 'T')) return false;
  if (a.label === a.element) return GROUP_SYMBOLS.has(a.label);
  return NAMES_ELEMENT.exec(a.label)?.[1] !== a.element && a.data?.alias !== a.label;
}

export function splitLabel(text: string): LabelParts {
  let rest = text;
  let isotope = '';
  const iso = /^(\d+)(?=[A-Z])/.exec(rest);
  if (iso) {
    isotope = iso[1];
    rest = rest.slice(iso[1].length);
  }
  let charge = '';
  const m = CHARGE_TAIL.exec(rest);
  if (m && m.index > 0) {
    const digits = m[1];
    const before = rest.slice(0, m.index);
    let take = '';
    if (digits.length >= 2) take = digits.slice(-1);
    else if (digits.length === 1 && isElement(before)) take = digits;
    charge = take + m[2];
    rest = before + digits.slice(0, digits.length - take.length);
  }
  return { isotope, body: rest, charge };
}

export function tokenize(body: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < body.length) {
    const c = body[i];
    let j = i + 1;
    if (c === '(' || c === '[') {
      const close = c === '(' ? ')' : ']';
      let depth = 1;
      while (j < body.length && depth > 0) {
        if (body[j] === c) depth++;
        else if (body[j] === close) depth--;
        j++;
      }
    } else if (/[a-z]/.test(c)) {
      while (j < body.length && /[a-z-]/.test(body[j])) j++;
      if (j < body.length && /[A-Z]/.test(body[j])) j++;
      while (j < body.length && /[a-z]/.test(body[j])) j++;
    } else if (/[A-Z]/.test(c)) {
      while (j < body.length && /[a-z]/.test(body[j])) j++;
    }
    while (j < body.length && /\d/.test(body[j])) j++;
    out.push(body.slice(i, j));
    i = j;
  }
  return out;
}

export function reverseLabel(text: string): string {
  const { isotope, body, charge } = splitLabel(text);
  const tokens = tokenize(body);
  if (tokens.length < 2 || isotope) return text;
  return tokens.reverse().join('') + charge;
}

export function formatLabel(text: string): LabelRun[] {
  const { isotope, body, charge } = splitLabel(text);
  const runs: LabelRun[] = [];
  const push = (t: string, kind?: 'sub' | 'sup'): void => {
    if (!t) return;
    const last = runs[runs.length - 1];
    const same = last && !!last.sub === (kind === 'sub') && !!last.sup === (kind === 'sup');
    if (same) last.t += t;
    else runs.push(kind ? { t, [kind]: true } : { t });
  };
  push(isotope, 'sup');
  let i = 0;
  while (i < body.length) {
    const c = body[i];
    if (/\d/.test(c)) {
      let j = i;
      while (j < body.length && /\d/.test(body[j])) j++;
      const prev = i > 0 ? body[i - 1] : '';
      const isIsotope = i === 0 || (/[\s,.(]/.test(prev) && /[A-Z]/.test(body[j] ?? ''));
      push(body.slice(i, j), isIsotope ? 'sup' : 'sub');
      i = j;
    } else {
      push(c);
      i++;
    }
  }
  push(charge, 'sup');
  return runs;
}

export const labelText = (runs: LabelRun[]): string => runs.map((r) => r.t).join('');
