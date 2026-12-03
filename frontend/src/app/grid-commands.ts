import {
  cleanSpec, docHasGrid, docSpec, formatLength, GRID_STRENGTHS, GRID_TYPES, GRID_UNITS, MAJOR_MAX, onGridChange, PT_PER, sameSpec, setSnap,
  setWindowGrid, snapOn, SPACING_MAX, SPACING_MIN, windowGrid, withType, type FullGridSpec,
} from '../canvas/grid';
import type { CanvasView } from '../canvas/view';
import { commands, type CommandDef } from '../commands/registry';
import type { GridType, Units } from '../engine/model';
import { t } from '../i18n';
import { gridSettingsDialog, type GridScope } from '../ui/grid-dialog';
import { flashHint } from '../ui/status';
import { toast } from '../ui/toast';
import { commandStateChanged } from './commands-shell';

export const GRID_TYPE_LABELS: Readonly<Record<GridType, string>> = {
  lines: 'Line Grid',
  dots: 'Dot Grid',
  crosses: 'Cross Grid',
  isometric: 'Isometric Grid',
  'isometric-dots': 'Isometric Dot Grid',
  hex: 'Hexagonal Grid',
  'hex-dots': 'Hexagonal Dot Grid',
};

export const GRID_TYPE_COMMANDS: readonly string[] = GRID_TYPES.map((k) => `grid-${k}`);

const NEED_DRAWING = 'Open or create a drawing first';

export function currentGrid(view: CanvasView): FullGridSpec {
  return view.client ? docSpec(view.doc, false) : windowGrid();
}

export function applyGrid(view: CanvasView, spec: FullGridSpec, scope: GridScope, label = t('Change Grid')): string {
  const clean = cleanSpec(spec);
  if (scope === 'default') {
    setWindowGrid(clean);
    return t('New drawings start with this grid.');
  }
  const client = view.client;
  if (!client) throw new Error('open or create a drawing first, or give scope "default"');
  const doc = client.doc;
  if (docHasGrid(doc) && sameSpec(doc.style.grid, clean)) return t('Nothing changed.');
  const old = doc.style.grid;
  client.commit(label, [{ op: 'set', path: ['style', 'grid'], value: clean, ...(old === undefined ? {} : { old }) }]);
  return t('The drawing keeps this grid.');
}

function scopeOf(p?: Record<string, unknown>): GridScope {
  const s = p?.scope;
  if (s === undefined || s === null || s === 'drawing') return 'drawing';
  if (s === 'default') return 'default';
  throw new Error('scope must be "drawing" or "default"');
}

function baseFor(view: CanvasView, scope: GridScope): FullGridSpec {
  return scope === 'default' ? windowGrid() : currentGrid(view);
}

export function parseSpacing(value: unknown, unit: unknown, fallback: Units): number | 'bond' {
  if (value === 'bond') return 'bond';
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : NaN;
  const u = unit === undefined || unit === null || unit === '' ? fallback : unit;
  if (typeof u !== 'string' || !(GRID_UNITS as readonly string[]).includes(u)) throw new Error('unit must be pt, mm, cm or in');
  if (!Number.isFinite(n) || n <= 0) throw new Error('value must be a positive number, or "bond" for the bond length');
  const pt = n * PT_PER[u as Units];
  if (pt < SPACING_MIN - 1e-9 || pt > SPACING_MAX + 1e-9) throw new Error(`spacing must be from ${SPACING_MIN} to ${SPACING_MAX} pt (${formatLength(SPACING_MAX, u as Units)} ${u})`);
  return pt;
}

function typeParam(v: unknown): GridType {
  if (typeof v === 'string' && (GRID_TYPES as readonly string[]).includes(v)) return v as GridType;
  throw new Error(`type must be one of ${GRID_TYPES.join(', ')}`);
}

