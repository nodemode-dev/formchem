import type { FormChemDocument, Page } from '../engine/model';
import { t } from '../i18n';

export interface FieldValues { page: number; pages: number; file: string; date: string }

export const FURNITURE_SIZE = 9;
export const FURNITURE_FAMILY = 'Arimo';

const FIELD = /\{(page|pages|file|date)\}/g;

export function expandFields(text: string, v: FieldValues): string {
  return text.replace(FIELD, (_, k: keyof FieldValues) => String(v[k]));
}

export function fileLabel(path: string | null | undefined, title: string): string {
  const base = path ? path.split(/[\\/]/).pop() ?? path : '';
  return base || title || t('Untitled');
}

export function todayLabel(at: Date = new Date()): string {
  try { return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(at); } catch { return at.toISOString().slice(0, 10); }
}

export function fieldValues(doc: FormChemDocument, page: Page, path: string | null | undefined): FieldValues {
  const i = doc.pages.findIndex((p) => p.id === page.id);
  return { page: i < 0 ? 1 : i + 1, pages: doc.pages.length, file: fileLabel(path, doc.title), date: todayLabel() };
}

export interface Furniture { header: string; footer: string }

export function furnitureOf(doc: FormChemDocument, page: Page, path: string | null | undefined): Furniture {
  const v = fieldValues(doc, page, path);
  return { header: page.header ? expandFields(page.header, v) : '', footer: page.footer ? expandFields(page.footer, v) : '' };
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function furnitureSvg(f: Furniture, box: { x: number; y: number; w: number; h: number }, margin: number, colour = '#000000'): string {
  const cx = box.x + box.w / 2;
  const top = box.y + Math.max(FURNITURE_SIZE, margin / 2) + FURNITURE_SIZE * 0.35;
  const bottom = box.y + box.h - Math.max(FURNITURE_SIZE, margin / 2) + FURNITURE_SIZE * 0.35;
  const line = (text: string, y: number, cls: string): string => text
    ? `<text class="${cls}" x="${cx.toFixed(2)}" y="${y.toFixed(2)}" text-anchor="middle" font-family="${FURNITURE_FAMILY}, Arial, sans-serif" font-size="${FURNITURE_SIZE}" fill="${colour}">${esc(text)}</text>`
    : '';
  return line(f.header, top, 'fc-page-header') + line(f.footer, bottom, 'fc-page-footer');
}
