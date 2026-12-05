const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="{p}g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#5b6ef6"/><stop offset="0.42" stop-color="#9d5bef"/><stop offset="0.74" stop-color="#f2608a"/><stop offset="1" stop-color="#fda24e"/></linearGradient><radialGradient id="{p}h" cx="0.12" cy="0.1" r="0.6"><stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs><rect x="2" y="9" width="60" height="46" rx="9" fill="url(#{p}g)"/><rect x="2" y="9" width="60" height="46" rx="9" fill="url(#{p}h)"/><g fill="none" stroke="#ffffff" stroke-linejoin="round" stroke-linecap="round"><path d="M17 23.5 L24.4 27.8 L24.4 36.2 L17 40.5 L9.6 36.2 L9.6 27.8 Z" stroke-width="2.6"/><circle cx="17" cy="32" r="3.9" stroke-width="2"/><path d="M28.5 32 H36.5 M33.6 28.9 L36.8 32 L33.6 35.1" stroke-width="2.4"/><path d="M47 23.5 L54.4 27.8 L54.4 36.2 L47 40.5 L39.6 36.2 L39.6 27.8 Z" stroke-width="2.6"/><circle cx="47" cy="32" r="3.9" stroke-width="2"/><path d="M47 23.5 V16.5" stroke-width="2.4"/><path d="M8 49.5 H56" stroke-width="0.9" stroke-opacity="0.7"/><path d="M12 49.5 V46.5 M15 49.5 V44 M25 49.5 V46 M38 49.5 V43.5 M40 49.5 V46 M50 49.5 V46.5 M53 49.5 V45" stroke-width="1.1" stroke-opacity="0.85"/></g><circle cx="47" cy="15" r="2.6" fill="#ffffff"/></svg>`;

export const PRODUCT_NAME = 'FormChem';

let copies = 0;

export function brandMark(size: number, label = PRODUCT_NAME): string {
  const p = `fc-mark${++copies}-`;
  const safe = label.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
  return MARK.replace(/\{p\}/g, p).replace('<svg ', `<svg class="fc-mark" width="${size}" height="${size}" role="img" aria-label="${safe}" `);
}
