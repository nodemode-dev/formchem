import { darkPageOn, onDarkPage, setDarkPage } from '../../canvas/dark-page';
import {
  clampSpacing, formatLength, gridShown, isGridStrength, isGridType, MAJOR_MAX, onGridChange, PT_PER, setGridShown, setSnap, setWindowGrid, snapOn,
  SQUARE_SPACING, windowGrid, withType, type FullGridSpec,
} from '../../canvas/grid';
import type { Units } from '../../engine/model';
import { commands } from '../../commands/registry';
import { setLanguage, storedLanguage, t } from '../../i18n';
import { reloadWindow } from '../../io/reload';
import { entryStatus, setEntry } from '../desktop-entry';
import { readDesktopTitlebar, setDesktopTitlebar } from '../titlebar-mode';
import { confirmAction, Dialog, segOn, segSet } from '../dialogs';
import { el, q, qa, setAttr, setChecked, setClass, setDisabled, setHidden, setText, setValue } from '../dom';
import { icon } from '../icons';
import { keepInside, movable, railKeys } from '../prefs-frame';
import { SETTINGS_EVENT, THEMES, applyDensity, readChoice, readDensity, setAccent, setTheme, type Density } from '../themes';
import { toast } from '../toast';
import { readScale, setScale, UI_SCALE_EVENT } from '../ui-scale';
import { railIcon } from './icons';
import { SECTIONS, sectionBodies } from './sections';
import { mountXtbPrefs, type XtbPrefs } from './xtb';
import {
  PREFS_EVENT, RAIL_KEY, agentsAllowed, claudeStatus, drawStyleNumbers, errText, isPrefKey, loadSettings, local,
  pref, resetAll, saveSettings, sealBroken, setAgentsAllowed, setLocal, settingsLoaded, settingsNow, str,
} from './store';

class PreferencesDialog extends Dialog {
  private readonly nav = el('<div class="fc-prefs-nav" role="tablist"></div>');
  private readonly sections = new Map<string, HTMLElement>();
  private readonly pages: HTMLElement;
  private readonly themes: HTMLElement;
  private readonly themeName: HTMLElement;
  private readonly accents: HTMLElement;
  private readonly color: HTMLInputElement;
  private readonly lang: HTMLSelectElement;
  private readonly density: HTMLElement;
  private readonly scaleSeg: HTMLElement;
  private readonly scaleCustom: HTMLInputElement;
  private readonly agents: HTMLInputElement;
  private readonly seal: HTMLElement;
  private readonly claude: HTMLElement;
  private readonly prefInputs: Array<HTMLInputElement | HTMLSelectElement>;
  private readonly claudeFields: HTMLInputElement[];
  private readonly programFields: HTMLInputElement[];
  private readonly titlebar: HTMLInputElement;
  private readonly entry: HTMLInputElement;
  private readonly darkPage: HTMLInputElement;
  private readonly xtb: XtbPrefs;
  private readonly grid: { shown: HTMLInputElement; snap: HTMLInputElement; type: HTMLSelectElement; bond: HTMLInputElement; spacing: HTMLInputElement; unit: HTMLSelectElement; major: HTMLInputElement; strength: HTMLSelectElement };
  private gridUnit: Units = 'pt';
  private readonly wire:{ rail: HTMLElement; port: HTMLElement; shade: SVGPathElement; line: SVGPathElement };
  private current = '';
  private spyRaf = 0;
  private wireRaf = 0;
  private spyMuted = 0;
  private wireD = '';
  private portY = -1;
  private readonly place: () => void;

