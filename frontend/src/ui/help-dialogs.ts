import { HOVER_KEY_MAP } from '../canvas/tools/hotkeys';
import { commands, formatKeys, type CatalogueEntry } from '../commands/registry';
import { language, t } from '../i18n';
import { api } from '../io/api';
import { VERSION } from '../version';
import { brandMark } from './brand';
import { copyText, Dialog } from './dialogs';
import { el, escapeHtml, inTauri, patchList, q, setHidden, setHtml, setText } from './dom';
import { icon } from './icons';
import { THEMES, readChoice, readDensity } from './themes';
import { toast } from './toast';

const REPO = 'https://github.com/nodemode-dev/formchem';
const ISSUES = `${REPO}/issues/new`;
const LICENCE = `${REPO}/blob/main/LICENSE`;
const DOWNLOADS = 'https://formai.tools/download/?utm_source=github';
const h = (s: string): string => escapeHtml(t(s));
const kbd = (combo: string): string => `<kbd class="fc-key">${escapeHtml(formatKeys(combo))}</kbd>`;
const link = (href: string, text: string): string => `<a href="${href}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;

const errors: string[] = [];
let watching = false;

export function noteError(text: string): void {
  errors.push(`${new Date().toISOString()} ${text}`.slice(0, 2000));
  if (errors.length > 50) errors.splice(0, errors.length - 50);
}

export function watchErrors(): void {
  if (watching) return;
  watching = true;
  window.addEventListener('error', (e) => noteError(`${e.message || 'error'}${e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : ''}`));
  window.addEventListener('unhandledrejection', (e) => {
    const r: unknown = e.reason;
    noteError(`unhandled: ${r instanceof Error ? r.message : String(r)}`);
  });
}

type EngineVersion = { version?: string; python?: string; platform?: string; rdkit?: string | null; indigo?: string | null };

function engineVersion(): Promise<EngineVersion | null> {
  return api.version().then((v) => v as EngineVersion).catch(() => null);
}

function osName(): string {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return nav.userAgentData?.platform || navigator.platform || 'unknown';
}

export async function systemInfoText(): Promise<string> {
  const v = await engineVersion();
  const c = readChoice();
  return [
    `FormChem ${VERSION}${inTauri() ? ' (desktop app)' : ' (browser)'}`,
    v ? `Engine ${v.version ?? '?'} · Python ${v.python ?? '?'} · ${v.platform ?? '?'}` : 'Engine: offline',
    `RDKit ${v?.rdkit ?? 'not found'} · Indigo ${v?.indigo ?? 'not found'}`,
    `OS ${osName()}`,
    `Browser ${navigator.userAgent}`,
    `Window ${window.innerWidth} x ${window.innerHeight} at ${window.devicePixelRatio}x`,
    `Language ${language()}`,
    `Theme ${THEMES[c.theme]?.label ?? c.theme} · accent ${c.accentColor} · density ${readDensity()}`,
  ].join('\n');
}

function copyWithToast(text: string, done: string): void {
  void copyText(text).then((ok) => toast(ok ? done : t('Could not copy. Select the text and copy it yourself.'), ok ? 'info' : 'error'));
}

class HelpDialog extends Dialog {
  constructor() {
    super(t('FormChem Help'), 560);
    this.body.appendChild(el(`<div class="fc-dlg-stack">