function settingsRun(view: CanvasView, p?: Record<string, unknown>): unknown {
  const keys = ['type', 'spacing', 'unit', 'major', 'strength'];
  if (!p || !keys.some((k) => p[k] !== undefined)) {
    gridSettingsDialog(view, {
      current: () => (p?.scope === 'default' ? windowGrid() : currentGrid(view)),
      apply: (spec, scope) => {
        try { flashHint(applyGrid(view, spec, scope)); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
        view.focus();
      },
    });
    return null;
  }
  const scope = scopeOf(p);
  if (scope === 'drawing' && !view.client) throw new Error('open or create a drawing first, or give scope "default"');
  let spec = baseFor(view, scope);
  if (p.type !== undefined) spec = withType(spec, typeParam(p.type));
  if (p.spacing !== undefined) spec = { ...spec, spacing: parseSpacing(p.spacing, p.unit, view.client ? view.style().units : 'pt') };
  if (p.major !== undefined) {
    const m = typeof p.major === 'number' ? p.major : Number.parseInt(String(p.major), 10);
    if (!Number.isInteger(m) || m < 0 || m > MAJOR_MAX) throw new Error(`major must be a whole number from 0 to ${MAJOR_MAX}`);
    spec = { ...spec, major: m };
  }
  if (p.strength !== undefined) {
    if (typeof p.strength !== 'string' || !(GRID_STRENGTHS as readonly string[]).includes(p.strength)) throw new Error('strength must be faint, normal or strong');
    spec = { ...spec, strength: p.strength as FullGridSpec['strength'] };
  }
  return applyGrid(view, spec, scope);
}

export function registerGridCommands(view: CanvasView, homeOpen: () => boolean): () => void {
  const open = (): boolean => !!view.client && !homeOpen();
  const scopeParam = { type: 'string' as const, enum: ['drawing', 'default'], description: 'drawing (default): change the active drawing, one undo step; default: change the grid new drawings start with' };
  const typeCmd = (k: GridType): CommandDef => ({
    id: `grid-${k}`, label: () => t(GRID_TYPE_LABELS[k]), group: 'View', icon: 'grid', mutates: true,
    description: `Shows the active drawing's grid as a ${GRID_TYPE_LABELS[k].toLowerCase()}, as one undo step. The drawing keeps its grid when saved.`,
    when: NEED_DRAWING, enabled: open, checked: () => !!view.client && currentGrid(view).type === k,
    run: () => applyGrid(view, withType(currentGrid(view), k), 'drawing'),
  });
  const defs: CommandDef[] = [
    {
      id: 'snap-to-grid', label: () => t('Snap to Grid'), group: 'View', icon: 'grid',
      description: 'When on, new atoms, dragged atoms and objects, and handle drags land on the nearest grid point of the drawing\'s grid, in every grid type; bonds keep the bond length and angle snapping. Hold Alt (Option) while drawing or dragging to place freely. Off by default; the choice is remembered in this window.',
      params: { on: { type: 'boolean', description: 'Turn snapping on or off instead of toggling' } },
      checked: snapOn,
      run: (p) => ({ on: setSnap(typeof p?.on === 'boolean' ? p.on : !snapOn()) }),
    },
    {
      id: 'grid-type', label: () => t('Grid Type'), group: 'View', icon: 'grid', mutates: true,
      description: 'Sets the grid type: lines, dots, crosses (small plus marks), isometric (triangular lines at 30, 90 and 150 degrees for 120 degree bond angles), isometric-dots, hex (hexagons at the bond length, so rings land on it) or hex-dots. Switching between the square types and the isometric or hex types also resets the spacing to that family\'s default (7.2 pt or the bond length). One undo step.',
      params: { type: { type: 'string', required: true, enum: [...GRID_TYPES], description: 'The grid type', example: 'isometric' }, scope: scopeParam },
      when: NEED_DRAWING, enabled: open,
      run: (p) => { const scope = scopeOf(p); return applyGrid(view, withType(baseFor(view, scope), typeParam(p?.type)), scope); },
    },
    {
      id: 'grid-spacing', label: () => t('Grid Spacing'), group: 'View', icon: 'grid', mutates: true,
      description: 'Sets the distance between neighbouring grid points. value is a number in unit (pt, mm, cm or in; default the drawing units), or "bond" to follow the drawing\'s bond length, which suits the isometric and hex grids. From 1 to 288 pt. One undo step.',
      params: {
        value: { type: 'string', required: true, description: 'A positive number, or bond', example: '5' },
        unit: { type: 'string', enum: [...GRID_UNITS], description: 'Unit of value; leave out for the drawing units' },
        scope: scopeParam,
      },
      when: NEED_DRAWING, enabled: open,
      run: (p) => {
        const scope = scopeOf(p);
        const spacing = parseSpacing(p?.value, p?.unit, view.client ? view.style().units : 'pt');
        return applyGrid(view, { ...baseFor(view, scope), spacing }, scope);
      },
    },
    {
      id: 'grid-settings', label: () => t('Grid Settings...'), group: 'View', icon: 'grid', mutates: true,
      description: 'Without parameters, opens the Grid Settings dialog (type, spacing, major lines, strength, with a live preview). With any of type, spacing (a number in unit, or bond), unit, major (a stronger line every this many cells, 0 for none) and strength (faint, normal, strong), applies them at once to the drawing or, with scope default, to new drawings.',
      params: {
        type: { type: 'string', enum: [...GRID_TYPES], description: 'The grid type' },
        spacing: { type: 'string', description: 'A positive number in unit, or bond', example: '0.25' },
        unit: { type: 'string', enum: [...GRID_UNITS], description: 'Unit of spacing; leave out for the drawing units' },
        major: { type: 'integer', min: 0, max: MAJOR_MAX, description: 'A stronger line every this many cells; 0 for none' },
        strength: { type: 'string', enum: [...GRID_STRENGTHS], description: 'How strongly the grid shows' },
        scope: scopeParam,
      },
      run: (p) => settingsRun(view, p),
    },
    ...GRID_TYPES.map(typeCmd),
  ];
  const off = commands.register(...defs);
  const offChange = onGridChange(() => commandStateChanged());
  const offView = view.on('client', () => commandStateChanged());
  return () => { off(); offChange(); offView(); };
}
