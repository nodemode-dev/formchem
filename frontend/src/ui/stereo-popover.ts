import { clearStereoGroupOps, groupOf, nextGroupNumber, stereoGroupOps, type GroupKind } from '../app/chem-edits';
import { t } from '../i18n';
import { segOn, segSet } from './dialogs';
import { el, overlayRoot, patchList, q, setDisabled, setHidden, setText } from './dom';
import { icon } from './icons';
import type { AtomTarget, Commit } from './query-menus';

export interface StereoPopoverHost {
  target(): AtomTarget | null;
  commit: Commit;
}

const MARGIN = 8;

class StereoPopover {
  readonly root: HTMLElement;
  private readonly seg: HTMLElement;
  private readonly numRow: HTMLElement;
  private readonly num: HTMLInputElement;
  private readonly chips: HTMLElement;
  private readonly summary: HTMLElement;
  private readonly clear: HTMLButtonElement;
  private readonly apply: HTMLButtonElement;
  private host: StereoPopoverHost | null = null;
  private kind: GroupKind = 'abs';
  private back: HTMLElement | null = null;

  constructor() {
    this.root = el(`<div class="fc-popover fc-sgpop" role="dialog" aria-label="${t('Enhanced Stereo')}" hidden tabindex="-1">
<div class="fc-sgpop-head">${icon('stereoGroup', 14)}<span class="fc-sgpop-title"></span></div>
<p class="fc-sgpop-summary fc-note"></p>
<div class="fc-seg fc-sgpop-seg" role="group"><button type="button" data-v="abs">abs</button><button type="button" data-v="and">and</button><button type="button" data-v="or">or</button></div>
<div class="fc-sgpop-num"><span class="fc-sgpop-num-label"></span><button class="fc-icon-btn is-sm" type="button" data-step="-1" aria-label="-">${icon('minus', 12)}</button><input class="fc-input fc-sgpop-n" type="number" min="1" max="99" step="1" inputmode="numeric"><button class="fc-icon-btn is-sm" type="button" data-step="1" aria-label="+">${icon('plus', 12)}</button></div>
<div class="fc-sgpop-chips" role="list"></div>
<div class="fc-sgpop-foot"><button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="clear"></button><button class="fc-btn fc-btn-sm fc-btn-primary" type="button" data-act="apply"></button></div>
</div>`);
    setText(q(this.root, '.fc-sgpop-title'), t('Enhanced Stereo'));
    setText(q(this.root, '.fc-sgpop-num-label'), t('Group'));
    this.seg = q(this.root, '.fc-sgpop-seg');
    this.numRow = q(this.root, '.fc-sgpop-num');
    this.num = q<HTMLInputElement>(this.root, '.fc-sgpop-n');
    this.chips = q(this.root, '.fc-sgpop-chips');
    this.summary = q(this.root, '.fc-sgpop-summary');
    this.clear = q<HTMLButtonElement>(this.root, '[data-act="clear"]');
    this.apply = q<HTMLButtonElement>(this.root, '[data-act="apply"]');
    setText(this.clear, t('Clear'));
    setText(this.apply, t('Apply'));
    segOn(this.seg, (v) => {
      this.kind = v as GroupKind;
      const l = this.host?.target();
      if (l && this.kind !== 'abs') this.num.value = String(nextGroupNumber(l.frag, this.kind));
      this.paint();
    });
    this.numRow.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-step]');
      if (!b) return;
      this.num.value = String(Math.max(1, Math.min(99, (Number(this.num.value) || 1) + Number(b.dataset.step))));
    });
    this.chips.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-key]');
      const m = b?.dataset.key?.match(/^(and|or)(\d+)$/);
      if (m) this.commit(m[1] as GroupKind, Number(m[2]));
    });
    this.clear.addEventListener('click', () => {
      const l = this.host?.target();
      if (l) this.host!.commit(t('Clear Stereo Group'), clearStereoGroupOps(l.frag, l.atoms));
      this.paint();
    });
    this.apply.addEventListener('click', () => this.commit(this.kind, this.kind === 'abs' ? undefined : Math.max(1, Number(this.num.value) || 1)));
    this.num.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.apply.click(); } });
    this.root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    });
    document.addEventListener('pointerdown', (e) => { if (!this.root.hidden && !this.root.contains(e.target as Node)) this.close(); }, true);
    window.addEventListener('blur', () => this.close());
    overlayRoot().appendChild(this.root);
  }

  open(x: number, y: number, host: StereoPopoverHost): void {
    this.host = host;
    const l = host.target();
    const g = l && l.atoms.length ? groupOf(l.frag, l.atoms[0]) : null;
    this.kind = g?.kind ?? 'abs';
    this.num.value = String(g && g.kind !== 'abs' ? g.n ?? 1 : l ? nextGroupNumber(l.frag, 'and') : 1);
    this.paint();
    if (this.root.hidden) this.back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.root.style.visibility = 'hidden';
    setHidden(this.root, false);
    const r = this.root.getBoundingClientRect();
    const left = Math.max(MARGIN, Math.min(x, window.innerWidth - r.width - MARGIN));
    const top = y + r.height + MARGIN > window.innerHeight ? Math.max(MARGIN, y - r.height) : y;
    this.root.style.left = `${Math.round(left)}px`;
    this.root.style.top = `${Math.round(top)}px`;
    this.root.style.visibility = '';
    this.apply.focus({ preventScroll: true });
  }

  close(): void {
    if (this.root.hidden) return;
    setHidden(this.root, true);
    this.host = null;
    if (this.root.contains(document.activeElement) && this.back?.isConnected) this.back.focus();
    this.back = null;
  }

  get isOpen(): boolean { return !this.root.hidden; }

  private commit(kind: GroupKind, n?: number): void {
    const l = this.host?.target();
    if (!l) return;
    this.host!.commit(t('Set Stereo Group'), stereoGroupOps(l.frag, l.atoms, kind, n));
    this.kind = kind;
    if (n) this.num.value = String(n);
    this.paint();
  }

  private paint(): void {
    segSet(this.seg, this.kind);
    setHidden(this.numRow, this.kind === 'abs');
    const l = this.host?.target() ?? null;
    const count = l?.atoms.length ?? 0;
    const g = l && count ? groupOf(l.frag, l.atoms[0]) : null;
    const now = g ? (g.kind === 'abs' ? 'abs' : `${g.kind}${g.n ?? 1}`) : t('none');
    setText(this.summary, count === 1 ? `${t('Centre group')}: ${now}` : `${count} ${t('centres')}`);
    const groups = (l?.frag.stereo_groups ?? []).filter((x) => x.kind !== 'abs').map((x) => `${x.kind}${x.n ?? 1}`);
    patchList(this.chips, groups, {
      key: (k) => k,
      create: (k) => {
        const b = el<HTMLButtonElement>(`<button class="fc-chip fc-chip-${k.startsWith('and') ? 'and' : 'or'}" type="button" role="listitem" translate="no"></button>`);
        setText(b, k);
        b.title = t('Add the selected centres to this group');
        return b;
      },
      update: () => undefined,
    });
    setHidden(this.chips, !groups.length);
    setDisabled(this.apply, !count);
    setDisabled(this.clear, !l || !l.atoms.some((a) => l.frag.stereo_groups?.some((x) => x.atoms?.includes(a))));
  }
}

let popover: StereoPopover | null = null;

export function openStereoPopover(x: number, y: number, host: StereoPopoverHost): void {
  popover ??= new StereoPopover();
  popover.open(x, y, host);
}

export function closeStereoPopover(): void { popover?.close(); }

export const stereoPopoverOpen = (): boolean => !!popover?.isOpen;
