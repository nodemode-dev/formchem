import { elementPalette } from '../../canvas/a11y/palette';
import { LANGUAGES, t } from '../../i18n';
import { escapeHtml } from '../dom';
import { icon } from '../icons';
import { ACCENTS, readChoice, themeSwatchesHtml } from '../themes';
import { UI_SCALE_MAX, UI_SCALE_MIN, UI_SCALE_PRESETS } from '../ui-scale';
import { xtbPrefsHtml } from './xtb';

export interface SectionDef { id: string; label: string; icon: string }

export const SECTIONS: SectionDef[] = [
  { id: 'general', label: 'General', icon: 'pfGeneral' },
  { id: 'interface', label: 'Interface', icon: 'pfInterface' },
  { id: 'drawing', label: 'Drawing', icon: 'pfDrawing' },
  { id: 'chemistry', label: 'Chemistry', icon: 'pfChemistry' },
  { id: '3d', label: '3D', icon: 'pf3d' },
  { id: 'files', label: 'Files', icon: 'pfFile' },
  { id: 'network', label: 'Network', icon: 'pfNetwork' },
  { id: 'plugins', label: 'Plugins', icon: 'pfPlugins' },
];

const h = (s: string): string => escapeHtml(t(s));
const grp = (label: string, rows: string): string => `<section class="fc-prefs-group"><h3 class="fc-prefs-label">${h(label)}</h3>${rows}</section>`;
const note = (text: string): string => `<p class="fc-note fc-prefs-note">${h(text)}</p>`;
const check = (key: string, label: string, attr = 'data-pref'): string => `<label class="fc-field fc-prefs-check"><span>${h(label)}</span><input type="checkbox" ${attr}="${key}"></label>`;
const optIn = (key: string, label: string, leaves: string): string => `<div class="fc-prefs-optin">${check(key, label)}${note(leaves)}</div>`;
const num = (key: string, label: string, unit: string, min: number, max: number, step: number): string =>
  `<label class="fc-field"><span>${h(label)}</span><span class="fc-prefs-num"><input class="fc-input" type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}" data-pref="${key}" data-num><span class="fc-prefs-unit">${h(unit)}</span></span></label>`;
const pick = (key: string, label: string, options: Array<[string, string]>): string =>
  `<label class="fc-field"><span>${h(label)}</span><select class="fc-input" data-pref="${key}">${options.map(([v, l]) => `<option value="${v}">${h(l)}</option>`).join('')}</select></label>`;
const path = (attr: string, key: string, label: string, placeholder: string, brand = false): string =>
  `<label class="fc-field"><span${brand ? ' translate="no"' : ''}>${brand ? escapeHtml(label) : h(label)}</span><input class="fc-input" type="text" spellcheck="false" ${attr}="${key}" placeholder="${h(placeholder)}"></label>`;

function general(): string {
  return grp('Saving', check('autosave', 'Save drawings automatically') + num('autosaveInterval', 'Every', 'seconds', 10, 3600, 5)
    + note('FormChem keeps these choices for when drawings are saved to the library.'))
    + grp('Reset', `<div class="fc-field fc-prefs-run"><span>${h('Every preference kept in this window and in the engine goes back to how FormChem comes. Drawings, the library and the theme shared with the other Form apps are kept.')}</span><button class="fc-btn fc-btn-danger" type="button" data-reset>${h('Reset All Preferences...')}</button></div>`);
}

