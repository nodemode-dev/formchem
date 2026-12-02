const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="{p}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f97316"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs><rect x="4" y="4" width="56" height="56" rx="14" fill="url(#{p}g)"/><path d="M32 14 L47.6 23 L47.6 41 L32 50 L16.4 41 L16.4 23 Z" fill="none" stroke="#ffffff" stroke-width="4" stroke-linejoin="round"/><circle cx="32" cy="32" r="8.5" fill="none" stroke="#ffffff" stroke-width="3"/></svg>`;

export const PRODUCT_NAME = 'FormChem';

let copies = 0;

export function brandMark(size: number, label = PRODUCT_NAME): string {
  const p = `fc-mark${++copies}-`;
  const safe = label.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
  return MARK.replace(/\{p\}/g, p).replace('<svg ', `<svg class="fc-mark" width="${size}" height="${size}" role="img" aria-label="${safe}" `);
}
