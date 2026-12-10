export const WINDOW_KEY_HEADER = 'X-Formchem-Window-Key';
const STORE = 'formchem-window-key';
const CLAIM_STORE = 'formchem-window-claim';

let key = '';
let attached = false;
let signing: Uint8Array | null = null;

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

function claimCode(): string {
  const found = /(?:^#|&)claim=([A-Za-z0-9_-]{16,})/.exec(location.hash);
  if (found) {
    try { sessionStorage.setItem(CLAIM_STORE, found[1]); } catch { void 0; }
    const rest = location.hash.replace(/(?:^#|&)claim=[A-Za-z0-9_-]+/, '').replace(/^&/, '');
    history.replaceState(history.state, '', location.pathname + location.search + (rest ? `#${rest}` : ''));
    return found[1];
  }
  try { return sessionStorage.getItem(CLAIM_STORE) ?? ''; } catch { return ''; }
}

async function claimKey(): Promise<void> {
  const code = claimCode();
  if (!code) return;
  try {
    const res = await fetch('/api/window/key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
    const body = res.ok ? await res.json() as { key?: unknown } : {};
    if (typeof body.key === 'string' && body.key) { key = body.key; remember(key); }
  } catch { key = ''; } finally {
    try { sessionStorage.removeItem(CLAIM_STORE); } catch { void 0; }
  }
}

export async function loadWindowKey(): Promise<void> {
  const holder = window as unknown as { __FORMCHEM_WINDOW_KEY?: unknown };
  const given = holder.__FORMCHEM_WINDOW_KEY;
  delete holder.__FORMCHEM_WINDOW_KEY;
  const fresh = claimCode();
  if (typeof given === 'string' && given) key = given;
  else if (!fresh && await keptKeyWorks()) key = remembered();
  else await claimKey();
  if (!key && fresh && await keptKeyWorks()) key = remembered();
  if (!key) return;
  attach();
  await loadSigningKey();
}

async function loadSigningKey(): Promise<void> {
  try {
    const res = await fetch('/api/window/signing-key', { method: 'POST' });
    const body = res.ok ? await res.json() as { key?: unknown } : {};
    if (typeof body.key !== 'string' || !body.key) return;
    const raw = atob(body.key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (body.key.length % 4)) % 4));
    signing = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  } catch { signing = null; }
}

export const signingKey = (): Uint8Array | null => signing;

export const windowKey = (): string => key;

export async function streamTicket(): Promise<string> {
  if (!key) return '';
  try {
    const res = await fetch('/api/window/ticket', { method: 'POST' });
    if (!res.ok) return '';
    const body = await res.json() as { ticket?: unknown };
    return typeof body.ticket === 'string' ? body.ticket : '';
  } catch { return ''; }
}
