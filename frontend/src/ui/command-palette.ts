import { commands, formatKeys, type CatalogueEntry } from '../commands/registry';
import { t } from '../i18n';
import { el, overlayRoot, q, setAttr, setClass, setHidden, setText } from './dom';
import { icon } from './icons';

const ROWS = 12;

interface Hit { entry: CatalogueEntry; score: number }

function fuzzy(needle: string, hay: string): number {
  let at = 0, run = 0, best = 0, gaps = 0;
  for (const ch of needle) {
    const i = hay.indexOf(ch, at);
    if (i < 0) return -1;
    if (i === at) { run += 1; best = Math.max(best, run); } else { run = 1; gaps += 1; }
    at = i + 1;
  }
  return best - gaps * 0.1;
}

function score(c: CatalogueEntry, words: string[], label: string): number {
  if (!words.length) return c.enabled ? 1 : 0;
  const hay = `${label} ${c.id} ${c.group} ${c.when ?? ''}`.toLowerCase();
  const low = label.toLowerCase();
  if (words.every((w) => hay.includes(w))) {
    return 10 + (low.startsWith(words[0]) ? 4 : 0) + (words.every((w) => low.includes(w)) ? 2 : 0) + (c.enabled ? 1 : 0);
  }
  const f = fuzzy(words.join(''), low);
  return f < 0 ? -1 : Math.min(9, 2 + f) + (c.enabled ? 0.5 : 0);
}

class CommandPalette {
  private readonly scrim: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly rows: HTMLElement[] = [];
  private readonly none: HTMLElement;
  private all: CatalogueEntry[] = [];
  private shown: CatalogueEntry[] = [];
  private at = 0;
  private lastFocus: HTMLElement | null = null;

  constructor() {
    this.scrim = el(`<div class="fc-palette-scrim" hidden><div class="fc-palette" role="dialog" aria-modal="true" aria-label="${t('Find a Command')}">
<div class="fc-palette-field">${icon('search', 16)}<input class="fc-palette-input" type="search" spellcheck="false" autocomplete="off" placeholder="${t('Type what you want to do: draw, export, settings')}" aria-label="${t('Search commands')}" aria-controls="fc-palette-list" aria-autocomplete="list"></div>
<div class="fc-palette-list" id="fc-palette-list" role="listbox" aria-label="${t('Commands')}"><p class="fc-palette-none" hidden>${t('No command matches. Try another word.')}</p></div>
<div class="fc-palette-foot"><span><kbd class="fc-key">↑</kbd><kbd class="fc-key">↓</kbd> ${t('to move')}</span><span><kbd class="fc-key">↩</kbd> ${t('to run')}</span><span><kbd class="fc-key">Esc</kbd> ${t('to close')}</span></div>
</div></div>`);
    this.input = q<HTMLInputElement>(this.scrim, '.fc-palette-input');
    const list = q(this.scrim, '.fc-palette-list');
    this.none = q(this.scrim, '.fc-palette-none');
    for (let i = 0; i < ROWS; i++) {
      const row = el(`<div class="fc-palette-row" role="option" id="fc-palette-row-${i}" aria-selected="false" hidden><span class="fc-palette-main"><span class="fc-palette-label"></span><span class="fc-palette-why"></span></span><span class="fc-palette-group"></span><kbd class="fc-palette-keys"></kbd></div>`);
      row.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pick(i); });
      row.addEventListener('pointermove', () => { if (this.at !== i) this.highlight(i); });
      list.appendChild(row);
      this.rows.push(row);
    }
    this.input.addEventListener('input', () => this.filter());
    this.scrim.addEventListener('pointerdown', (e) => { if (e.target === this.scrim) this.close(); });
    this.scrim.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.close(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = this.shown.length;
        if (n) this.highlight((this.at + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
      } else if (e.key === 'Enter') { e.preventDefault(); this.pick(this.at); }
    });
    commands.onChange(() => { if (this.isOpen) this.load(); });
    overlayRoot().appendChild(this.scrim);
  }

  get isOpen(): boolean { return !this.scrim.hidden; }

  open(): void {
    if (this.isOpen) { this.input.select(); return; }
    this.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.input.value = '';
    this.load();
    setHidden(this.scrim, false);
    this.input.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    setHidden(this.scrim, true);
    if (this.scrim.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    if (this.lastFocus?.isConnected) this.lastFocus.focus();
    this.lastFocus = null;
  }

  private load(): void {
    this.all = commands.catalogue().filter((c) => c.id !== 'command-palette' && (c.enabled || !c.id.startsWith('ext:')));
    this.filter();
  }

  private filter(): void {
    const words = this.input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const hits: Hit[] = [];
    for (const entry of this.all) {
      const s = score(entry, words, t(entry.label));
      if (s >= 0) hits.push({ entry, score: s });
    }
    hits.sort((a, b) => b.score - a.score || a.entry.group.localeCompare(b.entry.group) || a.entry.label.localeCompare(b.entry.label));
    this.shown = hits.slice(0, ROWS).map((h) => h.entry);
    this.rows.forEach((row, i) => {
      const c = this.shown[i];
      setHidden(row, !c);
      if (!c) return;
      const def = commands.get(c.id);
      const why = c.enabled || !def ? '' : commands.why(def) || c.when || c.description || t('Not available right now');
      setText(q(row, '.fc-palette-label'), t(c.label));
      setText(q(row, '.fc-palette-why'), why ? t(why) : '');
      setText(q(row, '.fc-palette-group'), t(c.group));
      setText(q(row, '.fc-palette-keys'), c.keys[0] ? formatKeys(c.keys[0]) : '');
      setClass(row, 'is-off', !c.enabled);
      setAttr(row, 'aria-disabled', c.enabled ? null : 'true');
      if (c.checked !== undefined) setAttr(row, 'aria-checked', c.checked ? 'true' : 'false');
      else setAttr(row, 'aria-checked', null);
    });
    setHidden(this.none, this.shown.length > 0);
    const first = this.shown.findIndex((c) => c.enabled);
    this.highlight(first < 0 ? 0 : first);
  }

  private highlight(i: number): void {
    this.at = i;
    this.rows.forEach((row, n) => {
      const on = n === i && !row.hidden;
      setClass(row, 'is-on', on);
      setAttr(row, 'aria-selected', on ? 'true' : 'false');
    });
    setAttr(this.input, 'aria-activedescendant', this.shown[i] ? `fc-palette-row-${i}` : null);
  }

  private pick(i: number): void {
    const c = this.shown[i];
    if (!c || !c.enabled) return;
    this.close();
    commands.run(c.id);
  }
}

let palette: CommandPalette | null = null;

function instance(): CommandPalette {
  palette ??= new CommandPalette();
  return palette;
}

export function mountPalette(): void { instance(); }
export function openPalette(): void { instance().open(); }
export function closePalette(): void { palette?.close(); }
export function togglePalette(): void { if (palette?.isOpen) palette.close(); else instance().open(); }
export function paletteOpen(): boolean { return !!palette?.isOpen; }
