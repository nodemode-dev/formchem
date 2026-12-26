import { fitFinger, keepFieldInView } from './touch';

export type FormFactor = 'desktop' | 'tablet' | 'phone';

interface Platform { os?: string; form?: string; keyboard?: boolean }

interface Bridge {
  save(token: string, path: string, name: string, mime: string): void;
  saveFolder(token: string, path: string): void;
  readText(token: string, path: string): void;
  termuxProbe(token: string): void;
  termuxAllow(token: string): void;
  termuxStart(token: string, id: string): void;
}

type Win = Window & {
  __FORM_PLATFORM__?: Platform;
  FormchemAndroid?: Bridge;
  __formchemAndroidDone?: (token: string, text: string) => void;
};

export interface SavedFolder { files: number; of: number; name: string }

const WAIT_MS = 120000;
const SHEET_WAIT_MS = 3600000;
const PLAIN_MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff', svg: 'image/svg+xml',
  pdf: 'application/pdf', csv: 'text/csv', txt: 'text/plain', html: 'text/html', json: 'application/json',
};
const waiting = new Map<string, (text: string) => void>();
let serial = 0;

const platform = (): Platform | undefined => (window as Win).__FORM_PLATFORM__;

export const onAndroid = (): boolean => platform()?.os === 'android';

export function formFactor(): FormFactor {
  const form = platform()?.form;
  return form === 'desktop' || form === 'tablet' ? form : 'phone';
}

export const bridge = (): Bridge | undefined => (window as Win).FormchemAndroid;

export function ask(send: (token: string) => void, wait = WAIT_MS): Promise<string> {
  const token = `t${++serial}`;
  return new Promise((done) => {
    const timer = window.setTimeout(() => { waiting.delete(token); done(''); }, wait);
    waiting.set(token, (text) => { window.clearTimeout(timer); done(text); });
    send(token);
  });
}

const mimeOf = (name: string): string => PLAIN_MIME[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';

export function saveToDevice(path: string, name: string): Promise<string> {
  const b = bridge();
  if (!b) return Promise.resolve('');
  return ask((token) => b.save(token, path, name, mimeOf(name)), SHEET_WAIT_MS);
}

export async function saveFolderToDevice(path: string): Promise<SavedFolder | null> {
  const b = bridge();
  const said = b ? await ask((token) => b.saveFolder(token, path), SHEET_WAIT_MS) : '';
  return said ? JSON.parse(said) as SavedFolder : null;
}

export const shownPath = (path: string): string => (onAndroid() ? path.split('/').pop() || path : path);

export function readOnDevice(path: string): Promise<string> {
  const b = bridge();
  if (!b) return Promise.resolve('');
  return ask((token) => b.readText(token, path));
}

export function gpu():'webgpu' | 'webgl2' | 'cpu' {
  if ('gpu' in navigator) return 'webgpu';
  try { return document.createElement('canvas').getContext('webgl2') ? 'webgl2' : 'cpu'; } catch { return 'cpu'; }
}

function paint(): void {
  const root = document.documentElement;
  const form = formFactor();
  if (root.getAttribute('data-platform') !== 'android') root.setAttribute('data-platform', 'android');
  if (root.getAttribute('data-form') !== form) root.setAttribute('data-form', form);
  root.toggleAttribute('data-keys', platform()?.keyboard === true);
  fitFinger();
}

export function mountAndroid(): void {
  if (!onAndroid()) return;
  (window as Win).__formchemAndroidDone = (token, text) => {
    const cb = waiting.get(token);
    waiting.delete(token);
    cb?.(text);
  };
  paint();
  keepFieldInView();
  document.documentElement.setAttribute('data-gpu', gpu());
  window.addEventListener('form-platform', paint);
}
