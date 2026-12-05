import { icon } from '../icons';

const L = (body: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const LOCAL: Record<string, string> = {
  chevron: L('<path d="M9.5 6.5l5.5 5.5-5.5 5.5"/>'),
  marquee: L('<rect x="4" y="5.5" width="16" height="13" rx="1.5" stroke-dasharray="2.6 2.2"/>'),
  fit: L('<path d="M4 19.5L20 5.5"/><circle cx="7" cy="12.5" r="1.3" fill="currentColor" stroke="none"/><circle cx="11" cy="15.5" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="8" r="1.3" fill="currentColor" stroke="none"/><circle cx="18.5" cy="11" r="1.3" fill="currentColor" stroke="none"/>'),
};

export function findIcon(name: string, size = 16): string {
  const svg = LOCAL[name];
  if (!svg) return icon(name, size);
  return `<span class="icon" style="width:${size}px;height:${size}px" aria-hidden="true">${svg}</span>`;
}
