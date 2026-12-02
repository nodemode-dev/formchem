import type { Tool, ToolDef } from '../types';
import { BondTool } from './bond';
import type { BondKindId } from './build';
import { ChainTool } from './chain';
import { EraserTool } from './eraser';
import { ElementTool, LabelTool, TextTool } from './label';
import { RingTool } from './ring';
import { SelectTool } from './select';
import { HandTool, ZoomTool } from './view';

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

export const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select', icon: 'cursor', group: 'select', keys: ['v'], create: () => new SelectTool('select') },
  { id: 'lasso', label: 'Lasso', icon: 'lasso', group: 'select', keys: ['l'], create: () => new SelectTool('lasso', true) },
  bond('single', 'Single bond', 'bondSingle', ['b']),
  bond('double', 'Double bond', 'bondDouble'),
  bond('triple', 'Triple bond', 'bondTriple'),
  bond('wedge', 'Wedge bond', 'bondWedge'),
  bond('hash', 'Hashed wedge bond', 'bondHash'),
  bond('wavy', 'Wavy bond', 'bondWavy'),
  bond('bold', 'Bold bond', 'bondBold'),
  bond('dashed', 'Dashed bond', 'bondDashed'),
  bond('dative', 'Dative bond', 'bondDative'),
  bond('aromatic', 'Aromatic bond', 'bondAromatic'),
  { id: 'chain', label: 'Chain', icon: 'chain', group: 'bond', keys: ['c'], create: () => new ChainTool() },
  ring('benzene', 'Benzene', 'ringBenzene', ['r']),
  ring('ring3', 'Cyclopropane', 'ring3'),
  ring('ring4', 'Cyclobutane', 'ring4'),
  ring('ring5', 'Cyclopentane', 'ring5'),
  ring('ring6', 'Cyclohexane', 'ring6'),
  ring('ring7', 'Cycloheptane', 'ring7'),
  ring('ring8', 'Cyclooctane', 'ring8'),
  { id: 'label', label: 'Atom label', icon: 'atomLabel', group: 'text', create: () => new LabelTool() },
  { id: 'text', label: 'Text', icon: 'textBox', group: 'text', keys: ['t'], create: () => new TextTool() },
  { id: 'eraser', label: 'Eraser', icon: 'eraser', group: 'edit', keys: ['e'], create: () => new EraserTool() },
  { id: 'hand', label: 'Hand', icon: 'hand', group: 'view', create: () => new HandTool() },
  { id: 'zoom', label: 'Zoom', icon: 'zoomIn', group: 'view', keys: ['z'], create: () => new ZoomTool() },
];

export const toolDef = (id: string): ToolDef | undefined => TOOLS.find((t) => t.id === id);

export const elementTool = (symbol: string): Tool => new ElementTool(symbol);

export { BondTool } from './bond';
export { ChainTool } from './chain';
export { EraserTool } from './eraser';
export { ElementTool, LabelTool, TextTool } from './label';
export { RingTool } from './ring';
export { SelectTool } from './select';
export { HandTool, ZoomTool } from './view';
export { HOVER_KEY_MAP, hoverKey, TWO_LETTER_MS } from './hotkeys';
export * from './transform';
