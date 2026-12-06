export interface Atom3d {
  x: number;
  y: number;
  z: number;
  elem: string;
  serial: number;
  index: number;
  bonds: number[];
  bondOrder: number[];
  atom?: string;
  resn?: string;
  resi?: number;
  chain?: string;
  hetflag?: boolean;
  properties?: Record<string, unknown>;
  partialCharge?: number;
  b?: number;
  ss?: string;
}

export type Selection3d = Record<string, unknown>;
export type Style3d = Record<string, unknown>;

export interface Model3d {
  selectedAtoms(sel: Selection3d): Atom3d[];
  setStyle(sel: Selection3d, style: Style3d, add?: boolean): void;
}

export interface Viewer3d {
  addModel(data: string, format: string, options?: Record<string, unknown>): Model3d;
  removeAllModels(): void;
  setStyle(sel: Selection3d, style: Style3d): void;
  addStyle(sel: Selection3d, style: Style3d): void;
  addSurface(kind: number, style: Record<string, unknown>, atoms?: Selection3d, all?: Selection3d): Promise<unknown>;
  removeAllSurfaces(): void;
  addLabel(text: string, opts: Record<string, unknown>): unknown;
  removeAllLabels(): void;
  addCylinder(spec: Record<string, unknown>): unknown;
  removeAllShapes(): void;
  setClickable(sel: Selection3d, on: boolean, fn: ((atom: Atom3d) => void) | null): void;
  setBackgroundColor(colour: string, alpha: number): void;
  zoomTo(sel?: Selection3d, ms?: number): void;
  zoom(factor: number, ms?: number): void;
  center(sel?: Selection3d): void;
  render(): void;
  resize(): void;
  spin(axis: string | boolean, speed?: number): void;
  getView(): number[];
  setView(v: number[]): void;
  setViewChangeCallback(fn: ((view: number[]) => void) | null): void;
  pngURI(): string;
  getCanvas(): HTMLCanvasElement;
  selectedAtoms(sel: Selection3d): Atom3d[];
  clear(): void;
  removeLabel(label: unknown): void;
  removeShape(shape: unknown): void;
  setCameraParameters(p: { fov?: number; z?: number; orthographic?: boolean }): void;
  addModelsAsFrames(data: string, format: string, options?: Record<string, unknown>): Model3d;
  setFrame(n: number): Promise<unknown> | void;
  getNumFrames(): number;
  addUnitCell(model?: Model3d, spec?: Record<string, unknown>): void;
  removeUnitCell(model?: Model3d): void;
  rotate(angle: number, axis?: string, ms?: number): void;
}

export interface Lib3d {
  createViewer(host: HTMLElement, config: Record<string, unknown>): Viewer3d;
  SurfaceType: { VDW: number; MS: number; SAS: number; SES: number };
  setSyncSurface?(on: boolean): void;
}

let loading: Promise<Lib3d> | null = null;

export function load3dmol(): Promise<Lib3d> {
  loading ??= import('3dmol/build/3Dmol.es6-min.js')
    .then((m: unknown) => m as Lib3d)
    .catch((e: unknown) => { loading = null; throw e; });
  return loading;
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}
