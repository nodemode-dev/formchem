import type { MenuDef, MenuItem } from '../ui/menu';
import { isMacDesktop } from '../ui/native-menu';
import { CHEM_MENU_ITEMS } from './chem-commands';

export type MenuSource = () => MenuItem[] | null | undefined;

const EXTENSIONS_FALLBACK: MenuItem[] = ['ext-panel', 'ext-reload', 'ext-manage'];

const EXPORT: MenuItem = { label: 'Export', items: ['export-png', 'export-tiff', 'export-jpeg', 'export-webp', 'export-svg', 'export-pdf', 'export-eps', '-', 'export-cdxml', 'export-mol', 'export-smiles', '-', 'export-3d-file'] };
const PAGES: MenuItem = { label: 'Pages', items: ['new-page', 'duplicate-page', 'delete-page', '-', 'move-page-left', 'move-page-right', '-', 'next-page', 'previous-page', '-', 'page-setup', 'fit-page-to-drawing'] };
const SYMBOLS: MenuItem = { label: 'Symbol', items: ['insert-heat', 'insert-light', 'insert-arrow-equals'] };
const STYLE: MenuItem = { label: 'Style', items: ['apply-style-document', 'apply-style-selection', '-', 'export-style', 'import-style'] };
const TEXT: MenuItem = { label: 'Text', items: ['edit-text-formatted', '-', 'text-bold', 'text-italic', 'text-underline', 'text-subscript', 'text-superscript', 'text-plain', 'text-formula', '-', 'text-align-left', 'text-align-centre', 'text-align-right', 'text-align-justify', 'text-line-spacing'] };
const LABEL_POSITION: MenuItem = { label: 'Label Position', items: ['label-position-auto', 'label-position-left', 'label-position-right', 'label-position-centre', 'label-position-above', 'label-position-below'] };
const ATOMS: MenuItem = { label: 'Atoms', items: ['atom-properties', 'periodic-table-tool', '-', 'toggle-atom-numbers', 'toggle-circled-charges', 'toggle-lone-pair-bars'] };
const ROTATE: MenuItem = { label: 'Rotate', items: ['rotate-90', 'rotate-90-left', 'rotate-by-angle'] };
const TABLE: MenuItem = { label: 'Table', items: ['edit-table-cell', 'table-add-row', 'table-add-column', 'table-auto-grow'] };
const TLC: MenuItem = { label: 'TLC Plate', items: ['tlc-add-lane', 'tlc-duplicate-lane', 'tlc-delete-lane', 'tlc-lane-label', '-', 'tlc-show-rf', 'tlc-rf-values'] };
const COPY_AS: MenuItem = { label: 'Copy As', items: ['copy-smiles', 'copy-cxsmiles', 'copy-molfile', 'copy-inchi', 'copy-inchikey', 'copy-smarts', 'copy-helm', '-', 'copy-svg', 'copy-png', 'copy-live-structure', '-', 'copy-cdxml'] };
const ELEMENT_COLOURS: MenuItem = { label: 'Element Colours', items: ['element-palette-standard', 'element-palette-high-contrast', 'element-palette-colour-blind'] };
const REACTION_COPY: MenuItem = { label: 'Copy Reaction As', items: ['copy-reaction-smiles', 'copy-reaction-rxn'] };
const REACTING: MenuItem = { label: 'Reacting Centre', items: ['reacting-formed', 'reacting-broken', 'reacting-order', 'reacting-stereo', 'reacting-unchanged', 'reacting-none'] };
const REACTION_EXPORT: MenuItem = { label: 'Export Reaction', items: ['export-reaction-smiles', 'export-reaction-rxn'] };
const GRID: MenuItem = { label: 'Grid', items: ['show-grid', 'snap-to-grid', 'snap-atoms-to-grid', '-', 'grid-lines', 'grid-dots', 'grid-crosses', 'grid-isometric', 'grid-isometric-dots', 'grid-hex', 'grid-hex-dots', '-', 'grid-settings'] };
const ALIGN: MenuItem ={ label: 'Align', items: ['align-left', 'align-center', 'align-right', '-', 'align-top', 'align-middle', 'align-bottom'] };
const SPECTRUM: MenuItem = { label: 'Spectrum', items: ['edit-spectrum', '-', 'pick-peaks', 'integrate', '-', 'link-peak-to-atoms', 'unlink', '-', 'spectrum-y-mode', 'export-spectrum'] };
const DISPLAY_3D: MenuItem = { label: 'Display', items: ['style-wire', 'style-stick', 'style-ballstick', 'style-spacefill', 'style-cartoon', '-', 'colour-3d', 'labels-3d', 'hbonds-3d', 'binding-site-3d', 'projection-3d'] };
const DB_VIEWS: MenuItem = { label: 'View As', items: ['db-view-table', 'db-view-gallery', 'db-view-form', 'db-view-plot', 'db-view-notebook'] };
const NOTEBOOK: MenuItem = { label: 'Notebook', items: ['db-view-notebook', '-', 'nb-new-entry', 'nb-sign-entry', 'nb-export-entry', 'nb-save-scheme'] };
const INTERFACE_SIZE: MenuItem = { label: 'Interface Size', items: ['ui-zoom-in', 'ui-zoom-out', 'ui-actual-size'] };
const SURFACE_3D: MenuItem ={ label: 'Surface', items: ['surface-none', 'surface-vdw', 'surface-sas', 'surface-ses', 'surface-esp'] };

