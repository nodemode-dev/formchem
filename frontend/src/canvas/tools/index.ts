import type { Tool, ToolDef } from '../types';
import { ArrowTool, type ArrowKind } from './arrow';
import { BondTool } from './bond';
import { BracketTool } from './bracket';
import type { BondKindId } from './build';
import { CaptionTool } from './caption';
import { ChainTool } from './chain';
import { CurvedArrowTool } from './curved';
import { EraserTool } from './eraser';
import { ImageTool } from './image';
import { ElementTool, LabelTool, TextTool } from './label';
import { LineTool } from './line';
import { OrbitalTool, type OrbitalType } from './orbital';
import { PlusTool } from './plus';
import { RingTool } from './ring';
import { SelectTool } from './select';
import { ShapeTool } from './shape';
import { TableTool } from './table';
import { TemplateTool } from './template';
import { TlcTool } from './tlc';
import { HandTool, ZoomTool } from './view';
import { ELEMENT_TOOL_DEF } from '../../ui/periodic-grid';

const bond = (kind: BondKindId, label: string, icon: string, keys?: string[]): ToolDef => ({
  id: `bond-${kind}`,
  label,
  icon,
  group: 'bond',
  keys,
  create: () => new BondTool(`bond-${kind}`, kind),
});

const ring = (id: string, label: string, icon: string, keys?: string[]): ToolDef => ({
  id,
  label,
  icon,
  group: 'ring',
  keys,
  create: () => new RingTool(id),
});

const arrow = (kind: ArrowKind, label: string, icon: string): ToolDef => ({
  id: `arrow-${kind}`,
  label,
  icon,
  group: 'arrow',
  create: () => new ArrowTool(`arrow-${kind}`, kind),
});

const orbital = (type: OrbitalType, label: string, icon: string): ToolDef => ({
  id: `orbital-${type}`,
  label,
  icon,
  group: 'orbital',
  create: () => new OrbitalTool(`orbital-${type}`, type),
});

