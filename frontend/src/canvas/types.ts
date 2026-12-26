import type { DocumentClient } from '../engine/client-api';
import type { Derived, FormChemDocument, Id, Point, Style } from '../engine/model';
import type { Op } from '../engine/ops';

export type Hit =
  | { kind: 'atom'; frag: Id; atom: Id; d: number }
  | { kind: 'bond'; frag: Id; bond: Id; d: number; t: number }
  | { kind: 'object'; object: Id; d: number }
  | { kind: 'none' };

export interface Selection {
  readonly atoms: ReadonlySet<string>;
  readonly bonds: ReadonlySet<string>;
  readonly objects: ReadonlySet<string>;
}

export const selectionKey = (frag: Id, id: Id): string => `${frag}/${id}`;

export interface Viewport { x: number; y: number; zoom: number }

export interface RenderDisplay {
  colorByElement: boolean;
  carbonLabels: 'none' | 'terminal' | 'all';
  aromaticCircle: boolean;
  valenceWarnings: boolean;
  stereoLabels: boolean;
  enhancedStereo?: boolean;
  queryMarks?: boolean;
  groupColours?: boolean;
}

export interface RenderState {
  doc: FormChemDocument;
  rev: number;
  display?: RenderDisplay;
  derived: Derived | null;
  selection: Selection;
  hover: Hit;
  preview: Op[] | null;
}

export interface Renderer {
  mount(svg: SVGSVGElement): void;
  update(state: RenderState): void;
  setViewport(v: Viewport): void;
  labelBox(frag: Id, atom: Id): { x: number; y: number; w: number; h: number } | null;
  destroy(): void;
}

export interface ToolPointer {
  doc: Point;
  screen: Point;
  hit: Hit;
  shift: boolean;
  alt: boolean;
  mod: boolean;
  button: number;
}

export type Band = { kind: 'rect'; a: Point; b: Point } | { kind: 'lasso'; points: Point[] };

export interface ToolContext {
  client: DocumentClient;
  page(): Id;
  style(): Style;
  hitTest(p: Point, opts?: { ignoreAtoms?: ReadonlySet<string>; near?: boolean }): Hit;
  selection(): Selection;
  setSelection(s: Selection): void;
  setHover(h: Hit): void;
  setCursor(cursor: string): void;
  viewport(): Viewport;
  setViewport(v: Viewport): void;
  labelBox(frag: Id, atom: Id): { x: number; y: number; w: number; h: number } | null;
  editText(at: Point, initial: string, done: (text: string | null) => void): void;
  setTool(id: string): void;
  band?(b: Band | null): void;
}

export interface Tool {
  readonly id: string;
  readonly cursor: string;
  activate?(ctx: ToolContext): void;
  deactivate?(ctx: ToolContext): void;
  down?(ctx: ToolContext, p: ToolPointer): void;
  move?(ctx: ToolContext, p: ToolPointer): void;
  up?(ctx: ToolContext, p: ToolPointer): void;
  key?(ctx: ToolContext, e: KeyboardEvent, hover: Hit): boolean;
  handle?(ctx: ToolContext): Point | null;
}

export interface ToolDef {
  id: string;
  label: string;
  icon: string;
  group: string;
  keys?: string[];
  create(): Tool;
}
