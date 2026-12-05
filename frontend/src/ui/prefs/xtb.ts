import { xtbApi, type ProgramFound, type XtbStatus } from '../../app/xtb-commands';
import { t } from '../../i18n';
import { escapeHtml, q, setAttr, setText, setValue } from '../dom';
import { toast } from '../toast';

const PROGRAMS = [
  { key: 'xtb', title: 'xtb', home: 'https://github.com/grimme-lab/xtb' },
  { key: 'crest', title: 'CREST', home: 'https://github.com/crest-lab/crest' },
] as const;

const h = (s: string): string => escapeHtml(t(s));

export function xtbPrefsHtml(): string {
  const rows = PROGRAMS.map((p) => `<label class="fc-field"><span translate="no">${escapeHtml(p.title)}</span><input class="fc-input" type="text" spellcheck="false" data-xtb="${p.key}" placeholder="${h('Found on PATH; or the full path to the program')}"></label>
<div class="fc-field"><span>${h('Found')}</span><span class="fc-note fc-prefs-note" data-xtb-found="${p.key}" translate="no">${h('Looking...')}</span></div>`).join('');
  const threads = `<label class="fc-field"><span>${h('Threads')}</span><span class="fc-prefs-num"><input class="fc-input" type="number" inputmode="numeric" min="1" max="256" step="1" data-xtb="threads"><span class="fc-prefs-unit">${h('per job, automatic when empty')}</span></span></label>`;
  const note = `<p class="fc-note fc-prefs-note">${h('xtb and CREST (LGPL-3.0) are not part of FormChem and are never downloaded by it. Install them yourself (github.com/grimme-lab/xtb, github.com/crest-lab/crest); FormChem runs them as separate programs for 3D > Optimise with xtb and Conformer Search with CREST.')}</p>`;
  return `<section class="fc-prefs-group" data-xtb-group><h3 class="fc-prefs-label">${h('Tight-Binding Programs')}</h3>${rows}${threads}${note}</section>`;
}

function line(f: ProgramFound): string {
  if (f.state === 'runs') return t(`${f.title} ${f.version ?? ''} (${f.path ?? ''})`);
  if (f.state === 'broken') return t(`${f.title} at ${f.path ?? ''} does not start`);
  if (f.state === 'bad_setting') return t('The path above is not a program that can run');
  return t(`Not found: install it from ${f.home}`);
}

export interface XtbPrefs { refresh(fresh?: boolean): Promise<void> }

export function mountXtbPrefs(root: HTMLElement): XtbPrefs {
  const group = q(root, '[data-xtb-group]');
  const input = (k: string): HTMLInputElement => q<HTMLInputElement>(group, `[data-xtb="${k}"]`);
  const found = (k: string): HTMLElement => q(group, `[data-xtb-found="${k}"]`);
  let busy = 0;

  const paint = (s: XtbStatus): void => {
    for (const p of PROGRAMS) {
      const f = s[p.key];
      setText(found(p.key), line(f));
      setAttr(found(p.key), 'title', f.state === 'runs' ? f.banner || null : t(f.message));
      setValue(input(p.key), s.settings[p.key]);
    }
    setValue(input('threads'), s.settings.threads ? String(s.settings.threads) : '');
    setAttr(input('threads'), 'placeholder', String(s.settings.threadsUsed));
  };

  const refresh = async (fresh = false): Promise<void> => {
    const mine = ++busy;
    try {
      const s = await xtbApi.status(fresh);
      if (mine === busy) paint(s);
    } catch (e) {
      if (mine === busy) for (const p of PROGRAMS) setText(found(p.key), t(`Could not ask the engine: ${e instanceof Error ? e.message : String(e)}`));
    }
  };

  const save = async (patch: { xtb?: string; crest?: string; threads?: number | null }): Promise<void> => {
    const mine = ++busy;
    for (const p of PROGRAMS) if (p.key in patch) setText(found(p.key), t('Looking...'));
    try {
      const s = await xtbApi.saveSettings(patch);
      if (mine === busy) paint(s);
    } catch (e) {
      toast(t(e instanceof Error ? e.message : String(e)), 'error');
      if (mine === busy) void refresh();
    }
  };

  for (const p of PROGRAMS) {
    input(p.key).addEventListener('change', () => {
      const value = input(p.key).value.trim();
      void save(p.key === 'xtb' ? { xtb: value } : { crest: value });
    });
  }
  input('threads').addEventListener('change', () => {
    const raw = input('threads').value.trim();
    const n = Math.round(Number(raw));
    void save({ threads: raw && Number.isFinite(n) && n >= 1 ? Math.min(256, n) : null });
  });
  return { refresh };
}