<div class="fc-dlg-about">${brandMark(36)}<div><div class="fc-dlg-about-name">FormChem</div><div class="fc-note">${h('Version')} ${escapeHtml(VERSION)} · ${h('Chemical structure drawing in the FormAI family')}</div></div></div>
<section class="fc-dlg-section"><div class="fc-dlg-section-title">${h('Quick start')}</div><ol class="fc-dlg-steps">
<li><strong>${h('Home.')}</strong> ${h('The FormChem mark at the top left opens Home, where new drawings start and recent ones open.')}</li>
<li><strong>${h('Commands.')}</strong> ${h('Every command is in the menus and in the command palette')} ${kbd('Shift+Mod+P')}.</li>
<li><strong>${h('Terminal and Claude Code.')}</strong> ${h('Open a terminal with')} ${kbd('Mod+`')} ${h('or Claude Code with')} ${kbd('Shift+Mod+`')}.</li>
<li><strong>${h('Agents.')}</strong> ${h('Window > Agents and MCP connects Claude Code, Codex, OpenCode, Grok Build, Cursor and Antigravity to FormChem on this computer.')}</li>
<li><strong>${h('Preferences.')}</strong> ${h('Theme, language, drawing defaults and what may leave this computer are in Preferences')} ${kbd('Mod+,')}.</li>
</ol></section>
<section class="fc-dlg-section"><div class="fc-dlg-section-title">${h('Where things stand')}</div>
<p class="fc-text">${h('This version is the FormAI family shell. Drawing, chemistry checks, reactions, analysis and 3D arrive in the next versions; their menu items are shown but not yet available.')}</p>
<p class="fc-text">${h('Press')} ${kbd('Mod+/')} ${h('to see every keyboard shortcut.')}</p>
<p class="fc-text">${h('Source, issues and documentation:')} ${link(REPO, 'github.com/nodemode-dev/formchem')}</p>
</section></div>`));
    this.button(t('Close'), 'primary', () => this.close());
  }
}

const GROUP_ORDER = ['File', 'Edit', 'View', 'Insert', 'Structure', 'Reaction', 'Arrange', 'Analysis', '3D', 'Window', 'Extensions', 'Help'];
type KeyRowItem = { label: string; keys: string[]; note?: string };
type KeyItem = { key: string; group: string; cmd: CatalogueEntry | null; row?: KeyRowItem };

const HOVER_GROUPS = { atom: 'Keys on a hovered atom', bond: 'Keys on a hovered bond' } as const;
const CONFLICT_GROUP = 'Key conflicts';

function hoverTokens(keys: string): string[] {
  if (/\bto\b|letter/.test(keys)) return [keys];
  return keys.split(' ').filter(Boolean);
}

export function hoverRows(): KeyItem[] {
  const out: KeyItem[] = [];
  for (const target of ['atom', 'bond'] as const) {
    const g = HOVER_GROUPS[target];
    out.push({ key: `g:${g}`, group: g, cmd: null });
    HOVER_KEY_MAP.filter((r) => r.target === target).forEach((r, i) => out.push({ key: `h:${target}:${i}`, group: g, cmd: null, row: { label: r.action, keys: hoverTokens(r.keys) } }));
  }
  return out;
}

export function keyConflicts(all: CatalogueEntry[]): KeyRowItem[] {
  const hover = new Map<string, string[]>();
  for (const r of HOVER_KEY_MAP) for (const k of hoverTokens(r.keys)) if (/^[A-Z]$|^Shift\+[A-Z0-9]$/.test(k)) hover.set(k, [...(hover.get(k) ?? []), r.target === 'atom' ? t(`atom: ${t(r.action)}`) : t(`bond: ${t(r.action)}`)]);
  const byKey = new Map<string, string[]>();
  for (const c of all) for (const k of c.keys) byKey.set(k, [...(byKey.get(k) ?? []), c.label.replace(/\.\.\.$/, '')]);
  const out: KeyRowItem[] = [];
  for (const [k, labels] of byKey) {
    if (labels.length > 1) out.push({ label: labels.join(', '), keys: [k], note: t('Two commands share this key; only the first one runs.') });
    const h = hover.get(k);
    if (h) out.push({ label: `${labels.join(', ')} / ${h.join('; ')}`, keys: [k], note: t('Over an atom or bond the hover key wins; elsewhere the command runs.') });
  }
  return out;
}

class ShortcutsDialog extends Dialog {
  private readonly search: HTMLInputElement;
  private readonly table: HTMLElement;
  private readonly empty: HTMLElement;

  constructor() {
    super(t('Keyboard Shortcuts'), 620);
    const bar = el(`<label class="fc-search">${icon('search', 14)}<input type="search" spellcheck="false"></label>`);
    this.search = q<HTMLInputElement>(bar, 'input');
    this.search.placeholder = t('Search commands and keys');
    this.search.setAttribute('aria-label', t('Search shortcuts'));
    this.table = el('<div class="fc-dlg-keys" role="table"></div>');
    this.table.setAttribute('aria-label', t('Keyboard Shortcuts'));
    this.empty = el(`<p class="fc-note" hidden>${h('No command matches that search.')}</p>`);
    const hoverNote = el(`<p class="fc-note">${h('Single-letter tool keys act only when no atom or bond is under the pointer; over one, its hover key wins. The status bar says which will apply.')}</p>`);
    this.body.append(bar, hoverNote, this.table, this.empty);
    this.search.addEventListener('input', () => this.filter());
    this.button(t('Close'), 'primary', () => this.close());
    commands.onChange(() => { if (this.isOpen) this.fill(); });
  }

  show(): void {
    this.fill();
    this.search.value = '';
    this.filter();
    this.open(this.search);
  }

  private fill(): void {
    const all = commands.catalogue();
    const groups = [...GROUP_ORDER, ...new Set(all.map((c) => c.group || 'Other').filter((g) => !GROUP_ORDER.includes(g)))];
    const items: KeyItem[] = [];
    for (const g of groups) {
      const inGroup = all.filter((c) => (c.group || 'Other') === g);
      if (!inGroup.length) continue;
      items.push({ key: `g:${g}`, group: g, cmd: null });
      for (const c of inGroup) items.push({ key: `c:${c.id}`, group: g, cmd: c });
    }
    items.push(...hoverRows());
    const clashes = keyConflicts(all);
    if (clashes.length) {
      items.push({ key: `g:${CONFLICT_GROUP}`, group: CONFLICT_GROUP, cmd: null });
      clashes.forEach((r, i) => items.push({ key: `x:${i}:${r.keys[0]}`, group: CONFLICT_GROUP, cmd: null, row: r }));
    }
    patchList(this.table, items, {
      key: (i) => i.key,
      create: (i) => {
        const n = i.cmd || i.row ? el('<div class="fc-dlg-key-row" role="row"><span class="fc-dlg-key-icon" role="cell"></span><span class="fc-dlg-key-label" role="cell"></span><span class="fc-dlg-key-combos" role="cell"></span></div>') : el('<div class="fc-dlg-key-head" role="row"></div>');
        this.fillRow(n, i);
        return n;
      },
      update: (n, i) => this.fillRow(n, i),
    });
  }

  private fillRow(n: HTMLElement, i: KeyItem): void {
    n.dataset.group = i.group;
    if (i.row) {
      const shown = i.row.keys.map((k) => (/^[A-Za-z]+\+/.test(k) ? formatKeys(k) : k));
      setHtml(q(n, '.fc-dlg-key-icon'), '', '');
      setText(q(n, '.fc-dlg-key-label'), i.row.note ? `${t(i.row.label)} (${i.row.note})` : t(i.row.label));
      setHtml(q(n, '.fc-dlg-key-combos'), shown.map((k) => `<kbd class="fc-key">${escapeHtml(k)}</kbd>`).join(''), shown.join('|'));
      n.classList.toggle('is-unbound', false);
      n.classList.toggle('is-later', false);
      n.dataset.search = `${i.row.label} ${i.group} ${shown.join(' ')}`.toLowerCase();
      return;
    }
    if (!i.cmd) { setText(n, t(i.group)); return; }
    const label = i.cmd.label.replace(/\.\.\.$/, '');
    const shown = i.cmd.keys.map((k) => formatKeys(k));
    setHtml(q(n, '.fc-dlg-key-icon'), i.cmd.icon ? icon(i.cmd.icon, 14) : '', i.cmd.icon ?? '');
    setText(q(n, '.fc-dlg-key-label'), label);
    setHtml(q(n, '.fc-dlg-key-combos'), shown.map((k) => `<kbd class="fc-key">${escapeHtml(k)}</kbd>`).join(''), shown.join('|'));
    n.classList.toggle('is-unbound', !shown.length);
    n.classList.toggle('is-later', !i.cmd.enabled);
    n.dataset.search = `${label} ${i.cmd.id} ${i.group} ${shown.join(' ')} ${i.cmd.keys.join(' ')}`.toLowerCase();
  }

  private filter(): void {
    const qy = this.search.value.trim().toLowerCase();
    const visible = new Map<string, number>();
    for (const n of Array.from(this.table.children) as HTMLElement[]) {
      if (!n.classList.contains('fc-dlg-key-row')) continue;
      const ok = !qy || (n.dataset.search ?? '').includes(qy);
      setHidden(n, !ok);
      if (ok) visible.set(n.dataset.group ?? '', (visible.get(n.dataset.group ?? '') ?? 0) + 1);
    }
    for (const n of Array.from(this.table.children) as HTMLElement[]) if (n.classList.contains('fc-dlg-key-head')) setHidden(n, !visible.get(n.dataset.group ?? ''));
    setHidden(this.empty, visible.size > 0);
  }
}

const NEWS_020: Array<[string, string]> = [
  ['The FormAI family shell.', 'A title bar with menus, Undo and Redo, a command palette and a status bar, as in the other Form apps.'],
  ['Home.', 'Start a new drawing or open a recent one from the Home page.'],
  ['Preferences.', 'Eight sections, from theme and language to drawing, chemistry, 3D, files, network and plugins. Theme and accent follow the other Form apps.'],
  ['Terminal and Claude Code.', 'A terminal dock with Claude Code one key away.'],
  ['Agents and MCP.', 'Claude Code, Codex, OpenCode, Grok Build, Cursor and Antigravity connect to FormChem on this computer, only when you allow them.'],
  ['Extensions.', 'Extensions from FormPortal load into a side panel.'],
  ['Help.', 'Keyboard Shortcuts, System Info and Report an Issue.'],
];

class WhatsNewDialog extends Dialog {
  constructor() {
    super(t('What\'s New'), 520);
    this.body.appendChild(el(`<div class="fc-dlg-stack">