  constructor() {
    super(t('Preferences'), 560);
    setAttr(this.nav, 'aria-label', t('Preference sections'));
    const bodies = sectionBodies();
    const box = el('<div class="fc-prefs-pages"></div>');
    for (const s of SECTIONS) {
      const label = t(s.label);
      const tab = el<HTMLButtonElement>(`<button class="fc-prefs-railtab" type="button" role="tab" aria-selected="false"><span class="fc-prefs-tabicon">${railIcon(s.icon, 18)}</span><span class="fc-prefs-tablabel"></span></button>`);
      tab.dataset.section = s.id;
      tab.title = label;
      setText(q(tab, '.fc-prefs-tablabel'), label);
      tab.addEventListener('click', () => this.showSection(s.id, 'smooth'));
      this.nav.appendChild(tab);
      const page = el(`<section class="fc-prefs-sec" role="tabpanel"><button class="fc-prefs-sechead" type="button" aria-expanded="true"><span class="fc-prefs-secicon">${railIcon(s.icon, 16)}</span><span class="fc-prefs-seclabel"></span><span class="fc-prefs-chev">${icon('chevronDown', 16)}</span></button><div class="fc-prefs-secbody">${bodies[s.id] ?? ''}</div></section>`);
      page.dataset.section = s.id;
      setText(q(page, '.fc-prefs-seclabel'), label);
      q(page, '.fc-prefs-sechead').addEventListener('click', () => this.foldSection(s.id));
      box.appendChild(page);
      this.sections.set(s.id, page);
    }
    this.body.classList.add('fc-prefs');
    this.body.appendChild(box);
    this.pages = box;
    this.frame.classList.add('fc-prefs-dlg');
    this.head.prepend(el(`<span class="fc-prefs-headicon">${icon('settings', 16)}</span>`));

    let collapsed = local(RAIL_KEY) === '1';
    const fold = el<HTMLButtonElement>(`<button class="fc-prefs-fold" type="button">${railIcon('pfFold', 16)}</button>`);
    const paintRail = (): void => {
      const label = collapsed ? t('Expand tabs') : t('Collapse tabs');
      setClass(this.frame, 'is-rail-collapsed', collapsed);
      setAttr(fold, 'title', label);
      setAttr(fold, 'aria-label', label);
      setAttr(fold, 'aria-expanded', String(!collapsed));
    };
    fold.addEventListener('click', () => {
      collapsed = !collapsed;
      setLocal(RAIL_KEY, collapsed ? '1' : '0');
      paintRail();
      this.queueWire();
    });
    paintRail();
    const rail = el('<div class="fc-prefs-rail"></div>');
    rail.append(this.nav, fold);
    const wireSvg = el('<svg class="fc-prefs-wire" aria-hidden="true"><path class="fc-prefs-wire-shade"></path><path class="fc-prefs-wire-line"></path></svg>');
    const port = el('<span class="fc-prefs-port" aria-hidden="true"></span>');
    this.frame.append(rail, wireSvg, port);
    this.wire = { rail, port, shade: q<SVGPathElement>(wireSvg, '.fc-prefs-wire-shade'), line: q<SVGPathElement>(wireSvg, '.fc-prefs-wire-line') };
    box.addEventListener('scroll', () => this.queueSpy(), { passive: true });
    new ResizeObserver(() => this.queueWire()).observe(this.frame);
    window.addEventListener('resize', () => this.queueWire());
    railKeys(this.nav, (id) => this.showSection(id, 'smooth'));
    keepInside(this.scrim, this.frame, () => this.close());
    this.place = movable(this.frame, this.head, 'formchem.prefsSpot');
    this.onClose = () => this.expandGears(false);

    this.themes = q(box, '.fc-prefs-themes');
    this.themeName = q(box, '.fc-prefs-theme-name');
    this.accents = q(box, '.fc-prefs-accents');
    this.color = q<HTMLInputElement>(box, '.fc-prefs-color input');
    this.lang = q<HTMLSelectElement>(box, '.fc-prefs-lang');
    this.density = q(box, '[data-seg="density"]');
    this.scaleSeg = q(box, '[data-seg="uiScale"]');
    this.scaleCustom = q<HTMLInputElement>(box, '[data-ui-scale]');
    this.agents = q<HTMLInputElement>(box, '[data-agents]');
    this.seal = q(box, '.fc-prefs-seal');
    this.claude = q(box, '.fc-prefs-claude');
    this.titlebar = q<HTMLInputElement>(box, '[data-local="desktopTitlebar"]');
    this.entry = q<HTMLInputElement>(box, '[data-local="desktopEntry"]');
    this.darkPage = q<HTMLInputElement>(box, '[data-local="darkPage"]');
    const gf = <T extends HTMLElement>(k: string): T => q<T>(box, `[data-grid="${k}"]`);
    this.grid = {
      shown: q<HTMLInputElement>(box, '[data-local="gridShown"]'), snap: q<HTMLInputElement>(box, '[data-local="snapToGrid"]'),
      type: gf<HTMLSelectElement>('type'), bond: gf<HTMLInputElement>('bond'), spacing: gf<HTMLInputElement>('spacing'), unit: gf<HTMLSelectElement>('unit'),
      major: gf<HTMLInputElement>('major'), strength: gf<HTMLSelectElement>('strength'),
    };
    this.prefInputs = qa<HTMLInputElement | HTMLSelectElement>(box, '[data-pref]');
    this.claudeFields = qa<HTMLInputElement>(box, '[data-c]');
    this.programFields = qa<HTMLInputElement>(box, '[data-p]');
    for (const b of qa<HTMLElement>(this.themes, '[data-theme-id]')) setAttr(b, 'aria-label', b.title);
    void readDesktopTitlebar().then((s) => { setChecked(this.titlebar, s?.desktop === true); setHidden(q(box, '[data-linux-only]'), s?.setting !== true); });
    void entryStatus().then((s) => { setChecked(this.entry, s?.enabled === true); setHidden(q(box, '[data-appimage-only]'), s?.appimage !== true); });

    this.button(t('Done'), 'primary', () => this.close());
    this.wireLook();
    this.wirePrefs();
    this.wireGrid();
    this.wirePlugins();
    this.xtb = mountXtbPrefs(box);
    q<HTMLButtonElement>(box, '[data-reset]').addEventListener('click', () => void this.reset());
    box.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-run]')?.dataset.run;
      if (id && commands.has(id)) { this.close(); commands.run(id); }
    });
    document.addEventListener(SETTINGS_EVENT, () => { if (this.isOpen) this.syncLook(); });
    document.addEventListener(PREFS_EVENT, () => { if (this.isOpen) this.syncPrefs(); });
    commands.onChange(() => { if (this.isOpen) this.syncRuns(); });
  }

  private expandGears(on: boolean): void {
    for (const b of qa<HTMLElement>(document.body, '[data-prefs-open]')) setAttr(b, 'aria-expanded', String(on));
  }

  private wireLook(): void {
    this.themes.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-theme-id]')?.dataset.themeId;
      if (id && THEMES[id]) { setTheme(id); this.syncLook(); }
    });
    this.accents.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-accent]')?.dataset.accent;
      if (a) { setAccent(a); this.syncLook(); }
    });
    this.color.addEventListener('input', () => { setAccent(this.color.value); this.syncLook(); });
    this.lang.addEventListener('change', () => setLanguage(this.lang.value));
    segOn(this.density, (v) => { const d: Density = v === 'compact' || v === 'comfortable' ? v : 'standard'; applyDensity(d); segSet(this.density, d); });
    segOn(this.scaleSeg, (v) => { void setScale(Number(v)); });
    this.scaleCustom.addEventListener('change', () => {
      const pct = Number(this.scaleCustom.value);
      if (Number.isFinite(pct) && this.scaleCustom.value.trim() !== '') void setScale(pct / 100);
      else this.syncScale(readScale());
    });
    document.addEventListener(UI_SCALE_EVENT, () => this.syncScale(readScale()));
    this.titlebar.addEventListener('change', () => {
      void setDesktopTitlebar(this.titlebar.checked).then((s) => {
        if (!s) { toast(t('FormChem could not change its titlebar setting.'), 'error'); return; }
        setChecked(this.titlebar, s.desktop);
        toast(t('The titlebar changes the next time FormChem starts.'));
      });
    });
    this.entry.addEventListener('change', () => {
      const on = this.entry.checked;
      void setEntry(on).then(async (ok) => {
        if (!ok) toast(t('FormChem could not change your applications menu.'), 'error');
        setChecked(this.entry, (await entryStatus())?.enabled === true);
      });
    });
    this.darkPage.addEventListener('change', () => { setDarkPage(this.darkPage.checked); });
    onDarkPage((on) => setChecked(this.darkPage, on));
  }

  private wirePrefs(): void {
    for (const input of this.prefInputs) {
      input.addEventListener('change', () => {
        const key = input.dataset.pref ?? '';
        if (!isPrefKey(key)) return;
        let value: boolean | number | string;
        if (input instanceof HTMLInputElement && input.type === 'checkbox') value = input.checked;
        else if (input.dataset.num !== undefined) {
          const n = Number.parseFloat(input.value);
          if (!Number.isFinite(n)) { this.syncPrefs(); return; }
          value = n;
        } else value = input.value;
        const patch = key === 'drawStyle' ? { drawStyle: value, ...drawStyleNumbers(String(value)) } : { [key]: value };
        void saveSettings(patch).catch((e) => { toast(`${t('Could not save the preference:')} ${t(errText(e))}`, 'error'); this.syncPrefs(); });
      });
    }
  }

  private wireGrid(): void {
    const g = this.grid;
    const save = (patch: Partial<FullGridSpec>): void => { setWindowGrid({ ...windowGrid(), ...patch }); };
    const typed = (): number | null => {
      const n = Number.parseFloat(g.spacing.value);
      return Number.isFinite(n) && n > 0 ? clampSpacing(n * PT_PER[this.gridUnit]) : null;
    };
    g.shown.addEventListener('change', () => { setGridShown(g.shown.checked); });
    g.snap.addEventListener('change', () => { setSnap(g.snap.checked); });
    g.type.addEventListener('change', () => { if (isGridType(g.type.value)) setWindowGrid(withType(windowGrid(), g.type.value)); });
    g.bond.addEventListener('change', () => save({ spacing: g.bond.checked ? 'bond' : typed() ?? SQUARE_SPACING }));
    g.spacing.addEventListener('change', () => { const pt = typed(); if (pt === null) this.syncGrid(); else save({ spacing: pt }); });
    g.unit.addEventListener('change', () => { this.gridUnit = g.unit.value as Units; this.syncGrid(); });
    g.major.addEventListener('change', () => {
      const n = Number.parseInt(g.major.value, 10);
      if (Number.isInteger(n) && n >= 0 && n <= MAJOR_MAX) save({ major: n });
      else this.syncGrid();
    });
    g.strength.addEventListener('change', () => { if (isGridStrength(g.strength.value)) save({ strength: g.strength.value }); });
    onGridChange(() => { if (this.isOpen) this.syncGrid(); });
  }

  private syncGrid(): void {
    const g = this.grid, s = windowGrid();
    const bond = s.spacing === 'bond';
    setChecked(g.shown, gridShown());
    setChecked(g.snap, snapOn());
    setValue(g.type, s.type);
    setChecked(g.bond, bond);
    setValue(g.unit, this.gridUnit);
    setValue(g.spacing, formatLength(bond ? pref('bondLength') : (s.spacing as number), this.gridUnit));
    setDisabled(g.spacing, bond);
    setValue(g.major, String(s.major));
    setDisabled(g.major, s.type === 'hex' || s.type === 'hex-dots');
    setValue(g.strength, s.strength);
  }

  private wirePlugins(): void {
    this.agents.addEventListener('change', () => {
      const on = this.agents.checked;
      void setAgentsAllowed(on).catch((e) => { toast(`${t('Could not change agent access:')} ${t(errText(e))}`, 'error'); void this.syncAgents(); });
    });
    for (const f of this.claudeFields) f.addEventListener('change', () => {
      const claude = Object.fromEntries(this.claudeFields.map((x) => [x.dataset.c ?? '', x.value.trim()]));
      void saveSettings({ claude }).then(() => this.syncClaude()).catch((e) => toast(`${t('Could not save the preference:')} ${t(errText(e))}`, 'error'));
    });
    for (const f of this.programFields) f.addEventListener('change', () => {
      void saveSettings({ [f.dataset.p ?? '']: f.value.trim() }).catch((e) => toast(`${t('Could not save the preference:')} ${t(errText(e))}`, 'error'));
    });
  }

  private async reset(): Promise<void> {
    const ok = await confirmAction(t('Reset all preferences?'), t('Every preference kept in this window and in the engine goes back to how FormChem comes. Drawings and the library are kept. FormChem reloads.'), t('Reset'), true);
    if (!ok) return;
    await resetAll();
    reloadWindow();
  }

  private syncLook(): void {
    const c = readChoice();
    for (const b of qa<HTMLElement>(this.themes, '[data-theme-id]')) {
      const id = b.dataset.themeId ?? '';
      const on = id === c.theme;
      setClass(b, 'is-active', on);
      setAttr(b, 'aria-pressed', String(on));
      const border = on ? c.accentColor : THEMES[id]?.vars['--border-color'] ?? '';
      if (b.style.borderColor !== border) b.style.borderColor = border;
    }
    setText(this.themeName, THEMES[c.theme]?.label ?? '');
    for (const b of qa<HTMLElement>(this.accents, '[data-accent]')) setClass(b, 'is-chosen', b.dataset.accent?.toLowerCase() === c.accentColor.toLowerCase());
    if (/^#[0-9a-f]{6}$/i.test(c.accentColor)) setValue(this.color, c.accentColor);
    setValue(this.lang, storedLanguage());
    segSet(this.density, readDensity());
    this.syncScale(readScale());
    setChecked(this.darkPage, darkPageOn());
  }

  private syncScale(scale: number): void {
    segSet(this.scaleSeg, String(scale));
    const pct = String(Math.round(scale * 100));
    if (this.scaleCustom.value !== pct && document.activeElement !== this.scaleCustom) setValue(this.scaleCustom, pct);
  }

  private syncPrefs(): void {
    for (const input of this.prefInputs) {
      const key = input.dataset.pref ?? '';
      if (!isPrefKey(key)) continue;
      const v = pref(key);
      if (input instanceof HTMLInputElement && input.type === 'checkbox') setChecked(input, v === true);
      else setValue(input, String(v));
    }
    const s = settingsNow();
    const cl = (s.claude && typeof s.claude === 'object' ? s.claude : {}) as Record<string, unknown>;
    for (const f of this.claudeFields) setValue(f, str(cl[f.dataset.c ?? '']));
    for (const f of this.programFields) setValue(f, str(s[f.dataset.p ?? '']));
    setHidden(this.seal, !sealBroken());
    void this.syncAgents();
  }

  private async syncAgents(): Promise<void> {
    setChecked(this.agents, await agentsAllowed().catch(() => false));
  }

  private syncRuns(): void {
    for (const r of qa<HTMLElement>(this.pages, '[data-row]')) {
      const id = r.dataset.row ?? '';
      setHidden(r, !commands.has(id));
      const b = r.querySelector<HTMLButtonElement>('[data-run]');
      if (b) setDisabled(b, !commands.enabled(id));
    }
  }

  private syncClaude(): void {
    void claudeStatus().then((s) => {
      if (!s) { setText(this.claude, t('The engine did not say. Start FormChem\'s engine and open Preferences again.')); return; }
      setText(this.claude, s.installed ? `Claude Code ${s.version ?? ''} ${t('at')} ${s.path ?? ''}${s.binNote ? `. ${s.binNote}` : ''}` : t('Not found. Install it from claude.com/claude-code and run claude once to sign in.'));
    });
  }

  private showSection(id: string, scroll: ScrollBehavior | null = null): void {
    if (!this.sections.has(id)) return;
    this.markSection(id);
    if (scroll) this.scrollToSection(id, scroll);
  }

  private markSection(id: string): void {
    if (this.current === id) return;
    this.current = id;
    for (const [n, page] of this.sections) setClass(page, 'is-current', n === id);
    for (const tab of Array.from(this.nav.children) as HTMLElement[]) {
      const on = tab.dataset.section === id;
      setClass(tab, 'is-active', on);
      setAttr(tab, 'aria-selected', String(on));
      setAttr(tab, 'tabindex', on ? '0' : '-1');
    }
    this.queueWire();
  }

  private scrollToSection(id: string, behavior: ScrollBehavior): void {
    const sec = this.sections.get(id);
    if (!sec) return;
    if (sec.classList.contains('is-folded')) this.foldSection(id);
    const top = sec.getBoundingClientRect().top - this.pages.getBoundingClientRect().top + this.pages.scrollTop - 12;
    this.spyMuted = performance.now() + 700;
    this.pages.scrollTo({ top, behavior });
  }

  private foldSection(id: string): void {
    const sec = this.sections.get(id);
    if (!sec) return;
    const folded = !sec.classList.contains('is-folded');
    setClass(sec, 'is-folded', folded);
    setHidden(q(sec, '.fc-prefs-secbody'), folded);
    setAttr(q(sec, '.fc-prefs-sechead'), 'aria-expanded', String(!folded));
    this.queueWire();
    this.queueSpy();
  }

  private queueSpy(): void {
    if (this.spyRaf) return;
    this.spyRaf = requestAnimationFrame(() => {
      this.spyRaf = 0;
      const pages = this.pages;
      if (!pages.clientHeight || performance.now() < this.spyMuted) return;
      const edge = pages.getBoundingClientRect().top + 24;
      const ids = Array.from(this.sections.keys());
      let best = '', bestD = Infinity;
      if (pages.scrollHeight > pages.clientHeight + 4 && pages.scrollTop + pages.clientHeight >= pages.scrollHeight - 2) best = ids[ids.length - 1] ?? '';
      else for (const [n, sec] of this.sections) {
        const top = sec.getBoundingClientRect().top, d = top <= edge ? edge - top : top - edge + 100000;
        if (d < bestD) { bestD = d; best = n; }
      }
      if (best) this.markSection(best);
    });
  }

  private queueWire(): void {
    if (this.wireRaf) return;
    this.wireRaf = requestAnimationFrame(() => { this.wireRaf = 0; this.drawWire(); });
  }

  private drawWire(): void {
    const w = this.wire;
    if (!this.isOpen) return;
    const F = this.frame.getBoundingClientRect();
    const tab = this.nav.querySelector<HTMLElement>('.fc-prefs-railtab.is-active');
    if (!F.width || !tab) return;
    const N = this.nav.getBoundingClientRect();
    let T = tab.getBoundingClientRect();
    if (T.top < N.top || T.bottom > N.bottom) {
      this.nav.scrollTop += T.top < N.top ? T.top - N.top - 6 : T.bottom - N.bottom + 6;
      T = tab.getBoundingClientRect();
    }
    const R = w.rail.getBoundingClientRect(), H = this.head.getBoundingClientRect();
    const portY = Math.round(H.bottom - F.top), sx = Math.round(T.right - F.left), ty = Math.round(T.top - F.top + T.height / 2);
    const rr = R.right - F.left, trunk = Math.round(rr - rr * 0.45), dy = portY - ty, r = 10, dir = dy > 0 ? 1 : -1;
    const d = Math.abs(dy) < 2 * r ? `M ${sx} ${ty} H ${trunk} V ${portY} H -7` : `M ${sx} ${ty} H ${trunk - r} a ${r} ${r} 0 0 ${dir > 0 ? 1 : 0} ${r} ${dir * r} V ${portY - dir * r} a ${r} ${r} 0 0 ${dir > 0 ? 0 : 1} ${r} ${dir * r} H -7`;
    if (d !== this.wireD) { this.wireD = d; w.shade.setAttribute('d', d); w.line.setAttribute('d', d); }
    if (portY !== this.portY) { this.portY = portY; w.port.style.transform = `translateY(${portY}px)`; }
  }

  async show(section?: string): Promise<void> {
    const want = section && this.sections.has(section) ? section : '';
    if (!settingsLoaded()) await Promise.race([loadSettings(), new Promise((r) => window.setTimeout(r, 400))]);
    this.syncLook();
    this.syncPrefs();
    this.syncGrid();
    this.syncRuns();
    this.showSection(want || this.current || SECTIONS[0].id);
    this.open(this.themes.querySelector<HTMLElement>('.is-active'));
    this.place();
    this.expandGears(true);
    this.scrollToSection(want || this.current, 'auto');
    this.queueWire();
    void loadSettings(true).then(() => this.syncPrefs());
    this.syncClaude();
    void this.xtb.refresh();
  }
}

let prefsDlg: PreferencesDialog | null = null;

export function preferencesDialog(section?: string): void {
  prefsDlg ??= new PreferencesDialog();
  void prefsDlg.show(section);
}

export { setAgentHooks, PREFS_EVENT, pref, loadSettings, type AgentHooks } from './store';
