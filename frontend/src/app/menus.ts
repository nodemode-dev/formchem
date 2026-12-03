import type { MenuDef, MenuItem } from '../ui/menu';
import { isMacDesktop } from '../ui/native-menu';
import { CHEM_MENU_ITEMS } from './chem-commands';

export type MenuSource = () => MenuItem[] | null | undefined;

const EXTENSIONS_FALLBACK: MenuItem[] = ['ext-panel', 'ext-reload', 'ext-manage'];

const EXPORT: MenuItem = { label: 'Export', items: ['export-png', 'export-svg', 'export-pdf', 'export-eps', '-', 'export-cdxml', 'export-mol', 'export-smiles'] };
const COPY_AS: MenuItem = { label: 'Copy As', items: ['copy-smiles', 'copy-cxsmiles', 'copy-molfile', 'copy-inchi', 'copy-inchikey', 'copy-smarts', '-', 'copy-svg', 'copy-png', '-', 'copy-cdxml'] };
const REACTION_COPY: MenuItem = { label: 'Copy Reaction As', items: ['copy-reaction-smiles', 'copy-reaction-rxn'] };
const REACTION_EXPORT: MenuItem = { label: 'Export Reaction', items: ['export-reaction-smiles', 'export-reaction-rxn'] };
const GRID: MenuItem = { label: 'Grid', items: ['show-grid', 'snap-to-grid', '-', 'grid-lines', 'grid-dots', 'grid-crosses', 'grid-isometric', 'grid-isometric-dots', 'grid-hex', 'grid-hex-dots', '-', 'grid-settings'] };
const ALIGN: MenuItem ={ label: 'Align', items: ['align-left', 'align-center', 'align-right', '-', 'align-top', 'align-middle', 'align-bottom'] };
const SPECTRUM: MenuItem = { label: 'Spectrum', items: ['edit-spectrum', '-', 'pick-peaks', 'integrate', '-', 'link-peak-to-atoms', 'unlink', '-', 'spectrum-y-mode', 'export-spectrum'] };

export function buildMenus(extensionItems?: MenuSource, recentItems?: MenuSource): MenuDef[] {
  const recent = (): MenuItem => {
    const list = recentItems?.() ?? [];
    return { label: 'Open Recent', items: list.length ? [...list, '-', 'open-recent'] : ['open-recent'] };
  };
  return [
    { label: 'File', items: () => ['home', 'new-document', 'open', recent(), '-', 'new-window', 'close-window', 'close-document', '-', 'save', 'save-as', 'save-copy', '-', 'import', EXPORT, 'print', '-', 'preferences'] },
    { label: 'Edit', items: ['undo', 'redo', '-', 'cut', 'copy', COPY_AS, 'copy-name', 'paste', 'paste-special', 'duplicate', 'delete', '-', 'select-all', '-', 'find', 'find-next', 'find-previous', 'replace', ...CHEM_MENU_ITEMS.edit] },
    { label: 'View', items: () => ['zoom-in', 'zoom-out', 'zoom-fit', 'zoom-100', '-', GRID, 'dark-page', 'show-rulers', 'clear-guides', '-', ...CHEM_MENU_ITEMS.view, '-', 'toggle-analysis', 'show-stoichiometry', '-', 'view-terminal', 'new-terminal', 'claude-code', 'agent-chat', 'command-palette', ...(isMacDesktop() ? ['-', 'menus-in-window'] : [])] },
    { label: 'Insert', items: ['insert-smiles', 'insert-name', 'insert-template', '-', 'insert-text', 'insert-arrow', 'insert-shape', 'insert-table', 'insert-image', '-', 'open-spectrum'] },
    { label: 'Structure', items: ['clean-structure', 'layout-structure', '-', ...CHEM_MENU_ITEMS.structure, '-', 'check-structure', 'standardise', 'compute-properties', '-', 'flip-horizontal', 'flip-vertical'] },
    { label: 'Reaction', items: ['add-reaction-arrow', 'perceive-reactions', 'set-reaction-roles', '-', 'map-atoms', 'clear-mapping', '-', 'check-reaction', 'balance-reaction', '-', 'show-stoichiometry', 'stoichiometry-grid', '-', 'paste-reaction', REACTION_COPY, REACTION_EXPORT] },
    { label: 'Arrange', items: ['bring-front', 'bring-forward', 'send-backward', 'send-back', '-', ALIGN, 'distribute-h', 'distribute-v', '-', 'rotate-90', '-', 'scale-selection', 'scale-up', 'scale-down', 'scale-labels', '-', 'group', 'ungroup'] },
    { label: 'Analysis', items: ['show-analysis', ...CHEM_MENU_ITEMS.analysis, '-', 'predict-nmr-1h', 'predict-nmr-13c', 'nmr-refresh', '-', SPECTRUM] },
    { label: '3D', items: ['view-3d', '-', 'build-3d', 'minimize-3d', 'conformers'] },
    { label: 'Window', items: ['next-window', '-', 'agents', 'agent-activity'] },
    { label: 'Extensions', items: () => { const own = extensionItems?.(); return own?.length ? own : EXTENSIONS_FALLBACK; } },
    { label: 'Help', items: ['help', 'whats-new', 'shortcuts', 'demos', '-', 'help-github', 'report-issue', '-', 'check-for-updates', 'system-info', 'about'] },
  ];
}