function iface(): string {
  const c = readChoice();
  const accents = ACCENTS.map((a) => `<button class="fc-swatch" type="button" data-accent="${a}" style="--swatch:${a}" aria-label="${h('Accent')} ${a}" title="${a}"></button>`).join('');
  return grp('Theme', `<div class="fc-field is-top"><span>${h('Theme')}</span><div><div class="nm-theme-grid fc-prefs-themes">${themeSwatchesHtml(c.theme, c.accentColor)}</div><div class="fc-note fc-prefs-theme-name"></div></div></div>
<div class="fc-field"><span>${h('Accent')}</span><div class="fc-prefs-accents">${accents}<label class="fc-prefs-color" title="${h('Custom accent')}">${icon('palette', 14)}<input type="color" aria-label="${h('Custom accent colour')}"></label></div></div>`
    + note('Theme and accent are shared with the other Form apps on this device.'))
    + grp('Page', check('darkPage', 'Dark page', 'data-local') + note('Shows the drawing page dark with light bonds and labels on screen. Exports, printing and copies keep the real colours.'))
    + accessibility()
    + grp('Language and Density', `<label class="fc-field"><span>${h('Language')}</span><select class="fc-input fc-prefs-lang" aria-label="${h('Language')}" translate="no">${LANGUAGES.map(([code, name]) => `<option value="${code}">${escapeHtml(name)}</option>`).join('')}</select></label>
<div class="fc-field"><span>${h('Density')}</span><div class="fc-seg" data-seg="density"><button type="button" data-v="compact">${h('Compact')}</button><button type="button" data-v="standard">${h('Standard')}</button><button type="button" data-v="comfortable">${h('Comfortable')}</button></div></div>`)
    + grp('Interface Size', `<div class="fc-field"><span>${h('Size')}</span><div class="fc-seg" data-seg="uiScale">${UI_SCALE_PRESETS.map((p) => `<button type="button" data-v="${p}">${Math.round(p * 100)}%</button>`).join('')}</div></div>`
      + `<label class="fc-field"><span>${h('Custom size')}</span><span class="fc-prefs-num"><input class="fc-input" type="number" inputmode="numeric" min="${UI_SCALE_MIN * 100}" max="${UI_SCALE_MAX * 100}" step="5" data-ui-scale><span class="fc-prefs-unit">%</span></span></label>`
      + note('Makes every part of the window larger or smaller, from 50 to 200%. View > Interface Size has the same steps. The drawing\'s own zoom stays separate.'))
    + `<section class="fc-prefs-group" data-linux-only hidden><h3 class="fc-prefs-label">${h('Title Bar')}</h3>${check('desktopTitlebar', 'Use the desktop\'s titlebar', 'data-local')}${note('On, FormChem opens in your desktop\'s own window frame and titlebar, with its menus in a row under it. Off, FormChem draws its own titlebar with the menus inside it. Takes effect the next time FormChem starts.')}</section>`
    + `<section class="fc-prefs-group" data-appimage-only hidden><h3 class="fc-prefs-label">${h('Applications Menu')}</h3>${check('desktopEntry', 'Add to the applications menu (AppImage)', 'data-local')}${note('The AppImage adds FormChem, with its icon, to your desktop\'s applications menu and keeps the entry pointing at the file when it moves.')}</section>`;
}

