import { inTauri } from '../ui/dom';
import type { Picture } from './picture';

const HOST_CLASS = 'fc-print-host';
const PAGE_STYLE_ID = 'fc-print-page';

let host: HTMLDivElement | null = null;
let img: HTMLImageElement | null = null;
let pageStyle: HTMLStyleElement | null = null;
let url = '';

const pt = (v: number): string => `${Math.round(v * 1000) / 1000}pt`;

function ensureHost(): { host: HTMLDivElement; img: HTMLImageElement; style: HTMLStyleElement } {
  if (!host || !host.isConnected) {
    host = document.createElement('div');
    host.className = HOST_CLASS;
    host.setAttribute('aria-hidden', 'true');
    img = document.createElement('img');
    img.alt = '';
    host.appendChild(img);
    document.body.appendChild(host);
  }
  if (!pageStyle || !pageStyle.isConnected) {
    pageStyle = document.createElement('style');
    pageStyle.id = PAGE_STYLE_ID;
    pageStyle.media = 'print';
    document.head.appendChild(pageStyle);
  }
  return { host, img: img!, style: pageStyle };
}

export async function printPicture(pic: Picture): Promise<void> {
  const parts = ensureHost();
  const next = URL.createObjectURL(new Blob([pic.svg], { type: 'image/svg+xml' }));
  parts.img.style.width = pt(pic.width);
  parts.img.style.height = pt(pic.height);
  parts.img.src = next;
  if (url) URL.revokeObjectURL(url);
  url = next;
  await parts.img.decode();
  parts.style.textContent = `@page { size: ${pt(pic.width)} ${pt(pic.height)}; margin: 0; }`;
  if (inTauri()) {
    const [{ invoke }, { getCurrentWindow }] = await Promise.all([import('@tauri-apps/api/core'), import('@tauri-apps/api/window')]);
    await invoke('print_window', { label: getCurrentWindow().label });
    return;
  }
  window.print();
}
