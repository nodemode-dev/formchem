import { el } from './dom';

export type Politeness = 'polite' | 'assertive';

export interface Announcer {
  announce(text: string, politeness?: Politeness): void;
  last(): string;
  onAnnounce(fn: (text: string, politeness: Politeness) => void): () => void;
}

class LiveAnnouncer implements Announcer {
  private readonly regions: Record<Politeness, HTMLElement>;
  private readonly listeners = new Set<(text: string, politeness: Politeness) => void>();
  private lastText = '';
  private pending = 0;

  constructor(host: HTMLElement) {
    const box = el('<div class="fc-announcer fc-sr-only" translate="no"></div>');
    this.regions = {
      polite: el('<div class="fc-announcer-polite" role="status" aria-live="polite" aria-atomic="true"></div>'),
      assertive: el('<div class="fc-announcer-assertive" role="alert" aria-live="assertive" aria-atomic="true"></div>'),
    };
    box.append(this.regions.polite, this.regions.assertive);
    host.appendChild(box);
  }

  announce(text: string, politeness: Politeness = 'polite'): void {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const region = this.regions[politeness];
    const other = this.regions[politeness === 'polite' ? 'assertive' : 'polite'];
    if (other.textContent) other.textContent = '';
    if (this.pending) cancelAnimationFrame(this.pending);
    this.pending = 0;
    this.lastText = clean;
    if (region.textContent === clean) {
      region.textContent = '';
      this.pending = requestAnimationFrame(() => {
        this.pending = 0;
        region.textContent = clean;
      });
    } else region.textContent = clean;
    for (const fn of [...this.listeners]) fn(clean, politeness);
  }

  last(): string { return this.lastText; }

  onAnnounce(fn: (text: string, politeness: Politeness) => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }
}

let shared: LiveAnnouncer | null = null;

export function mountAnnouncer(host: HTMLElement = document.body): Announcer {
  shared ??= new LiveAnnouncer(host);
  return shared;
}

export function announce(text: string, politeness: Politeness = 'polite'): void {
  mountAnnouncer().announce(text, politeness);
}

export const lastAnnouncement = (): string => shared?.last() ?? '';
