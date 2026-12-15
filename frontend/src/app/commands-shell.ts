import { commands, IS_MAC, type CommandDef } from '../commands/registry';
import { t } from '../i18n';
import { inTauri } from '../ui/dom';
import { zoomIn, zoomOut, zoomReset } from '../ui/ui-scale';

export interface ShellCommandDeps {
  home(): unknown;
  newDocument(): unknown;
  openFile(path?: string): unknown;
  preferences(): unknown;
  palette(): unknown;
  toggleAnalysis(): unknown;
  analysisOpen(): boolean;
  insertTemplate(id?: string): unknown;
  toggleStoich(): unknown;
  stoichOpen(): boolean;
  insertStoichTable(): unknown;
  terminal(): unknown;
  newTerminal(): unknown;
  claudeCode(): unknown;
  installAgent(kind: string): unknown;
  chat(): unknown;
  agents(): unknown;
  about(): unknown;
  help(): unknown;
  demos(): unknown;
  shortcuts(): unknown;
  whatsNew(): unknown;
  systemInfo(): unknown;
  reportIssue(): unknown;
  checkUpdates(): unknown;
  menusInWindow(): unknown;
  nextWindow(): unknown;
  newWindow(): unknown;
  closeWindow(): unknown;
  exportMenu(): unknown;
  undo(): unknown;
  redo(): unknown;
  cut(): unknown;
  copy(): unknown;
  paste(): unknown;
  canCopy?(): boolean;
  canCut?(): boolean;
  canPaste?(): boolean;
  selectAll(): unknown;
  showGrid(on?: boolean): unknown;
  helpGithub(): unknown;
  saveDocument(): unknown;
  saveAs(): unknown;
  saveCopy(): unknown;
  closeDocument(): unknown;
  insertSmiles(smiles?: string): unknown;
  importFiles(path?: string): unknown;
  hasDocument(): boolean;
  canUndo?(): boolean;
  canRedo?(): boolean;
  gridOn?(): boolean;
  terminalOpen?(): boolean;
}

export const SHELL_LINKS = {
  github: 'https://github.com/nodemode-dev/formchem',
  issues: 'https://github.com/nodemode-dev/formchem/issues/new',
  download: 'https://formai.tools/download/?utm_source=github',
  licence: 'https://github.com/nodemode-dev/formchem/blob/main/LICENSE',
} as const;

export const COMMAND_STATE_EVENT = 'fc:command-state';
const INSTALLABLE: Array<[string, string]> = [['claude', 'Claude Code'], ['codex', 'Codex'], ['opencode', 'OpenCode'], ['grok', 'Grok Build'], ['cursor', 'Cursor'], ['antigravity', 'Antigravity'], ['ollama', 'Ollama']];

export function commandStateChanged(): void {
  document.dispatchEvent(new Event(COMMAND_STATE_EVENT));
}

export const MENUS_IN_WINDOW_KEY = 'formchem.menusInWindow';

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLElement;
const TEXT_INPUTS = new Set(['text', 'search', 'url', 'email', 'tel', 'password', 'number']);

function focusedField(): Field | null {
  const a = document.activeElement;
  if (a instanceof HTMLTextAreaElement) return a.readOnly || a.disabled ? null : a;
  if (a instanceof HTMLInputElement) return TEXT_INPUTS.has(a.type) && !a.readOnly && !a.disabled ? a : null;
  if (a instanceof HTMLElement && a.isContentEditable) return a;
  return null;
}

function hasSelection(f: Field): boolean {
  if (f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement) {
    try { return (f.selectionStart ?? 0) !== (f.selectionEnd ?? 0); } catch { return f.value.length > 0; }
  }
  const s = window.getSelection();
  return !!s && !s.isCollapsed;
}

function fieldEdit(kind: 'cut' | 'copy' | 'paste'): boolean {
  const f = focusedField();
  if (!f) return false;
  if (kind !== 'paste') return document.execCommand(kind);
  if (!navigator.clipboard?.readText) return document.execCommand('paste');
  void navigator.clipboard.readText().then((text) => {
    f.focus();
    document.execCommand('insertText', false, text);
  }).catch(() => undefined);
  return true;
}

export const FIELD_NATIVE = new Set(['undo', 'redo', 'cut', 'copy', 'paste', 'select-all']);
const NO_DRAWING = 'Open or create a drawing first';

function fieldHistory(kind: 'undo' | 'redo'): boolean {
  const f = focusedField();
  if (!f) return false;
  document.execCommand(kind);
  return true;
}