<div class="fc-dlg-about">${brandMark(28)}<div class="fc-dlg-about-name">FormChem ${escapeHtml(VERSION)}</div></div>
<section class="fc-dlg-section"><div class="fc-dlg-section-title">${h('In this version')}</div>
<ul class="fc-dlg-news">${NEWS_020.map(([head, text]) => `<li>${icon('check', 14)}<span><strong>${h(head)}</strong> ${h(text)}</span></li>`).join('')}</ul></section>
<p class="fc-note">${h('Drawing structures arrives in the next version.')}</p></div>`));
    this.button(t('Close'), 'primary', () => this.close());
  }
}

class SystemInfoDialog extends Dialog {
  private readonly out = el<HTMLElement>('<pre class="fc-sysinfo" tabindex="0"></pre>');

  constructor() {
    super(t('System Info'), 560);
    this.out.setAttribute('aria-label', t('System Info'));
    this.body.appendChild(this.out);
    this.button(t('Copy'), 'ghost', () => copyWithToast(this.out.textContent ?? '', t('Copied the system information.')));
    this.button(t('Close'), 'primary', () => this.close());
  }

  show(): void {
    if (!this.out.textContent) setText(this.out, t('Reading the system information...'));
    this.open();
    void systemInfoText().then((text) => setText(this.out, text));
  }
}

class ReportIssueDialog extends Dialog {
  private readonly what = el<HTMLTextAreaElement>('<textarea class="fc-input" rows="3"></textarea>');
  private readonly diag = el<HTMLTextAreaElement>('<textarea class="fc-input fc-sysinfo" rows="12" spellcheck="false"></textarea>');

  constructor() {
    super(t('Report an Issue'), 600);
    this.what.placeholder = t('What happened, and what did you expect?');
    this.body.append(el(`<p class="fc-note">${h('Nothing is sent from here. Read the report, remove anything private, then open the issue page: the report is filled in for you.')}</p>`));
    this.field(t('What happened'), this.what).classList.add('is-stack');
    this.field(t('Diagnostics'), this.diag).classList.add('is-stack');
    this.button(t('Copy Report'), 'ghost', () => copyWithToast(this.report(), t('Copied the report.'))).classList.add('fc-btn-apart');
    this.button(t('Close'), 'ghost', () => this.close());
    this.button(t('Open Issue Page'), 'primary', () => this.openIssue());
  }

  private report(): string {
    const what = this.what.value.trim();
    return `${what ? `${what}\n\n` : ''}\`\`\`\n${this.diag.value.trim()}\n\`\`\``;
  }

  private openIssue(): void {
    let body = this.report();
    if (body.length > 6000) body = `${body.slice(0, 5990)}\n...\n\`\`\``;
    const title = this.what.value.trim().split('\n')[0].slice(0, 120);
    const url = `${ISSUES}?${new URLSearchParams({ title, body }).toString()}`;
    window.open(url, '_blank', 'noopener');
  }

  async show(): Promise<void> {
    this.open(this.what);
    const info = await systemInfoText();
    const log = errors.length ? errors.join('\n') : 'No errors this session.';
    const text = `${info}\n\nSession errors:\n${log}`;
    if (this.diag.value !== text) this.diag.value = text;
  }
}

