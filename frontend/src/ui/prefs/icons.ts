import { hasIcon, icon } from '../icons';

const L = (body: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const LOCAL: Record<string, string> = {
  pfDrawing: L('<path d="M12 4.5l6.5 3.75v7.5L12 19.5l-6.5-3.75v-7.5z"/><path d="M14.6 9.2L9.4 9.2M15 14.2l-3 1.7"/>'),
  pfChemistry: L('<path d="M9.5 3.5h5M10.5 3.5v5.2L5.2 18a1.6 1.6 0 0 0 1.4 2.5h10.8a1.6 1.6 0 0 0 1.4-2.5l-5.3-9.3V3.5"/><path d="M7.4 14.5h9.2"/>'),
  pf3d: L('<path d="M12 3.5l7.5 4.25v8.5L12 20.5l-7.5-4.25v-8.5z"/><path d="M4.5 7.75L12 12l7.5-4.25M12 12v8.5"/>'),
  pfNetwork: L('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5s1.2-6.2 3.6-8.5z"/>'),
};

export function railIcon(name: string, size: number): string {
  if (hasIcon(name) || !LOCAL[name]) return icon(name, size);
  return `<span class="icon" style="width:${size}px;height:${size}px" aria-hidden="true">${LOCAL[name]}</span>`;
}