function fieldSelectAll(): boolean {
  const f = focusedField();
  if (!f) return false;
  if (f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement) f.select();
  else document.execCommand('selectAll');
  return true;
}

const LATER: Record<string, string> = {
  '0.3.0': 'Arrives in 0.3.0 with documents',
  '0.4.0': 'Arrives in 0.4.0 with the drawing canvas',
  '0.5.0': 'Arrives in 0.5.0 with reactions and annotations',
};

function later(id: string, label: string, group: string, version: string, icon?: string, note?: string): CommandDef {
  const when = note ?? LATER[version] ?? `Arrives in ${version}`;
  const def: CommandDef = { id, label: () => t(label), group, when, description: when, enabled: () => false, run: () => undefined };
  if (icon) def.icon = icon;
  return def;
}

const preferencesLabel = (): string => (IS_MAC ? t('Settings...') : t('Preferences...'));

export function registerShellCommands(deps: ShellCommandDeps): () => void {
  const fieldOr = (kind: 'cut' | 'copy' | 'paste', fallback: () => unknown) => (): unknown => (fieldEdit(kind) ? undefined : fallback());
  const menusInWindowOn = (): boolean => { try { return localStorage.getItem(MENUS_IN_WINDOW_KEY) === '1'; } catch { return false; } };
  const openRecent = (params?: Record<string, unknown>): unknown => (typeof params?.path === 'string' && params.path ? deps.openFile(params.path) : deps.home());

  const defs: CommandDef[] = [
    { id: 'home', label: () => t('Home'), group: 'File', keys: ['Alt+Mod+H'], icon: 'home', run: () => deps.home() },
    { id: 'new-document', label: () => t('New Drawing'), group: 'File', keys: ['Mod+N'], icon: 'newFile', run: () => deps.newDocument() },
    { id: 'open', label: () => t('Open...'), group: 'File', keys: ['Mod+O'], icon: 'folderOpen', description: 'Opens drawings and chemistry files as drawings; a FormChem database (.fcdb) opens in the database workspace instead.', run: () => deps.openFile() },
    { id: 'open-recent', label: () => t('Open Recent'), group: 'File', icon: 'history', description: 'Opens a drawing from the Home library; without a path it shows Home.', params: { path: { type: 'string', description: 'Path of the drawing to open' } }, run: openRecent },
    { id: 'new-window', label: () => t('New Window'), group: 'File', icon: 'newWindow', run: () => deps.newWindow() },
    { id: 'close-window', label: () => t('Close Window'), group: 'File', run: () => deps.closeWindow() },
    { id: 'save', label: () => t('Save'), group: 'File', keys: ['Mod+S'], icon: 'save', when: NO_DRAWING, enabled: () => deps.hasDocument(), run: () => deps.saveDocument() },
    { id: 'save-as', label: () => t('Save As...'), group: 'File', keys: ['Shift+Mod+S'], when: NO_DRAWING, enabled: () => deps.hasDocument(), run: () => deps.saveAs() },
    { id: 'save-copy', label: () => t('Save a Copy...'), group: 'File', when: NO_DRAWING, enabled: () => deps.hasDocument(), run: () => deps.saveCopy() },
    { id: 'import', label: () => t('Import...'), group: 'File', icon: 'upload', mutates: true, description: 'Inserts the structures, reactions and objects of chemistry files (molfile, SD, RXN, RD, SMILES, CXSMILES, SMARTS, InChI, CML, CDXML, CDX), 3D structure files (PDB and mmCIF as a 3D object with the file kept; a 3D SD or MOL file keeps its coordinates as each structure\'s conformer), FormChem drawings, or PNG, SVG, PDF and EPS pictures that carry their FormChem drawing into the active drawing (a new one when none is open): in free space to the right of or below what is there, selected, one undo step per file, with the import report. An SD file brings at most 50 structures in a grid and the report says how many were left out. Without path it asks the person to pick one or more files.', params: { path: { type: 'string', description: 'Absolute path of a file on this computer to import; leave it out to ask the person', example: '/Users/me/Documents/ligands.sdf' } }, run: (params) => deps.importFiles(typeof params?.path === 'string' ? params.path : undefined) },
    { id: 'preferences', label: preferencesLabel, group: 'File', keys: ['Mod+,'], icon: 'settings', run: () => deps.preferences() },
    { id: 'close-document', label: () => t('Close Drawing'), group: 'File', keys: ['Mod+W'], when: NO_DRAWING, enabled: () => deps.hasDocument(), run: () => deps.closeDocument() },

    { id: 'undo', label: () => t('Undo'), group: 'Edit', keys: ['Mod+Z'], icon: 'undo', mutates: true, enabled: () => !!focusedField() || (deps.canUndo?.() ?? false), run: () => (fieldHistory('undo') ? undefined : deps.undo()) },
    { id: 'redo', label: () => t('Redo'), group: 'Edit', keys: ['Shift+Mod+Z', 'Mod+Y'], icon: 'redo', mutates: true, enabled: () => !!focusedField() || (deps.canRedo?.() ?? false), run: () => (fieldHistory('redo') ? undefined : deps.redo()) },
    { id: 'cut', label: () => t('Cut'), group: 'Edit', keys: ['Mod+X'], icon: 'cut', mutates: true, description: 'Cuts the selected text in a text field, or copies the selection on the canvas (in every clipboard flavour Copy writes) and deletes it as one undo step.', when: 'Select something on the canvas first', enabled: () => { const f = focusedField(); return f ? hasSelection(f) : deps.canCut?.() ?? false; }, run: fieldOr('cut', deps.cut) },
    { id: 'copy', label: () => t('Copy'), group: 'Edit', keys: ['Mod+C'], icon: 'copy', description: 'Copies the selected text in a text field, or the canvas selection (the whole page when nothing is selected) as FormChem data, SMILES or reaction SMILES text, a PNG and an SVG picture that carry the editable drawing, and HTML, as far as the platform allows.', when: NO_DRAWING, enabled: () => { const f = focusedField(); return f ? hasSelection(f) : deps.canCopy?.() ?? false; }, run: fieldOr('copy', deps.copy) },
    { id: 'paste', label: () => t('Paste'), group: 'Edit', keys: ['Mod+V'], icon: 'paste', mutates: true, description: 'Pastes into a text field, or onto the canvas: FormChem data, a PNG or SVG with an embedded drawing, SMILES, CXSMILES, SMARTS, reaction SMILES, molfile, SDF, RXN, InChI, CDXML or CML text, a picture, or else plain text as a text object; at the pointer or the middle of the view, selected, as one undo step.', enabled: () => !!focusedField() || (deps.canPaste?.() ?? false), run: fieldOr('paste', deps.paste) },
    { id: 'select-all', label: () => t('Select All'), group: 'Edit', keys: ['Mod+A'], icon: 'selectAll', run: () => (fieldSelectAll() ? undefined : deps.selectAll()) },

    { id: 'show-grid', label: () => t('Show Grid'), group: 'View', icon: 'grid', description: 'Shows or hides the drawing grid on the page in this window. View > Grid > Grid Settings chooses its type, spacing, major lines and strength. Off by default; the choice is remembered.', params: { on: { type: 'boolean', description: 'Show or hide the grid instead of toggling' } }, checked: () => deps.gridOn?.() ?? false, run: (p) => deps.showGrid(typeof p?.on === 'boolean' ? p.on : undefined) },
    { id: 'toggle-analysis', label: () => t('Analysis Panel'), group: 'View', icon: 'panelProps', checked: () => deps.analysisOpen(), run: () => deps.toggleAnalysis() },
    { id: 'show-stoichiometry', label: () => t('Stoichiometry Panel'), group: 'View', icon: 'table', checked: () => deps.stoichOpen(), run: () => deps.toggleStoich() },
    { id: 'view-terminal', label: () => t('Terminal and Claude Code'), group: 'View', keys: ['Mod+`'], icon: 'terminal', checked: () => deps.terminalOpen?.() ?? false, run: () => deps.terminal() },
    { id: 'new-terminal', label: () => t('New Terminal'), group: 'View', icon: 'terminal', run: () => deps.newTerminal() },
    { id: 'claude-code', label: () => t('Claude Code'), group: 'View', keys: ['Shift+Mod+`'], icon: 'agent', run: () => deps.claudeCode() },
    ...INSTALLABLE.map(([kind, name]): CommandDef => ({ id: `install-${kind}`, label: () => t(`Install ${name}`), group: 'View', icon: 'download', risky: true, description: `Runs the official installer of ${name} for this computer in a new terminal tab, with the command shown there.`, run: () => deps.installAgent(kind) })),
    { id: 'agent-chat', label: () => t('Chat with Claude'), group: 'View', keys: ['Alt+Mod+J'], icon: 'agentChat', run: () => deps.chat() },
    { id: 'ui-zoom-in', label: () => t('Zoom In'), group: 'Interface Size', description: 'Makes the whole window 10% larger, up to 200%; the drawing zoom stays as it is.', run: () => zoomIn() },
    { id: 'ui-zoom-out', label: () => t('Zoom Out'), group: 'Interface Size', description: 'Makes the whole window 10% smaller, down to 50%; the drawing zoom stays as it is.', run: () => zoomOut() },
    { id: 'ui-actual-size', label: () => t('Actual Size'), group: 'Interface Size', description: 'Sets the whole window back to 100%.', run: () => zoomReset() },
    { id: 'command-palette', label: () => t('Find a Command...'), group: 'View', keys: ['Shift+Mod+P'], icon: 'commandPalette', run: () => deps.palette() },
    { id: 'menus-in-window', label: () => t('Menus in Window'), group: 'View', when: 'macOS desktop only', enabled: () => inTauri() && IS_MAC, checked: menusInWindowOn, run: () => deps.menusInWindow() },

    { id: 'insert-smiles', label: () => t('Structure from SMILES...'), group: 'Insert', mutates: true, description: 'Adds the structure of a SMILES string to the active drawing (a new one when none is open) at the middle of the visible page, selected, as one undo step. With smiles it inserts that string; without it asks the person for one.', params: { smiles: { type: 'string', description: 'SMILES to insert, such as c1ccccc1O; leave it out to ask the person', example: 'c1ccccc1O' } }, run: (params) => deps.insertSmiles(typeof params?.smiles === 'string' ? params.smiles : undefined) },
    { id: 'insert-template', label: () => t('Template...'), group: 'Insert', icon: 'template', mutates: true, description: 'Opens the template library; with id it inserts that template (fresh ids, scaled to the drawing bond length) centred in the view of the active drawing, or a new one, as one undo step. GET /api/templates lists the ids.', params: { id: { type: 'string', description: 'Template id from GET /api/templates, such as benzene or l-alanine; leave it out to open the library', example: 'benzene' } }, run: (params) => deps.insertTemplate(typeof params?.id === 'string' ? params.id : undefined) },

    { id: 'stoichiometry-grid', label: () => t('Insert Stoichiometry Table'), group: 'Reaction', icon: 'table', mutates: true, description: 'Inserts the stoichiometry grid of the selected reaction step as a table under the reaction, or refreshes the table already bound to that step, as one undo step.', when: 'Draw a reaction with an arrow first', enabled: () => deps.hasDocument(), run: () => deps.insertStoichTable() },

    { id: 'next-window', label: () => t('Next Window'), group: 'Window', run: () => deps.nextWindow() },
    { id: 'agents', label: () => t('Agents and MCP...'), group: 'Window', icon: 'agent', run: () => deps.agents() },

    { id: 'help', label: () => t('FormChem Help'), group: 'Help', keys: ['F1'], icon: 'info', run: () => deps.help() },
    { id: 'whats-new', label: () => t("What's New"), group: 'Help', run: () => deps.whatsNew() },
    { id: 'shortcuts', label: () => t('Keyboard Shortcuts'), group: 'Help', keys: ['Mod+/'], run: () => deps.shortcuts() },
    { id: 'demos', label: () => t('Demos'), group: 'Help', icon: 'flask', description: 'Shows Home scrolled to the Demos: prepared drawings (aspirin, a two-step synthesis with its mechanism, enantiomers, a 3D structure, a structure with its NMR spectrum) that each open as a new unsaved copy. GET /api/demos lists them.', run: () => deps.demos() },
    { id: 'help-github', label: () => t('FormChem on GitHub'), group: 'Help', icon: 'link', run: () => deps.helpGithub() },
    { id: 'report-issue', label: () => t('Report an Issue...'), group: 'Help', run: () => deps.reportIssue() },
    { id: 'check-for-updates', label: () => t('Check for Updates...'), group: 'Help', icon: 'refresh', run: () => deps.checkUpdates() },
    { id: 'system-info', label: () => t('System Info'), group: 'Help', run: () => deps.systemInfo() },
    { id: 'about', label: () => t('About FormChem'), group: 'Help', icon: 'info', run: () => deps.about() },

    { id: 'export-menu', label: () => t('Export...'), group: 'File', icon: 'download', description: 'Opens the Export menu under the title bar button.', run: () => deps.exportMenu() },
    { id: 'analysis-panel', label: () => t('Show Analysis Panel'), group: 'View', icon: 'panelProps', checked: () => deps.analysisOpen(), run: () => deps.toggleAnalysis() },
  ];

  const off = commands.register(...defs);
  const refocus = (): void => commandStateChanged();
  document.addEventListener('focusin', refocus);
  document.addEventListener('focusout', refocus);
  return () => {
    document.removeEventListener('focusin', refocus);
    document.removeEventListener('focusout', refocus);
    off();
  };
}
