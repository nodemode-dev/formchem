import { commands, IS_MAC, type CommandDef } from '../commands/registry';
import { t } from '../i18n';
import { inTauri } from '../ui/dom';

export interface ShellCommandDeps {
  home(): unknown;
  newDocument(): unknown;
  openFile(path?: string): unknown;
  preferences(): unknown;
  palette(): unknown;
  toggleAnalysis(): unknown;
  analysisOpen(): boolean;
  terminal(): unknown;
  newTerminal(): unknown;
  claudeCode(): unknown;
  chat(): unknown;
  agents(): unknown;
  about(): unknown;
  help(): unknown;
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
  selectAll(): unknown;
  showGrid(): unknown;
  helpGithub(): unknown;
  saveDocument(): unknown;
  saveAs(): unknown;
  saveCopy(): unknown;
  closeDocument(): unknown;
  insertSmiles(): unknown;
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
  '0.6.0': 'Arrives in 0.6.0 with stereo and analysis',
  '0.7.0': 'Arrives in 0.7.0 with formats and exchange',
  '0.9.0': 'Arrives in 0.9.0 with names and spectra',
  '0.10.0': 'Arrives in 0.10.0 with 3D',
  '0.13.0': 'Arrives in 0.13.0 with the demos',
};

function later(id: string, label: string, group: string, version: string, icon?: string): CommandDef {
  const when = LATER[version] ?? `Arrives in ${version}`;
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
    { id: 'new-document', label: () => t('New Drawing'), group: 'File', icon: 'newFile', run: () => deps.newDocument() },
    { id: 'open', label: () => t('Open...'), group: 'File', icon: 'folderOpen', run: () => deps.openFile() },
    { id: 'open-recent', label: () => t('Open Recent'), group: 'File', icon: 'history', description: 'Opens a drawing from the Home library; without a path it shows Home.', params: { path: { type: 'string', description: 'Path of the drawing to open' } }, run: openRecent },
    { id: 'new-window', label: () => t('New Window'), group: 'File', icon: 'newWindow', run: () => deps.newWindow() },
    { id: 'close-window', label: () => t('Close Window'), group: 'File', run: () => deps.closeWindow() },
    { id: 'save', label: () => t('Save'), group: 'File', keys: ['Mod+S'], icon: 'save', when: NO_DRAWING, enabled: () => deps.hasDocument(), run: () => deps.saveDocument() },
    { id: 'save-as', label: () => t('Save As...'), group: 'File', keys: ['Shift+Mod+S'], when: NO_DRAWING, enabled: () => deps.hasDocument(), run: () => deps.saveAs() },
    { id: 'save-copy', label: () => t('Save a Copy...'), group: 'File', when: NO_DRAWING, enabled: () => deps.hasDocument(), run: () => deps.saveCopy() },
    later('import', 'Import...', 'File', '0.7.0', 'upload'),
    later('export-png', 'Export as PNG...', 'File', '0.7.0', 'fileImage'),
    later('export-svg', 'Export as SVG...', 'File', '0.7.0'),
    later('export-pdf', 'Export as PDF...', 'File', '0.7.0', 'filePdf'),
    later('export-cdxml', 'Export as CDXML...', 'File', '0.7.0'),
    later('export-mol', 'Export as Molfile...', 'File', '0.7.0'),
    later('export-smiles', 'Export as SMILES...', 'File', '0.7.0'),
    later('print', 'Print...', 'File', '0.7.0'),
    { id: 'preferences', label: preferencesLabel, group: 'File', keys: ['Mod+,'], icon: 'settings', run: () => deps.preferences() },
    { id: 'close-document', label: () => t('Close Drawing'), group: 'File', when: NO_DRAWING, enabled: () => deps.hasDocument(), run: () => deps.closeDocument() },

    { id: 'undo', label: () => t('Undo'), group: 'Edit', keys: ['Mod+Z'], icon: 'undo', mutates: true, enabled: () => !!focusedField() || (deps.canUndo?.() ?? false), run: () => (fieldHistory('undo') ? undefined : deps.undo()) },
    { id: 'redo', label: () => t('Redo'), group: 'Edit', keys: ['Shift+Mod+Z', 'Mod+Y'], icon: 'redo', mutates: true, enabled: () => !!focusedField() || (deps.canRedo?.() ?? false), run: () => (fieldHistory('redo') ? undefined : deps.redo()) },
    { id: 'cut', label: () => t('Cut'), group: 'Edit', icon: 'cut', when: 'A text field has focus', enabled: () => { const f = focusedField(); return !!f && hasSelection(f); }, run: fieldOr('cut', deps.cut) },
    { id: 'copy', label: () => t('Copy'), group: 'Edit', icon: 'copy', when: 'A text field has focus', enabled: () => { const f = focusedField(); return !!f && hasSelection(f); }, run: fieldOr('copy', deps.copy) },
    later('copy-smiles', 'Copy as SMILES', 'Edit', '0.7.0'),
    later('copy-molfile', 'Copy as Molfile', 'Edit', '0.7.0'),
    later('copy-inchi', 'Copy as InChI', 'Edit', '0.7.0'),
    later('copy-svg', 'Copy as SVG', 'Edit', '0.7.0'),
    { id: 'paste', label: () => t('Paste'), group: 'Edit', icon: 'paste', when: 'A text field has focus', enabled: () => !!focusedField(), run: fieldOr('paste', deps.paste) },
    later('duplicate', 'Duplicate', 'Edit', '0.4.0', 'duplicate'),
    later('delete', 'Delete', 'Edit', '0.4.0', 'delete'),
    { id: 'select-all', label: () => t('Select All'), group: 'Edit', icon: 'selectAll', run: () => (fieldSelectAll() ? undefined : deps.selectAll()) },
    later('find', 'Find...', 'Edit', '0.4.0', 'find'),

    later('zoom-in', 'Zoom In', 'View', '0.4.0', 'zoomIn'),
    later('zoom-out', 'Zoom Out', 'View', '0.4.0', 'zoomOut'),
    later('zoom-fit', 'Zoom to Fit', 'View', '0.4.0', 'zoomFit'),
    later('zoom-100', 'Actual Size', 'View', '0.4.0'),
    { id: 'show-grid', label: () => t('Show Grid'), group: 'View', icon: 'grid', checked: () => deps.gridOn?.() ?? true, run: () => deps.showGrid() },
    later('show-rulers', 'Show Rulers', 'View', '0.4.0', 'ruler'),
    { id: 'toggle-analysis', label: () => t('Analysis Panel'), group: 'View', icon: 'panelProps', checked: () => deps.analysisOpen(), run: () => deps.toggleAnalysis() },
    { id: 'view-terminal', label: () => t('Terminal and Claude Code'), group: 'View', keys: ['Mod+`'], icon: 'terminal', checked: () => deps.terminalOpen?.() ?? false, run: () => deps.terminal() },
    { id: 'new-terminal', label: () => t('New Terminal'), group: 'View', icon: 'terminal', run: () => deps.newTerminal() },
    { id: 'claude-code', label: () => t('Claude Code'), group: 'View', keys: ['Shift+Mod+`'], icon: 'agent', run: () => deps.claudeCode() },
    { id: 'agent-chat', label: () => t('Chat with Claude'), group: 'View', keys: ['Alt+Mod+J'], icon: 'agentChat', run: () => deps.chat() },
    { id: 'command-palette', label: () => t('Find a Command...'), group: 'View', keys: ['Shift+Mod+P'], icon: 'commandPalette', run: () => deps.palette() },
    { id: 'menus-in-window', label: () => t('Menus in Window'), group: 'View', when: 'macOS desktop only', enabled: () => inTauri() && IS_MAC, checked: menusInWindowOn, run: () => deps.menusInWindow() },

    { id: 'insert-smiles', label: () => t('Structure from SMILES...'), group: 'Insert', mutates: true, description: 'Asks for a SMILES string and adds the structure to the middle of the first page as one undo step.', run: () => deps.insertSmiles() },
    later('insert-name', 'Structure from Name...', 'Insert', '0.9.0'),
    later('insert-template', 'Template...', 'Insert', '0.4.0', 'template'),
    later('insert-text', 'Text', 'Insert', '0.4.0', 'textBox'),
    later('insert-arrow', 'Arrow', 'Insert', '0.5.0', 'arrow'),
    later('insert-shape', 'Shape', 'Insert', '0.5.0', 'shapes'),
    later('insert-table', 'Table', 'Insert', '0.5.0', 'table'),
    later('insert-image', 'Image...', 'Insert', '0.5.0', 'image'),

    later('clean-structure', 'Clean Up Structure', 'Structure', '0.4.0', 'magic'),
    later('layout-structure', 'Lay Out Structure', 'Structure', '0.4.0', 'layout'),
    later('check-structure', 'Check Structure', 'Structure', '0.6.0', 'approve'),
    later('expand-abbreviation', 'Expand Abbreviation', 'Structure', '0.6.0'),
    later('contract-abbreviation', 'Contract Abbreviation', 'Structure', '0.6.0'),
    later('add-hydrogens', 'Add Explicit Hydrogens', 'Structure', '0.4.0'),
    later('remove-hydrogens', 'Remove Explicit Hydrogens', 'Structure', '0.4.0'),
    later('show-stereo', 'Show Stereochemistry', 'Structure', '0.6.0'),
    later('flip-horizontal', 'Flip Horizontal', 'Structure', '0.4.0', 'flipH'),
    later('flip-vertical', 'Flip Vertical', 'Structure', '0.4.0', 'flipV'),

    later('add-reaction-arrow', 'Add Reaction Arrow', 'Reaction', '0.5.0', 'arrow'),
    later('set-reaction-roles', 'Set Reaction Roles', 'Reaction', '0.5.0'),
    later('map-atoms', 'Map Atoms', 'Reaction', '0.5.0'),
    later('clear-mapping', 'Clear Atom Mapping', 'Reaction', '0.5.0'),
    later('stoichiometry-grid', 'Stoichiometry Grid', 'Reaction', '0.5.0', 'table'),

    later('bring-front', 'Bring to Front', 'Arrange', '0.4.0', 'bringFront'),
    later('bring-forward', 'Bring Forward', 'Arrange', '0.4.0', 'bringForward'),
    later('send-backward', 'Send Backward', 'Arrange', '0.4.0', 'sendBackward'),
    later('send-back', 'Send to Back', 'Arrange', '0.4.0', 'sendBack'),
    later('align-left', 'Align Left', 'Arrange', '0.4.0', 'alignLeftEdge'),
    later('align-center', 'Align Centre', 'Arrange', '0.4.0', 'alignHcenterEdge'),
    later('align-right', 'Align Right', 'Arrange', '0.4.0', 'alignRightEdge'),
    later('align-top', 'Align Top', 'Arrange', '0.4.0', 'alignTopEdge'),
    later('align-middle', 'Align Middle', 'Arrange', '0.4.0', 'alignVcenterEdge'),
    later('align-bottom', 'Align Bottom', 'Arrange', '0.4.0', 'alignBottomEdge'),
    later('distribute-h', 'Distribute Horizontally', 'Arrange', '0.4.0', 'distributeH'),
    later('distribute-v', 'Distribute Vertically', 'Arrange', '0.4.0', 'distributeV'),
    later('group', 'Group', 'Arrange', '0.4.0', 'group'),
    later('ungroup', 'Ungroup', 'Arrange', '0.4.0', 'ungroup'),
    later('rotate-90', 'Rotate 90 Degrees', 'Arrange', '0.4.0', 'rotate'),

    later('show-analysis', 'Show Analysis', 'Analysis', '0.6.0'),
    later('compute-properties', 'Compute Properties', 'Analysis', '0.6.0'),
    later('copy-analysis', 'Copy Analysis', 'Analysis', '0.6.0', 'copy'),

    later('view-3d', '3D View', '3D', '0.10.0', 'model3d'),
    later('build-3d', 'Build 3D from 2D', '3D', '0.10.0', 'model3d'),
    later('minimize-3d', 'Minimise Energy', '3D', '0.10.0'),
    later('conformers', 'Conformers...', '3D', '0.10.0'),

    { id: 'next-window', label: () => t('Next Window'), group: 'Window', run: () => deps.nextWindow() },
    { id: 'agents', label: () => t('Agents and MCP...'), group: 'Window', icon: 'agent', run: () => deps.agents() },

    { id: 'help', label: () => t('FormChem Help'), group: 'Help', keys: ['F1'], icon: 'info', run: () => deps.help() },
    { id: 'whats-new', label: () => t("What's New"), group: 'Help', run: () => deps.whatsNew() },
    { id: 'shortcuts', label: () => t('Keyboard Shortcuts'), group: 'Help', keys: ['Mod+/'], run: () => deps.shortcuts() },
    later('demos', 'Demos', 'Help', '0.13.0'),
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
