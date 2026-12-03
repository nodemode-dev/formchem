import { fragmentSelection, fragmentsTouched, isEmpty } from '../canvas/selection';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import { fragmentBounds, newId, type Id, type Model3dObject, type Model3dStyle } from '../engine/model';
import { threeApi, untilRev, type StructureFormat } from '../engine/three-api';
import { t } from '../i18n';
import type { File3dFormat } from '../ui/structure3d-dialogs';
import { toast } from '../ui/toast';
import type { ExportKind, SurfaceChoice, View3dHost, View3dPanel, View3dTarget } from '../ui/view3d-panel';
import { VERSION } from '../version';
import { commandStateChanged } from './commands-shell';
import { safeFileName, saveFile } from './save-file';

export interface View3dDeps { view: CanvasView; homeOpen(): boolean }

export const VIEW3D_COMMAND_IDS: readonly string[] = [
  'view-3d', 'build-3d', 'minimize-3d', 'conformers', 'insert-3d-view', 'open-3d-structure', 'extract-ligand', 'dihedral-scan', 'measure-3d', 'export-3d-png', 'export-gltf', 'export-3d-file',
  'surface-none', 'surface-vdw', 'surface-sas', 'surface-ses', 'surface-esp',
  'style-wire', 'style-stick', 'style-ballstick', 'style-spacefill', 'style-cartoon',
];

export const VIEW3D_MENU: readonly (string | '-')[] = [
  'view-3d', 'insert-3d-view', 'open-3d-structure', 'extract-ligand', '-', 'build-3d', 'minimize-3d', 'conformers', 'dihedral-scan', 'measure-3d', '-',
  'style-wire', 'style-stick', 'style-ballstick', 'style-spacefill', 'style-cartoon', '-', 'surface-none', 'surface-vdw', 'surface-sas', 'surface-ses', 'surface-esp', '-', 'export-3d-png', 'export-gltf', 'export-3d-file',
];

const FILE_MIME: Record<File3dFormat, string> = { mol: 'chemical/x-mdl-molfile', sdf: 'chemical/x-mdl-sdfile', pdb: 'chemical/x-pdb', xyz: 'chemical/x-xyz' };
const FILE_KIND: Record<File3dFormat, string> = { mol: 'MDL Molfile', sdf: 'SD File', pdb: 'PDB', xyz: 'XYZ' };

const MODEL_PT = 180;
const GAP_PT = 24;
const STRUCTURE_ACCEPT = '.pdb,.ent,.cif,.mmcif,.sdf,.mol,chemical/x-pdb,chemical/x-mmcif';
const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

let panel: View3dPanel | null = null;
let loading: Promise<View3dPanel> | null = null;

function loadPanel(): Promise<View3dPanel> {
  loading ??= import('../ui/view3d-panel').then((m) => {
    panel = m.view3dPanel();
    panel.exporter = (kind) => exportView(kind);
    return panel;
  }).catch((e: unknown) => { loading = null; throw e; });
  return loading;
}

const panelOpen = (): boolean => !!panel?.isOpen;

function formatOf(name: string): StructureFormat | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return ext === 'pdb' || ext === 'ent' ? 'pdb' : ext === 'cif' || ext === 'mmcif' ? 'cif' : ext === 'sdf' ? 'sdf' : ext === 'mol' ? 'mol' : null;
}

function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = STRUCTURE_ACCEPT;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.click();
  });
}

async function exportView(kind: ExportKind): Promise<void> {
  const p = panel;
  if (!p) return;
  const base = safeFileName(p.title(), 'Molecule');
  try {
    if (kind === 'glb') {
      const scene = p.scene();
      if (!scene?.atoms.length) { toast(t('Nothing to export: the 3D view is empty.')); return; }
      const { writeGlb } = await import('../io/glb');
      const data = writeGlb(scene, { generator: `FormChem ${VERSION}`, name: base });
      const r = await saveFile({ name: `${base}.glb`, mime: 'model/gltf-binary', data, kind: 'glTF' });
      if (r.saved) toast(`${t('Exported')} ${r.name}`);
      return;
    }
    const uri = p.png(kind === 'png-clear');
    if (!uri) { toast(t('Nothing to export: the 3D view is empty.')); return; }
    const bytes = new Uint8Array(await (await fetch(uri)).arrayBuffer());
    const r = await saveFile({ name: `${base}-3d.png`, mime: 'image/png', data: bytes, kind: 'PNG' });
    if (r.saved) toast(`${t('Exported')} ${r.name}`);
  } catch (e) {
    toast(`${t('Export failed')}: ${errText(e)}`, 'error');
  }
}