class AboutDialog extends Dialog {
  private readonly engine = el('<p class="fc-note"></p>');
  private readonly notices: HTMLDetailsElement;
  private readonly noticesText: HTMLElement;
  private noticesLoaded = false;

  constructor() {
    super(t('About FormChem'), 460);
    this.body.appendChild(el(`<div class="fc-dlg-about">${brandMark(40)}<div><div class="fc-dlg-about-name">FormChem ${escapeHtml(VERSION)}</div><div class="fc-dlg-about-tag">${h('Chemical structure drawing in the FormAI family')}</div></div></div>`));
    this.body.appendChild(this.engine);
    this.body.appendChild(el(`<p class="fc-note">${h('Source:')} ${link(REPO, 'github.com/nodemode-dev/formchem')} · ${h('Downloads:')} ${link(DOWNLOADS, 'formai.tools/download')}</p>`));
    this.body.appendChild(el(`<p class="fc-note">${h('Apache License 2.0.')} Copyright 2026 NodeAgentc, Inc. · ${link(LICENCE, t('Licence'))}</p>`));
    this.body.appendChild(el(`<p class="fc-note">${h('Credits: FormChem is built on open-source components. Each one with its licence is listed in NOTICE.md beside the app.')}</p>`));
    this.body.appendChild(el(`<details class="fc-dlg-notices"><summary>${h('Data sources')}</summary><ul class="fc-note">${[
      'Standard atomic weights: CIAAW 2024 (Atomic Weights 2021, Gd, Lu and Zr revised 2024)',
      'NMR shift increments: FormChem 0.9.0, own data',
      'IR band table: FormChem 0.14.0, textbook ranges',
      'EI fragment rules: FormChem 0.14.0',
      'Solvent residual peaks: Fulmer et al., Organometallics 2010, 29, 2176',
      'Liquid densities: FormChem 0.14.0, handbook values',
      'Periodic table data: PubChem (NCBI), public domain; physical constants: CODATA 2022',
    ].map((s) => `<li>${h(s)}</li>`).join('')}</ul></details>`));
    this.notices = el<HTMLDetailsElement>(`<details class="fc-dlg-notices"><summary>${h('Third-party notices')}</summary><pre class="fc-dlg-notices-text" tabindex="0"></pre></details>`);
    this.noticesText = q(this.notices, '.fc-dlg-notices-text');
    this.notices.addEventListener('toggle', () => { if (this.notices.open) this.loadNotices(); });
    this.body.appendChild(this.notices);
    this.button(t('Close'), 'primary', () => this.close());
  }