function accessibility(): string {
  const now = elementPalette();
  const options: Array<[string, string]> = [['standard', h('Standard')], ['high-contrast', h('High contrast')], ['colour-blind', h('Colour-blind safe (Okabe-Ito)')]];
  return grp('Accessibility', `<label class="fc-field"><span>${h('Element colours')}</span><select class="fc-input" data-a11y-palette aria-describedby="fc-prefs-palette-note">${options.map(([v, l]) => `<option value="${v}"${v === now ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`
    + `<p class="fc-note fc-prefs-note" id="fc-prefs-palette-note">${h('Used when Colour atoms by element is on (Drawing). High contrast keeps every element colour at 7:1 or more on the white page; Colour-blind safe uses the Okabe-Ito colours, which stay apart for every common kind of colour blindness. Pictures and copies use the chosen colours.')}</p>`
    + note('View > Focus Structure puts the focus ring on an atom of the drawing: arrows follow bonds, Tab walks atoms, Ctrl or Alt with arrows walks bonds and Space selects. View > Describe Structure speaks a summary of the structure.'));
}

function drawing(): string {
  return grp('Style', pick('drawStyle', 'Default style', [['journal1996', 'Journal standard (1996)'], ['journalCompact', 'Journal variant B'], ['presentation', 'Large screen'], ['largePrint', 'New document']])
    + num('bondLength', 'Bond length', 'pt', 4, 72, 0.1) + num('lineWidth', 'Line width', 'pt', 0.1, 8, 0.05) + num('boldWidth', 'Bold width', 'pt', 0.5, 16, 0.1) + num('labelSize', 'Label font size', 'pt', 4, 48, 0.5)
    + note('New drawings start from the default style with these values on top. Choosing a style fills them in from it.'))
    + grp('Scaling', check('scaleLabels', 'Scale labels and text with structures')
    + note('Arrange > Scale and the corner handles make the drawing itself larger or smaller. On, line widths, atom labels and text grow with it; off, they keep the drawing style. Zoom only changes the view.'))
    + grp('Atoms', check('colorAtoms', 'Colour atoms by element') + pick('carbonLabels', 'Show carbon labels', [['none', 'None'], ['terminal', 'Terminal carbons'], ['all', 'All carbons']]))
    + grid();
}

function grid(): string {
  const sel = (key: string, label: string, options: Array<[string, string]>): string =>
    `<label class="fc-field"><span>${h(label)}</span><select class="fc-input" data-grid="${key}">${options.map(([v, l]) => `<option value="${v}">${h(l)}</option>`).join('')}</select></label>`;
  const types: Array<[string, string]> = [['lines', 'Lines'], ['dots', 'Dots'], ['crosses', 'Crosses'], ['isometric', 'Isometric'], ['isometric-dots', 'Isometric dots'], ['hex', 'Hexagonal'], ['hex-dots', 'Hexagonal dots']];
  const spacing = `<div class="fc-field"><span>${h('Spacing')}</span><span class="fc-prefs-num"><input class="fc-input" type="number" inputmode="decimal" min="0" step="any" data-grid="spacing" aria-label="${h('Spacing')}"><select class="fc-input fc-prefs-gridunit" data-grid="unit" aria-label="${h('Unit')}">${['pt', 'mm', 'cm', 'in'].map((u) => `<option value="${u}">${u}</option>`).join('')}</select></span></div>`;
  const major = `<label class="fc-field"><span>${h('Major line every')}</span><span class="fc-prefs-num"><input class="fc-input" type="number" inputmode="numeric" min="0" max="50" step="1" data-grid="major"><span class="fc-prefs-unit">${h('cells')}</span></span></label>`;
  return grp('Grid', check('gridShown', 'Show grid', 'data-local') + check('snapToGrid', 'Snap to grid', 'data-local')
    + sel('type', 'Grid type', types) + check('bond', 'Spacing follows the bond length', 'data-grid') + spacing + major
    + sel('strength', 'Strength', [['faint', 'Faint'], ['normal', 'Normal'], ['strong', 'Strong']])
    + note('New drawings, and drawings that never chose a grid, show this grid. View > Grid > Grid Settings changes the grid of one drawing, which keeps it when saved. With snapping on, hold Alt (Option) to place freely.'));
}

function chemistry(): string {
  return grp('Checks and Labels', check('valenceWarnings', 'Show valence warnings') + check('implicitHydrogens', 'Show implicit hydrogens') + check('stereoLabels', 'Show stereo labels (R/S and E/Z)'))
    + grp('Rings and Abbreviations', pick('aromaticStyle', 'Aromatic rings drawn as', [['alternating', 'Alternating bonds'], ['circle', 'Circle']]) + check('expandAbbreviations', 'Expand abbreviations on paste'));
}

function threeD(): string {
  return grp('Viewer and Geometry', pick('display3d', 'Default display', [['stick', 'Stick'], ['ballStick', 'Ball and stick'], ['spaceFill', 'Space filling'], ['wire', 'Wire']])
    + pick('forceField', 'Force field', [['MMFF94', 'MMFF94'], ['UFF', 'UFF']]) + pick('quality3d', 'Quality', [['draft', 'Draft'], ['standard', 'Standard'], ['high', 'High']])) + xtbPrefsHtml();
}

function files(): string {
  return grp('Export', num('exportDpi', 'Default resolution', 'dpi', 72, 2400, 1) + check('embedEditable', 'Embed editable data in exported images') + check('transparentBackground', 'Transparent background')
    + note('Images with editable data open again in FormChem as drawings.'));
}

function network(): string {
  return grp('What leaves this computer', note('FormChem sends nothing unless you turn something on here.')
    + optIn('lookupNames', 'Look up names online', 'Sends the name you type to a public compound database.')
    + optIn('checkUpdates', 'Check for updates at start', 'Asks dl.formai.studio for the newest version.')
    + optIn('fetchTools', 'Fetch optional tools on first use', 'Downloads helper programs from GitHub releases with checksums.'));
}

function plugins(): string {
  const auto = 'Found automatically; or the full path to the program';
  return grp('Outside Agents', check('agents', 'Let Claude Code, Codex, OpenCode, Grok Build, Cursor and Antigravity read and edit drawings', 'data-agents')
    + note('Only this window can change this. Agents connect to the engine on this computer.')
    + `<p class="fc-note fc-prefs-seal" hidden>${h('The saved agent permission was changed outside FormChem, so it is off again.')}</p>`)
    + grp('Agent dock tour', `<div class="fc-field fc-prefs-run"><span>${h('The tour shows the parts of the dock in a few short steps.')}</span><button class="fc-btn" type="button" data-run="agent-tour-again">${h('Show agent dock tour again')}</button></div>`)
    + grp('Extensions', `<div class="fc-field fc-prefs-run" data-row="ext-manage"><span>${h('Manage Extensions')}</span><button class="fc-btn" type="button" data-run="ext-manage">${h('Open...')}</button></div>`
    + note('Extensions are found, installed and updated through FormPortal, the FormAI family hub.'))
    + grp('Claude Code', `<div class="fc-field"><span>${h('Found')}</span><span class="fc-note fc-prefs-claude" translate="no"></span></div>`
    + path('data-c', 'bin', 'Program', 'Found automatically; or the full path to claude')
    + path('data-c', 'folder', 'Folder', 'Where Claude Code starts; the FormChem Agent folder by default'))
    + grp('Other Agent Programs', path('data-p', 'codexBin', 'Codex', auto, true) + path('data-p', 'opencodeBin', 'OpenCode', auto, true) + path('data-p', 'grokBin', 'Grok Build', auto, true) + path('data-p', 'cursorBin', 'Cursor', auto, true) + path('data-p', 'antigravityBin', 'Antigravity', auto, true) + path('data-p', 'ollamaBin', 'Ollama', auto, true))
    + grp('Updates', check('checkUpdates', 'Check for a new version at start') + note('The same switch as in Network. Help > Check for Updates works either way.'));
}

export function sectionBodies(): Record<string, string> {
  return { general: general(), interface: iface(), drawing: drawing(), chemistry: chemistry(), '3d': threeD(), files: files(), network: network(), plugins: plugins() };
}