export const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select', icon: 'cursor', group: 'select', keys: ['V'], create: () => new SelectTool('select') },
  { id: 'lasso', label: 'Lasso', icon: 'lasso', group: 'select', keys: ['L'], create: () => new SelectTool('lasso', true) },
  bond('single', 'Single bond', 'bondSingle', ['B']),
  bond('double', 'Double bond', 'bondDouble'),
  bond('triple', 'Triple bond', 'bondTriple'),
  bond('quadruple', 'Quadruple bond', 'bondQuadruple'),
  bond('wedge', 'Wedge bond', 'bondWedge'),
  bond('hash', 'Hashed wedge bond', 'bondHash'),
  bond('hollow', 'Hollow wedge bond', 'bondHollow'),
  bond('hashed', 'Hashed bond', 'bondHashed'),
  bond('wavy', 'Wavy bond', 'bondWavy'),
  bond('bold', 'Bold bond', 'bondBold'),
  bond('dashed', 'Dashed bond', 'bondDashed'),
  bond('dative', 'Dative bond', 'bondDative'),
  bond('aromatic', 'Aromatic bond', 'bondAromatic'),
  bond('crossed', 'Crossed double bond', 'bondCrossed'),
  { id: 'chain', label: 'Chain', icon: 'chain', group: 'chain', keys: ['C'], create: () => new ChainTool() },
  ring('benzene', 'Benzene', 'ringBenzene', ['R']),
  ring('ring3', 'Cyclopropane', 'ring3'),
  ring('ring4', 'Cyclobutane', 'ring4'),
  ring('ring5', 'Cyclopentane', 'ring5'),
  ring('ring6', 'Cyclohexane', 'ring6'),
  ring('ring7', 'Cycloheptane', 'ring7'),
  ring('ring8', 'Cyclooctane', 'ring8'),
  ring('cyclopentadiene', 'Cyclopentadiene', 'ringCyclopentadiene'),
  ring('chair', 'Chair cyclohexane', 'ringChair'),
  ring('chair-flipped', 'Chair cyclohexane, flipped', 'ringChairFlipped'),
  { id: 'template', label: 'Template', icon: 'template', group: 'template', create: () => new TemplateTool() },
  { id: 'label', label: 'Atom label', icon: 'atomLabel', group: 'atom', keys: ['A'], create: () => new LabelTool() },
  ELEMENT_TOOL_DEF,
  { id: 'text', label: 'Text', icon: 'textBox', group: 'text', keys: ['T'], create: () => new TextTool() },
  { id: 'caption', label: 'Caption', icon: 'captions', group: 'text', create: () => new CaptionTool('caption') },
  { id: 'eraser', label: 'Eraser', icon: 'eraser', group: 'eraser', keys: ['E'], create: () => new EraserTool() },
  arrow('forward', 'Reaction arrow', 'arrow'),
  arrow('equilibrium', 'Equilibrium arrow', 'arrowEquilibrium'),
  arrow('retro', 'Retrosynthetic arrow', 'arrowRetro'),
  arrow('resonance', 'Resonance arrow', 'arrowResonance'),
  arrow('nogo', 'No-go arrow', 'arrowNogo'),
  arrow('dashed', 'Dashed arrow', 'arrowDashed'),
  arrow('plain', 'Line arrow', 'arrowPlain'),
  { id: 'arrow-curved', label: 'Electron-pushing arrow', icon: 'arrowCurved', group: 'arrow', create: () => new CurvedArrowTool('arrow-curved', 'full') },
  { id: 'arrow-fishhook', label: 'Fishhook arrow', icon: 'arrowFishhook', group: 'arrow', create: () => new CurvedArrowTool('arrow-fishhook', 'half') },
  { id: 'plus', label: 'Plus sign', icon: 'plus', group: 'symbol', create: () => new PlusTool('plus', 'plus') },
  { id: 'plus-equals', label: 'Equals sign', icon: 'equals', group: 'symbol', create: () => new PlusTool('plus-equals', 'equals') },
  { id: 'plus-dot', label: 'Adduct dot', icon: 'adductDot', group: 'symbol', create: () => new PlusTool('plus-dot', 'dot') },
  { id: 'bracket-round', label: 'Round brackets', icon: 'bracketRound', group: 'bracket', create: () => new BracketTool('bracket-round', 'round') },
  { id: 'bracket-square', label: 'Square brackets', icon: 'bracketSquare', group: 'bracket', create: () => new BracketTool('bracket-square', 'square') },
  { id: 'bracket-curly', label: 'Curly braces', icon: 'bracketCurly', group: 'bracket', create: () => new BracketTool('bracket-curly', 'curly') },
  { id: 'shape-rect', label: 'Rectangle', icon: 'shapes', group: 'shape', create: () => new ShapeTool('shape-rect', 'rect') },
  { id: 'shape-round-rect', label: 'Rounded rectangle', icon: 'shapeRoundRect', group: 'shape', create: () => new ShapeTool('shape-round-rect', 'round_rect') },
  { id: 'shape-ellipse', label: 'Ellipse', icon: 'shapeEllipse', group: 'shape', create: () => new ShapeTool('shape-ellipse', 'ellipse') },
  { id: 'shape-polygon', label: 'Polygon', icon: 'shapePolygon', group: 'shape', create: () => new ShapeTool('shape-polygon', 'polygon') },
  { id: 'line', label: 'Line and polyline', icon: 'line', group: 'shape', create: () => new LineTool('line') },
  { id: 'table', label: 'Table', icon: 'table', group: 'table', create: () => new TableTool('table') },
  { id: 'tlc', label: 'TLC plate', icon: 'tlcPlate', group: 'tlc', create: () => new TlcTool('tlc') },
  { id: 'image', label: 'Image', icon: 'image', group: 'image', create: () => new ImageTool('image') },
  orbital('p', 'p orbital', 'orbitalP'),
  orbital('s', 's orbital', 'orbitalS'),
  orbital('d', 'd orbital', 'orbitalD'),
  orbital('dz2', 'dz2 orbital', 'orbitalDz2'),
  orbital('sp', 'sp hybrid orbital', 'orbitalSp'),
  orbital('sigma', 'Sigma bond orbital', 'orbitalSigma'),
  orbital('pi', 'Pi bond orbital', 'orbitalPi'),
  { id: 'hand', label: 'Hand', icon: 'hand', group: 'hand', keys: ['H'], create: () => new HandTool() },
  { id: 'zoom', label: 'Zoom', icon: 'zoomIn', group: 'zoom', keys: ['Z'], create: () => new ZoomTool() },
];

export const toolDef = (id: string): ToolDef | undefined => TOOLS.find((t) => t.id === id);

export const elementTool = (symbol: string): Tool => new ElementTool(symbol);

export { ArrowTool, arrowObject, ARROW_KINDS, type ArrowKind } from './arrow';
export { BondTool } from './bond';
export { BracketTool, editBracketLabel } from './bracket';
export { CaptionTool, nextCompoundNumber } from './caption';
export { ChainTool } from './chain';
export { CurvedArrowTool, arcMid, bendThrough, anchorPoint } from './curved';
export { EraserTool } from './eraser';
export { dragHandle, handleAt, handledObject, objectHandles, HANDLE_CURSORS, type HandleKind, type ObjectHandle } from './handles';
export { ImageTool, placeImage, setMediaUploader, uploadMedia, type MediaUpload, type MediaUploader } from './image';
export { ElementTool, LabelTool, TextTool } from './label';
export { LineTool } from './line';
export { OrbitalTool, orbitalObject, type OrbitalType } from './orbital';
export { PlusTool } from './plus';
export { RingTool } from './ring';
export { SelectTool } from './select';
export { ShapeTool } from './shape';
export { TableTool, tableObject } from './table';
export { TemplateTool, armTemplate, armedTemplate, onArmedTemplate, attachAtAtom, fuseOnBond, placeTemplate, type ArmedTemplate } from './template';
export { TlcTool, addSpot, rfAt } from './tlc';
export { HandTool, ZoomTool } from './view';
export { HOVER_KEY_MAP, hoverKey, TWO_LETTER_MS } from './hotkeys';
export * from './transform';
export * from './scale';
