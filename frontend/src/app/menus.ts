import type { MenuDef, MenuItem } from '../ui/menu';
import { isMacDesktop } from '../ui/native-menu';
import { CHEM_MENU_ITEMS } from './chem-commands';

export type MenuSource = () => MenuItem[] | null | undefined;

const EXTENSIONS_FALLBACK: MenuItem[] = ['ext-panel', 'ext-reload', 'ext-manage'];

const EXPORT: MenuItem = { label: 'Export', items: ['export-png', 'export-svg', 'export-pdf', 'export-eps', '-', 'export-cdxml', 'export-mol', 'export-smiles', '-', 'export-3d-file'] };
const COPY_AS: MenuItem = { label: 'Copy As', items: ['copy-smiles', 'copy-cxsmiles', 'copy-molfile', 'copy-inchi', 'copy-inchikey', 'copy-smarts', 'copy-helm', '-', 'copy-svg', 'copy-png', 'copy-live-structure', '-', 'copy-cdxml'] };
const ELEMENT_COLOURS: MenuItem = { label: 'Element Colours', items: ['element-palette-standard', 'element-palette-high-contrast', 'element-palette-colour-blind'] };
const REACTION_COPY: MenuItem = { label: 'Copy Reaction As', items: ['copy-reaction-smiles', 'copy-reaction-rxn'] };
const REACTION_EXPORT: MenuItem = { label: 'Export Reaction', items: ['export-reaction-smiles', 'export-reaction-rxn'] };
const GRID: MenuItem = { label: 'Grid', items: ['show-grid', 'snap-to-grid', '-', 'grid-lines', 'grid-dots', 'grid-crosses', 'grid-isometric', 'grid-isometric-dots', 'grid-hex', 'grid-hex-dots', '-', 'grid-settings'] };
const ALIGN: MenuItem ={ label: 'Align', items: ['align-left', 'align-center', 'align-right', '-', 'align-top', 'align-middle', 'align-bottom'] };
const SPECTRUM: MenuItem = { label: 'Spectrum', items: ['edit-spectrum', '-', 'pick-peaks', 'integrate', '-', 'link-peak-to-atoms', 'unlink', '-', 'spectrum-y-mode', 'export-spectrum'] };
const DISPLAY_3D: MenuItem = { label: 'Display', items: ['style-wire', 'style-stick', 'style-ballstick', 'style-spacefill', 'style-cartoon'] };
const DB_VIEWS: MenuItem = { label: 'View As', items: ['db-view-table', 'db-view-gallery', 'db-view-form', 'db-view-plot', 'db-view-notebook'] };
const NOTEBOOK: MenuItem = { label: 'Notebook', items: ['db-view-notebook', '-', 'nb-new-entry', 'nb-sign-entry', 'nb-export-entry', 'nb-save-scheme'] };
const SURFACE_3D: MenuItem ={ label: 'Surface', items: ['surface-none', 'surface-vdw', 'surface-sas', 'surface-ses', 'surface-esp'] };

export function buildMenus(extensionItems?: MenuSource, recentItems?: MenuSource): MenuDef[] {
  const recent = (): MenuItem => {
    const list = recentItems?.() ?? [];
    return { label: 'Open Recent', items: list.length ? [...list, '-', 'open-recent'] : ['open-recent'] };
  };
  return [
    { label: 'File', items: () => ['home', 'new-document', 'open', recent(), '-', 'new-database', 'open-database', 'show-databases', '-', 'new-window', 'close-window', 'close-document', '-', 'save', 'save-as', 'save-copy', 'library-save-template', '-', 'import', EXPORT, 'print', '-', 'preferences'] },
    { label: 'Edit', items: ['undo', 'redo', '-', 'cut', 'copy', COPY_AS, 'copy-name', 'paste', 'paste-special', 'duplicate', 'delete', '-', 'select-all', '-', 'find', 'find-next', 'find-previous', 'replace', ...CHEM_MENU_ITEMS.edit] },
    { label: 'View', items: () => ['zoom-in', 'zoom-out', 'zoom-fit', 'zoom-100', '-', 'a11y-focus-structure', 'a11y-describe', 'a11y-next-atom', 'a11y-previous-atom', ELEMENT_COLOURS, '-', GRID, 'dark-page', 'show-rulers', 'clear-guides', '-', ...CHEM_MENU_ITEMS.view, '-', 'toggle-analysis', 'show-stoichiometry', '-', 'view-terminal', 'new-terminal', 'claude-code', 'agent-chat', 'command-palette', ...(isMacDesktop() ? ['-', 'menus-in-window'] : [])] },
    { label: 'Insert', items: ['insert-smiles', 'insert-name', 'insert-helm', 'insert-template', '-', 'insert-text', 'insert-arrow', 'insert-shape', 'insert-table', 'insert-image', '-', 'open-spectrum', 'insert-3d-view', 'open-3d-structure'] },
    { label: 'Structure', items: ['clean-structure', 'layout-structure', '-', ...CHEM_MENU_ITEMS.structure, '-', 'check-structure', 'standardise', 'compute-properties', '-', 'add-to-database', 'star-structure', '-', 'flip-horizontal', 'flip-vertical'] },
    { label: 'Reaction', items: ['add-reaction-arrow', 'perceive-reactions', 'set-reaction-roles', '-', 'map-atoms', 'clear-mapping', '-', 'check-reaction', 'balance-reaction', '-', 'show-stoichiometry', 'stoichiometry-grid', '-', 'paste-reaction', REACTION_COPY, REACTION_EXPORT] },
    { label: 'Arrange', items: ['bring-front', 'bring-forward', 'send-backward', 'send-back', '-', ALIGN, 'distribute-h', 'distribute-v', '-', 'rotate-90', '-', 'scale-selection', 'scale-up', 'scale-down', 'scale-labels', '-', 'group', 'ungroup'] },
    { label: 'Analysis', items: ['show-analysis', ...CHEM_MENU_ITEMS.analysis, '-', 'predict-nmr-1h', 'predict-nmr-13c', 'nmr-refresh', '-', SPECTRUM] },
    { label: '3D', items: ['view-3d', 'insert-3d-view', 'open-3d-structure', 'extract-ligand', '-', 'build-3d', 'minimize-3d', 'conformers', 'dihedral-scan', 'measure-3d', '-', 'xtb-optimise', 'crest-conformers', '-', DISPLAY_3D, SURFACE_3D, '-', 'export-3d-png', 'export-gltf', 'export-3d-file'] },
    { label: 'Database', items: ['show-databases', '-', 'new-database', 'open-database', 'close-database', '-', 'add-to-database', 'db-search', 'db-advanced-search', 'db-save-query', 'db-combine-hitlists', '-', 'db-import', 'db-export', '-', DB_VIEWS, NOTEBOOK, '-', 'database-fields', 'database-settings'] },
    { label: 'Window', items: ['next-window', '-', 'structure-library', '-', 'agents', 'agent-activity'] },
    { label: 'Extensions', items: () => { const own = extensionItems?.(); return own?.length ? own : EXTENSIONS_FALLBACK; } },
    { label: 'Help', items: ['help', 'whats-new', 'shortcuts', 'demos', '-', 'help-github', 'report-issue', '-', 'check-for-updates', 'system-info', 'about'] },
  ];
}
