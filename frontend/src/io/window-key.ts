export const WINDOW_KEY_HEADER = 'X-Formchem-Window-Key';
const STORE = 'formchem-window-key';

let key = '';
let attached = false;
let view: { param: string; key: string } | null = null;

function remembered(): string {
  try { return sessionStorage.getItem(STORE) ?? ''; } catch { return ''; }
}

function remember(value: string): void {
  try { sessionStorage.setItem(STORE, value); } catch { return; }
}

export function engineApi(input: RequestInfo | URL): boolean {
  try {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
    return url.origin === location.origin && (url.pathname.startsWith('/api/') || url.pathname === '/mcp');
  } catch { return false; }
}

function attach(): void {
  if (attached) return;
  attached = true;
  const native = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (!key || !engineApi(input)) return native(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(WINDOW_KEY_HEADER, key);
    return native(input, { ...init, headers });
  };
}

async function keptKeyWorks(): Promise<boolean> {
  const kept = remembered();
  if (!kept) return false;
  try {
    const res = await fetch('/api/window/ticket', { method: 'POST', headers: { [WINDOW_KEY_HEADER]: kept } });
    return res.ok;
  } catch { return false; }
}

export async function loadWindowKey(): Promise<void> {
  const holder = window as unknown as { __FORMCHEM_WINDOW_KEY?: unknown };
  const given = holder.__FORMCHEM_WINDOW_KEY;
  delete holder.__FORMCHEM_WINDOW_KEY;
  if (typeof given === 'string' && given) key = given;
  else if (await keptKeyWorks()) key = remembered();
  else {
    try {
      const res = await fetch('/api/window/key', { method: 'POST' });
      const body = res.ok ? await res.json() as { key?: unknown } : {};
      if (typeof body.key === 'string' && body.key) { key = body.key; remember(key); }
    } catch { key = ''; }
    if (!key) key = remembered();
  }
  if (key) { attach(); await loadViewKey(); }
}

async function loadViewKey(): Promise<void> {
  try {
    const res = await fetch('/api/window/view-key');
    const body = res.ok ? await res.json() as { key?: unknown; param?: unknown } : {};
    if (typeof body.key === 'string' && typeof body.param === 'string') view = { param: body.param, key: body.key };
  } catch { view = null; }
}

export const windowKey = (): string => key;

export const viewKey = (): { param: string; key: string } | null => view;

export async function streamTicket(): Promise<string> {
  if (!key) return '';
  try {
    const res = await fetch('/api/window/ticket', { method: 'POST' });
    if (!res.ok) return '';
    const body = await res.json() as { ticket?: unknown };
    return typeof body.ticket === 'string' ? body.ticket : '';
  } catch { return ''; }
}