export function buildMenus(extensionItems?: MenuSource, recentItems?: MenuSource): MenuDef[] {
  const recent = (): MenuItem => {
    const list = recentItems?.() ?? [];
    return { label: 'Open Recent', items: list.length ? [...list, '-', 'open-recent'] : ['open-recent'] };
  };
  return [
    { label: 'File', items: () => ['home', 'new-document', 'open', recent(), '-', 'new-database', 'open-database', 'show-databases', '-', 'new-window', 'close-window', 'close-document', '-', 'save', 'save-as', 'save-copy', 'library-save-template', '-', 'import', EXPORT, 'page-setup', 'print', '-', 'preferences'] },
    { label: 'Edit', items: ['undo', 'redo', 'undo-agent-changes', 'save-undo-history', '-', 'cut', 'copy', COPY_AS, 'copy-name', 'paste', 'paste-special', 'duplicate', 'delete', '-', 'select-all', 'select-scheme', 'toggle-select-tool', '-', 'find', 'find-next', 'find-previous', 'replace', ...CHEM_MENU_ITEMS.edit] },
    { label: 'View', items: () => ['zoom-in', 'zoom-out', 'zoom-fit', 'zoom-100', INTERFACE_SIZE, '-', 'a11y-focus-structure', 'a11y-describe', 'a11y-next-atom', 'a11y-previous-atom', ELEMENT_COLOURS, '-', PAGES, GRID, 'dark-page', 'show-rulers', 'smart-guides', 'clear-guides', '-', ...CHEM_MENU_ITEMS.view, '-', 'toggle-analysis', 'show-stoichiometry', '-', 'view-terminal', 'new-terminal', 'claude-code', 'agent-chat', 'command-palette', ...(isMacDesktop() ? ['-', 'menus-in-window'] : [])] },
    { label: 'Insert', items: ['insert-smiles', 'insert-name', 'insert-helm', 'insert-template', 'insert-glassware', '-', 'insert-text', 'insert-arrow', 'insert-shape', 'insert-table', 'insert-image', SYMBOLS, '-', 'open-spectrum', 'insert-3d-view', 'open-3d-structure'] },
    { label: 'Format', items: ['document-style', STYLE, '-', 'object-style', 'set-colour', '-', TEXT, LABEL_POSITION, '-', TABLE, TLC] },
    { label: 'Structure', items: ['clean-structure', 'layout-structure', '-', ...CHEM_MENU_ITEMS.structure, 'define-abbreviation', ATOMS, '-', 'join-atoms', 'fixed-bond-length', '-', 'check-structure', 'standardise', 'compute-properties', '-', 'add-to-database', 'star-structure', '-', 'flip-horizontal', 'flip-vertical', 'flip-keeps-wedges'] },
    { label: 'Reaction', items: ['add-reaction-arrow', 'perceive-reactions', 'set-reaction-roles', '-', 'map-atoms', 'clear-mapping', '-', 'check-reaction', 'balance-reaction', '-', 'space-reaction', 'space-reaction-repeat', 'fit-arrow-to-conditions', 'conditions-as-footnotes', '-', 'set-atom-map-number', REACTING, '-', 'show-stoichiometry', 'stoichiometry-grid', '-', 'paste-reaction', REACTION_COPY, REACTION_EXPORT] },
    { label: 'Arrange', items: ['bring-front', 'bring-forward', 'send-backward', 'send-back', '-', ALIGN, 'distribute-h', 'distribute-v', '-', ROTATE, '-', 'scale-selection', 'scale-up', 'scale-down', 'scale-labels', '-', 'group', 'ungroup', 'group-integral', '-', 'renumber-compounds'] },
    { label: 'Analysis', items: ['show-analysis', ...CHEM_MENU_ITEMS.analysis, '-', 'predict-nmr-1h', 'predict-nmr-13c', 'nmr-refresh', '-', SPECTRUM] },
    { label: '3D', items: ['view-3d', 'insert-3d-view', 'open-3d-structure', 'open-pdb-id', 'extract-ligand', '-', 'build-3d', 'minimize-3d', 'repair-hydrogens-3d', 'conformers', 'cancel-conformers', 'dihedral-scan', '-', 'measure-3d', 'rotate-bond-3d', 'energy-terms-3d', 'surface-metrics-3d', '-', 'xtb-optimise', 'crest-conformers', '-', DISPLAY_3D, SURFACE_3D, '-', 'export-3d-png', 'export-gltf', 'export-3d-file'] },
    { label: 'Database', items: ['show-databases', '-', 'new-database', 'open-database', 'close-database', '-', 'add-to-database', 'db-search', 'db-advanced-search', 'db-save-query', 'db-combine-hitlists', '-', 'db-import', 'db-export', '-', DB_VIEWS, NOTEBOOK, '-', 'database-fields', 'database-settings'] },
    { label: 'Window', items: ['next-window', '-', 'structure-library', 'abbreviation-library', 'periodic-table', 'constants-units', '-', 'agents', 'agent-activity'] },
    { label: 'Extensions', items: () => { const own = extensionItems?.(); return own?.length ? own : EXTENSIONS_FALLBACK; } },
    { label: 'Help', items: ['help', 'whats-new', 'shortcuts', 'demos', '-', 'help-github', 'report-issue', '-', 'check-for-updates', 'system-info', 'about'] },
  ];
}
