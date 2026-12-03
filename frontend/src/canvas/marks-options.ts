export interface MarksView {
  enhanced: boolean;
  query: boolean;
  groupColours: boolean;
}

export const MARKS_KEY = 'formchem.marks';
export const MARKS_EVENT = 'fc:marks-options';

const DEFAULTS: MarksView = { enhanced: true, query: true, groupColours: true };

let current: MarksView | null = null;

function read(): MarksView {
  try {
    const raw = localStorage.getItem(MARKS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<MarksView>) : {};
    return {
      enhanced: typeof parsed.enhanced === 'boolean' ? parsed.enhanced : DEFAULTS.enhanced,
      query: typeof parsed.query === 'boolean' ? parsed.query : DEFAULTS.query,
      groupColours: typeof parsed.groupColours === 'boolean' ? parsed.groupColours : DEFAULTS.groupColours,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function save(v: MarksView): void {
  try { localStorage.setItem(MARKS_KEY, JSON.stringify(v)); } catch { return; }
}

export function marksView(): MarksView {
  current ??= read();
  return current;
}

export function setMarksView(patch: Partial<MarksView>): MarksView {
  const next = { ...marksView(), ...patch };
  if (next.enhanced === current?.enhanced && next.query === current.query && next.groupColours === current.groupColours) return current;
  current = next;
  save(next);
  document.dispatchEvent(new CustomEvent(MARKS_EVENT, { detail: next }));
  return next;
}

export function onMarksView(fn: (v: MarksView) => void): () => void {
  const h = (): void => fn(marksView());
  document.addEventListener(MARKS_EVENT, h);
  return () => document.removeEventListener(MARKS_EVENT, h);
}