export function registerView3dCommands(deps: View3dDeps): () => void {
  const { view } = deps;
  const open = (): boolean => !!view.client && !deps.homeOpen();

  const selectedFragment = (): Id | null => {
    if (!view.client) return null;
    const doc = view.doc;
    const sel = view.selection();
    if (!isEmpty(sel)) {
      for (const id of [...fragmentsTouched(sel), ...sel.objects]) {
        const o = doc.objects[id];
        if (o?.kind === 'fragment' && Object.keys(o.atoms).length) return id;
        if (o?.kind === 'model3d' && 'fragment' in o.source) return o.source.fragment;
      }
    }
    const frags = (view.page()?.order ?? []).filter((id) => doc.objects[id]?.kind === 'fragment');
    return frags.length === 1 ? frags[0] : null;
  };

  const selectedModel = (): Id | null => {
    if (!view.client) return null;
    const sel = view.selection();
    if (sel.atoms.size || sel.bonds.size || sel.objects.size !== 1) return null;
    const id = [...sel.objects][0];
    return view.doc.objects[id]?.kind === 'model3d' ? id : null;
  };

  const host: View3dHost = {
    client: () => (deps.homeOpen() ? null : view.client),
    selectedFragment,
    onSelection: (fn) => view.on('selection', fn),
  };

  const show = async (target?: View3dTarget): Promise<View3dPanel> => {
    const p = await loadPanel();
    const model = selectedModel();
    await p.open(host, target ?? (model ? { object: model } : {}));
    commandStateChanged();
    return p;
  };

  const withPanel = (fn: (p: View3dPanel) => unknown) => async (): Promise<unknown> => fn(await show(panel?.isOpen ? currentTarget() : undefined));
  const currentTarget = (): View3dTarget | undefined => (panel?.boundObject ? { object: panel.boundObject } : undefined);

  async function insertView(): Promise<Id | null> {
    const client = view.client, page = view.page();
    const fid = selectedFragment();
    if (!client || !page || !fid) { toast(t('Select a structure to show in 3D.')); return null; }
    let frag = client.doc.objects[fid];
    if (frag?.kind !== 'fragment') return null;
    if (!frag.conformers?.length) {
      try {
        const a = await threeApi.build(client.id, fid, { minimise: true });
        await untilRev(client, a.rev);
      } catch (e) {
        toast(`${t('Build 3D')}: ${errText(e)}`, 'error');
        return null;
      }
      frag = client.doc.objects[fid];
      if (frag?.kind !== 'fragment') return null;
    }
    const b = fragmentBounds(frag);
    const obj: Model3dObject = {
      id: newId('o'), kind: 'model3d',
      x: (b ? b.x + b.w : 0) + GAP_PT, y: (b ? b.y + b.h / 2 : 0) - MODEL_PT / 2, w: MODEL_PT, h: MODEL_PT,
      source: { fragment: fid }, display: 'ballstick',
    };
    const tx = client.commit(t('Insert 3D View'), [
      { op: 'set', path: ['objects', obj.id], value: obj },
      { op: 'ins', path: ['pages', { id: page.id }, 'order'], value: obj.id },
    ]);
    if (!tx) return null;
    await show({ object: obj.id });
    return obj.id;
  }

  async function openStructure(): Promise<Id | null> {
    const file = await pickFile();
    if (!file) return null;
    const format = formatOf(file.name);
    if (!format) { toast(t('Choose a PDB, mmCIF, SDF or MOL file.'), 'error'); return null; }
    const client = view.client, page = view.page();
    if (client && page && !deps.homeOpen()) {
      const r = view.root.getBoundingClientRect();
      const at = view.toDoc(r.left + r.width / 2, r.top + r.height / 2);
      try {
        const a = await threeApi.open(client.id, file, { page: page.id, x: at[0] - MODEL_PT / 2, y: at[1] - MODEL_PT / 2 });
        await untilRev(client, a.rev);
        const id = a.object?.id ?? null;
        if (id && client.doc.objects[id]) { await show({ object: id }); return id; }
      } catch (e) {
        toast(`${t('Could not place the 3D structure on the page')}: ${errText(e)}`, 'error');
      }
    }
    const p = await loadPanel();
    await p.showLocal(host, await file.text(), format, file.name);
    return null;
  }

  const fileModel = (): Id | null => {
    if (!view.client) return null;
    const id = selectedModel() ?? panel?.boundObject ?? null;
    const o = id ? view.doc.objects[id] : null;
    return o?.kind === 'model3d' && 'media' in o.source && (o.source.format === 'pdb' || o.source.format === 'cif') ? id : null;
  };

  async function extractLigand(given?: string): Promise<unknown> {
    const client = view.client;
    const id = fileModel();
    const o = client && id ? client.doc.objects[id] : null;
    if (!client || !id || o?.kind !== 'model3d') { toast(t('Select a 3D object opened from a PDB or mmCIF file.')); return null; }
    try {
      let ligand = given;
      if (ligand === undefined) {
        const all = (await threeApi.structure(client.id, id)).summary.ligands;
        if (!all.length) { toast(t('This model has no ligands.')); return null; }
        ligand = all.length === 1 ? all[0].key : (await (await import('../ui/structure3d-dialogs')).askLigand(all, o.focus?.residue)) ?? undefined;
        if (!ligand) return null;
      }
      const a = await threeApi.extractLigand(client.id, id, { ligand, x: o.x + o.w + GAP_PT, y: o.y });
      await untilRev(client, a.rev);
      const f = a.fragment ? client.doc.objects[a.fragment] : null;
      if (f?.kind === 'fragment' && view.client === client) view.setSelection(fragmentSelection(f));
      const key = a.ligand?.key ?? ligand;
      toast(`${t('Extracted')} ${key}: ${a.smiles}${a.bonds === 'perceived' ? ` (${t('bond orders inferred')})` : ''}`);
      return { fragment: a.fragment, ligand: key, smiles: a.smiles, bonds: a.bonds, warnings: a.warnings.map((w) => w.text) };
    } catch (e) {
      toast(`${t('Could not extract the ligand')}: ${errText(e)}`, 'error');
      throw e;
    }
  }

  async function exportFile(params?: Record<string, unknown>): Promise<unknown> {
    const client = view.client;
    if (!client) return null;
    const model = selectedModel() || !selectedFragment() ? fileModel() : null;
    const m = model ? client.doc.objects[model] : null;
    try {
      if (m?.kind === 'model3d' && 'media' in m.source) {
        const fmt = m.source.format === 'pdb' ? 'pdb' : 'cif';
        const name = client.doc.media?.[m.source.media]?.name || `${safeFileName(client.doc.title, 'Structure')}.${fmt}`;
        const text = await threeApi.mediaText(client.id, m.source.media);
        const r = await saveFile({ name, mime: fmt === 'pdb' ? 'chemical/x-pdb' : 'chemical/x-mmcif', data: text, kind: fmt === 'pdb' ? 'PDB' : 'mmCIF' });
        if (r.saved) toast(`${t('Exported')} ${r.name}`);
        return r.saved ? `Saved the original ${fmt} file to ${r.path ?? r.name}` : 'Cancelled';
      }
      const fid = selectedFragment();
      const frag = fid ? client.doc.objects[fid] : null;
      if (!fid || frag?.kind !== 'fragment') { toast(t('Select a structure to show in 3D.')); return null; }
      const count = frag.conformers?.length ?? 0;
      if (!count) { toast(t('No 3D coordinates yet: Build 3D makes a conformer from the drawing.')); return null; }
      const given = (['mol', 'sdf', 'pdb', 'xyz'] as const).find((f) => f === params?.format) ?? null;
      const ask = given ?{ format: given, all: typeof params?.all === 'boolean' ? params.all : given === 'sdf' } : await (await import('../ui/structure3d-dialogs')).askFile3d(count);
      if (!ask) return null;
      const a = await threeApi.file(client.id, fid, ask.format, ask.all && ask.format !== 'mol' ? 'all' : undefined);
      const name = a.filename || `${safeFileName(client.doc.title, 'Structure')}.${ask.format}`;
      const r = await saveFile({ name, mime: FILE_MIME[ask.format], data: a.text, kind: FILE_KIND[ask.format] });
      if (r.saved) toast(`${t('Exported')} ${r.name}`);
      return r.saved ? `Saved ${a.count} conformer${a.count === 1 ? '' : 's'} as ${ask.format} to ${r.path ?? r.name}` : 'Cancelled';
    } catch (e) {
      toast(`${t('Export failed')}: ${errText(e)}`, 'error');
      throw e;
    }
  }

  view.root.addEventListener('dblclick', (e) => {
    if (!open()) return;
    const at = view.toDoc(e.clientX, e.clientY);
    const hit = view.hitTest(at);
    const id = hit.kind === 'object' ? hit.object : null;
    const o = id ? view.doc.objects[id] : null;
    if (!id || o?.kind !== 'model3d') return;
    e.preventDefault();
    view.setSelection({ atoms: new Set(), bonds: new Set(), objects: new Set([id]) });
    void show({ object: id });
  });

  const needDrawing = 'Open or create a drawing first';
  const needView = 'Open the 3D View first';
  const style = (key: Model3dStyle, label: string, description: string): CommandDef => ({
    id: `style-${key}`, label: () => t(label), group: '3D', mutates: true, description,
    when: needView, enabled: panelOpen, run: withPanel((p) => p.setDisplay(key)),
  });
  const surface = (key: SurfaceChoice | 'esp', label: string, description: string): CommandDef => ({
    id: `surface-${key}`, label: () => t(label), group: '3D', mutates: true, description, when: needView, enabled: panelOpen,
    run: withPanel((p) => (key === 'esp' ? p.setEsp(true) : p.setSurface(key))),
  });

  const defs: CommandDef[] = [
    {
      id: 'view-3d', label: () => t('3D View'), group: '3D', icon: 'model3d', keys: ['Mod+3'],
      description: 'Opens the 3D View panel on the selected structure (or the selected 3D object on the page) and follows the selection. A structure needs 3D coordinates first: Build 3D makes them.',
      checked: panelOpen,
      run: async () => { if (panel?.isOpen && !selectedModel()) { panel.close(); commandStateChanged(); return; } await show(); },
    },
    {
      id: 'build-3d', label: () => t('Build 3D from 2D'), group: '3D', icon: 'model3d', mutates: true,
      description: 'Builds a 3D conformer of the selected structure from its 2D drawing (wedges, double-bond geometry and charges kept), minimises it with the chosen force field and stores it in the drawing as one undo step; the 3D View shows it.',
      when: needDrawing, enabled: open, run: withPanel((p) => p.build()),
    },
    {
      id: 'minimize-3d', label: () => t('Minimise Energy'), group: '3D', mutates: true,
      description: 'Minimises the shown conformer of the selected structure with the force field chosen in the 3D View (MMFF94 by default, UFF when MMFF94 has no parameters) and reports the energy before and after, as one undo step.',
      when: needDrawing, enabled: open, run: withPanel((p) => p.minimise()),
    },
    {
      id: 'conformers', label: () => t('Conformers...'), group: '3D', mutates: true,
      description: 'Generates a conformer ensemble of the selected structure (ETKDG, RMSD pruned, each minimised) and keeps those within an energy window; with n, window and method it runs without the dialog.',
      params: {
        n: { type: 'integer', min: 1, max: 1000, description: 'Conformers to generate', example: '50' },
        window: { type: 'number', min: 0.1, max: 100, description: 'Energy window in kcal/mol', example: '10' },
        method: { type: 'string', enum: ['MMFF94', 'MMFF94s', 'UFF'], description: 'Force field' },
      },
      when: needDrawing, enabled: open,
      run: async (params) => {
        const p = await show(panel?.isOpen ? currentTarget() : undefined);
        const n = typeof params?.n === 'number' ? params.n : undefined;
        if (n === undefined) return p.conformers();
        const method = params?.method === 'UFF' || params?.method === 'MMFF94s' ? params.method : 'MMFF94';
        return p.conformers({ n, window: typeof params?.window === 'number' ? params.window : 10, method });
      },
    },
    {
      id: 'insert-3d-view', label: () => t('Insert 3D View'), group: '3D', icon: 'model3d', mutates: true,
      description: 'Places a 3D view of the selected structure on the page beside it (building 3D coordinates first when it has none) and opens the 3D View panel bound to it; turning or restyling the model updates the picture on the page.',
      when: needDrawing, enabled: open, run: () => insertView(),
    },
    {
      id: 'open-3d-structure', label: () => t('3D Structure File...'), group: '3D', icon: 'folderOpen', mutates: true,
      description: 'Opens a PDB, mmCIF, SDF or MOL file as a 3D object on the page (proteins as cartoon with ligands as ball and stick, waters hidden, the ligand focused) and shows it in the 3D View.',
      run: () => openStructure(),
    },
    {
      id: 'extract-ligand', label: () => t('Extract Ligand...'), group: '3D', icon: 'model3d', mutates: true,
      description: 'Turns a ligand of the selected 3D object (opened from a PDB or mmCIF file) into a 2D structure beside it as one undo step: bond orders from a built-in template for common ligands, otherwise inferred from the geometry and reported; the file coordinates become its conformer. With ligand it takes that one; without it asks when the model has several.',
      params: { ligand: { type: 'string', description: 'Ligand key chain:het:number, or a het code', example: 'A:ATP:301' } },
      when: 'Select a 3D object opened from a PDB or mmCIF file', enabled: () => open() && !!fileModel(),
      run: (params) => extractLigand(typeof params?.ligand === 'string' && params.ligand ? params.ligand : undefined),
    },
    {
      id: 'export-3d-file', label: () => t('Export 3D Structure...'), group: '3D', icon: 'download',
      description: 'Saves the 3D coordinates of the selected structure with every hydrogen: MDL molfile (the shown conformer), SD file (every conformer, with energy and method data fields), PDB or XYZ (the shown conformer, or every conformer as models or frames); a 3D object opened from a PDB or mmCIF file saves its original file. Without format it asks.',
      params: {
        format: { type: 'string', enum: ['mol', 'sdf', 'pdb', 'xyz'], description: 'File format' },
        all: { type: 'boolean', description: 'Every conformer instead of the shown one (default true for sdf)' },
      },
      when: needDrawing, enabled: open, run: (params) => exportFile(params),
    },
    {
      id: 'dihedral-scan', label: () => t('Dihedral Scan...'), group: '3D', icon: 'chartLine',
      description: 'Scans the dihedral of the four atoms picked in the 3D View (or its last dihedral measurement) with relaxed minimisation and plots angle against energy.',
      when: needView, enabled: panelOpen, run: withPanel((p) => p.scan()),
    },
    {
      id: 'measure-3d', label: () => t('Measure in 3D'), group: '3D', icon: 'ruler', mutates: true,
      description: 'Measures a distance (two atoms), angle (three) or dihedral (four) in the 3D View and lists it; with atoms (fragment atom ids such as a1, hydrogens as a1:h0, or PDB serial numbers) it measures those, else it switches to picking.',
      params: { atoms: { type: 'array', description: 'Two to four atom ids', example: '["a1", "a2"]' } },
      when: needView, enabled: panelOpen,
      run: async (params) => {
        const p = await show(currentTarget());
        const atoms = Array.isArray(params?.atoms) ? params.atoms.map(String) : [];
        const kind = atoms.length === 2 ? 'distance' : atoms.length === 3 ? 'angle' : atoms.length === 4 ? 'dihedral' : null;
        if (!kind) { p.setMeasure('distance'); return { measurements: p.marksNow() }; }
        const m = p.measureAtoms(kind, atoms);
        return m ? { kind: m.kind, value: m.value, atoms: m.atoms } : { error: 'those atoms are not in the 3D View' };
      },
    },
    {
      id: 'export-3d-png', label: () => t('Export 3D View as PNG...'), group: '3D', icon: 'download',
      description: 'Saves the 3D View as a PNG picture at its on-screen size; transparent leaves out the background.',
      params: { transparent: { type: 'boolean', description: 'Transparent background' } },
      when: needView, enabled: panelOpen, run: (params) => exportView(params?.transparent === true ? 'png-clear' : 'png'),
    },
    {
      id: 'export-gltf', label: () => t('Export 3D View as glTF...'), group: '3D', icon: 'download',
      description: 'Saves the 3D View as a binary glTF 2.0 file (.glb): atoms as spheres and bonds as cylinders with element colours, 1 angstrom = 1 cm, for 3D viewers, slides and printing.',
      when: needView, enabled: panelOpen, run: () => exportView('glb'),
    },
    surface('none', 'No Surface', 'Removes the molecular surface from the 3D View.'),
    surface('vdw', 'Van der Waals Surface', 'Shows the van der Waals surface in the 3D View.'),
    surface('sas', 'Solvent Accessible Surface', 'Shows the solvent accessible surface (probe 1.4 angstrom) in the 3D View.'),
    surface('ses', 'Solvent Excluded Surface', 'Shows the solvent excluded surface in the 3D View.'),
    surface('esp', 'ESP-Mapped Surface', 'Colours the surface by an approximate electrostatic potential from the engine\'s empirical partial charges (red negative, blue positive), with a legend naming the method.'),
    style('wire', 'Wire', 'Shows the 3D View in wire style; on a 3D object on the page the choice is saved with it.'),
    style('stick', 'Stick', 'Shows the 3D View in stick style; on a 3D object on the page the choice is saved with it.'),
    style('ballstick', 'Ball and Stick', 'Shows the 3D View in ball and stick style; on a 3D object on the page the choice is saved with it.'),
    style('spacefill', 'Space Filling', 'Shows the 3D View in space filling style; on a 3D object on the page the choice is saved with it.'),
    style('cartoon', 'Cartoon', 'Shows the 3D View in cartoon style (proteins and nucleic acids; ligands stay ball and stick); on a 3D object on the page the choice is saved with it.'),
  ];

  for (const id of VIEW3D_COMMAND_IDS) if (commands.get(id)?.enabled?.() === false && commands.get(id)?.description?.startsWith('Arrives in')) commands.unregister(id);
  return commands.register(...defs);
}