  private loadNotices(): void {
    if (this.noticesLoaded) return;
    this.noticesLoaded = true;
    setText(this.noticesText, t('Loading the notices...'));
    void api.request('/api/notices')
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((text) => setText(this.noticesText, text))
      .catch(() => { this.noticesLoaded = false; setText(this.noticesText, t('The third-party notices are not in this build. NOTICE.md in the source lists them.')); });
  }

  show(): void {
    if (!this.engine.textContent) setText(this.engine, t('Asking the engine...'));
    this.open();
    void engineVersion().then((v) => setText(this.engine, v
      ? `${t('Engine')} ${v.version ?? '?'} · Python ${v.python ?? '?'} · RDKit ${v.rdkit ?? t('not found')} · Indigo ${v.indigo ?? t('not found')}`
      : t('Engine offline. Start it with ./formchem boot.')));
  }
}

let helpDlg: HelpDialog | null = null;
let keysDlg: ShortcutsDialog | null = null;
let newsDlg: WhatsNewDialog | null = null;
let infoDlg: SystemInfoDialog | null = null;
let reportDlg: ReportIssueDialog | null = null;
let aboutDlg: AboutDialog | null = null;

export function helpDialog(): void { helpDlg ??= new HelpDialog(); helpDlg.open(); }
export function shortcutsDialog(): void { keysDlg ??= new ShortcutsDialog(); keysDlg.show(); }
export function whatsNewDialog(): void { newsDlg ??= new WhatsNewDialog(); newsDlg.open(); }
export function systemInfoDialog(): void { infoDlg ??= new SystemInfoDialog(); infoDlg.show(); }
export function reportIssueDialog(): void { reportDlg ??= new ReportIssueDialog(); void reportDlg.show(); }
export function aboutDialog(): void { aboutDlg ??= new AboutDialog(); aboutDlg.show(); }
export function openGitHub(): void { window.open(REPO, '_blank', 'noopener'); }
