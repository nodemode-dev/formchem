import { canonicalSymbol, ELEMENT_COLOURS_3D, rgb3d, vdwRadius } from '../chem/elements3d';
import { centroid } from '../chem/geom3d';
import type { Model3dStyle } from '../engine/model';
import type { Scene3d, SceneAtom, SceneBond } from '../io/glb';
import type { Atom3d, Lib3d, Model3d, Selection3d, Style3d, Viewer3d } from './view3d-lib';

export interface BlockRef { id: string; parent?: string }
export type Source3d =
  | { kind: 'mol'; text: string; atoms: BlockRef[] }
  | { kind: 'structure'; text: string; format: 'pdb' | 'cif' | 'sdf' | 'mol' };

export interface Surface3d { kind: 'vdw' | 'sas' | 'ses'; color: 'esp' | 'uniform'; opacity: number }
export interface Mark3d { id: string; atoms: number[]; text: string }
export interface Camera3d { matrix: number[]; zoom: number }
export type ColourScheme = 'element' | 'chain' | 'residue' | 'structure' | 'bfactor' | 'charge' | 'single';
export type LabelKind = 'none' | 'symbol' | 'index' | 'charge' | 'cip' | 'residue';
export type PolymerRep = 'cartoon' | 'trace' | 'ribbon';
export type Axis3d = 'x' | 'y' | 'z';
export interface Override3d { key: string; atoms: number[] | null; sel: Selection3d | null; display: Model3dStyle }
export interface HBond3d { donor: number; hydrogen: number; acceptor: number; distance: number; angle: number }
export const HBOND_MAX_DA = 3.5;
export const HBOND_MIN_ANGLE = 120;
const HBOND_ELEMENTS = new Set(['N', 'O', 'F', 'S']);
const HBOND_COLOUR = '#38bdf8';
const LABEL_LIMIT = 400;

export interface ViewerHooks { pick(index: number): void; view(): void }

const WATERS = ['HOH', 'WAT', 'DOD', 'H2O', 'TIP', 'TIP3', 'SOL'];
const NOT_WATER: Selection3d = { not: { resn: WATERS } };
const LIGAND: Selection3d = { hetflag: true, not: { resn: WATERS } };
const LIGAND_CARBON = 0x2fb46a;
const PICK_COLOUR = 0xf97316;
const MARK_COLOUR = '#f97316';
const SURFACE_UNIFORM = 0xdfe6ee;
const SPIN_SPEED = 0.6;

const hexNum = (hex: string): number => parseInt(hex.slice(1), 16);

function palette(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [sym, hex] of Object.entries(ELEMENT_COLOURS_3D)) {
    out[sym] = hexNum(hex);
    out[sym.toUpperCase()] = hexNum(hex);
  }
  return out;
}

const PALETTE = palette();
const LIGAND_SCHEME = { prop: 'elem', map: { ...PALETTE, C: LIGAND_CARBON } };

const isFlat = (s: unknown): s is { color: string } => typeof s === 'object' && s !== null && typeof (s as { color?: unknown }).color === 'string';

export function atomStyle(display: Model3dStyle, scheme?: unknown): Style3d {
  const c = isFlat(scheme) ? { color: scheme.color } : scheme ? { colorscheme: scheme } : {};
  switch (display) {
    case 'wire': return { line: { ...c } };
    case 'stick': return { stick: { radius: 0.14, ...c } };
    case 'spacefill': return { sphere: { scale: 1, ...c } };
    default: return { stick: { radius: 0.1, ...c }, sphere: { scale: 0.24, ...c } };
  }
}

function cssHex(colour: string): string {
  const m = colour.match(/\d+(\.\d+)?/g);
  if (colour.startsWith('#')) return colour.length === 4 ? `#${[...colour.slice(1)].map((c) => c + c).join('')}` : colour.slice(0, 7);
  if (!m || m.length < 3) return '#111111';
  const k = colour.startsWith('color(') ? 255 : 1;
  return `#${m.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(Number(n) * k))).toString(16).padStart(2, '0')).join('')}`;
}

function quatToMat(qx: number, qy: number, qz: number, qw: number): number[] {
  const xx = qx * qx, yy = qy * qy, zz = qz * qz, xy = qx * qy, xz = qx * qz, yz = qy * qz, wx = qw * qx, wy = qw * qy, wz = qw * qz;
  return [1 - 2 * (yy + zz), 2 * (xy + wz), 2 * (xz - wy), 2 * (xy - wz), 1 - 2 * (xx + zz), 2 * (yz + wx), 2 * (xz + wy), 2 * (yz - wx), 1 - 2 * (xx + yy)];
}

function matToQuat(m: number[]): [number, number, number, number] {
  const [m00, m10, m20, m01, m11, m21, m02, m12, m22] = m;
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}

export function viewToCamera(v: number[]): Camera3d {
  const [px, py, pz, rz, qx, qy, qz, qw] = v;
  const r = quatToMat(qx, qy, qz, qw);
  const t = [r[0] * px + r[3] * py + r[6] * pz, r[1] * px + r[4] * py + r[7] * pz, r[2] * px + r[5] * py + r[8] * pz];
  const round = (n: number): number => Math.round(n * 1e6) / 1e6;
  return { matrix: [r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, t[0], t[1], t[2], 1].map(round), zoom: round(rz) };
}

export function cameraToView(c: Camera3d): number[] | null {
  const m = c.matrix;
  if (!Array.isArray(m) || m.length !== 16 || !m.every(Number.isFinite) || !Number.isFinite(c.zoom)) return null;
  const r = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
  const [qx, qy, qz, qw] = matToQuat(r);
  const t = [m[12], m[13], m[14]];
  const p = [r[0] * t[0] + r[1] * t[1] + r[2] * t[2], r[3] * t[0] + r[4] * t[1] + r[5] * t[2], r[6] * t[0] + r[7] * t[1] + r[8] * t[2]];
  return [p[0], p[1], p[2], c.zoom, qx, qy, qz, qw];
}

export interface ViewerState {
  colour: ColourScheme; single: string; polymer: PolymerRep; overrides: Override3d[]; labelKind: LabelKind; labelValues: (string | null)[] | null;
  hbonds: boolean; ortho: boolean; hidden: Selection3d | null; translucent: Selection3d | null; marks: Mark3d[];
}

const dist = (a: Atom3d, b: Atom3d): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function findHBonds(atoms: Atom3d[], skip: (a: Atom3d) => boolean = () => false): HBond3d[] {
  const byIndex = new Map(atoms.map((a) => [a.index, a]));
  const polar = atoms.filter((a) => HBOND_ELEMENTS.has(canonicalSymbol(a.elem)) && !skip(a));
  const out: HBond3d[] = [];
  for (const h of atoms) {
    if (canonicalSymbol(h.elem) !== 'H' || h.bonds.length !== 1 || skip(h)) continue;
    const d = byIndex.get(h.bonds[0]);
    if (!d || !HBOND_ELEMENTS.has(canonicalSymbol(d.elem))) continue;
    for (const acc of polar) {
      if (acc === d || d.bonds.includes(acc.index)) continue;
      const da = dist(d, acc);
      if (da > HBOND_MAX_DA) continue;
      const u = [d.x - h.x, d.y - h.y, d.z - h.z], w = [acc.x - h.x, acc.y - h.y, acc.z - h.z];
      const cos = (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (Math.hypot(...u) * Math.hypot(...w));
      const ang = Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
      if (ang < HBOND_MIN_ANGLE) continue;
      out.push({ donor: atoms.indexOf(d), hydrogen: atoms.indexOf(h), acceptor: atoms.indexOf(acc), distance: Math.round(da * 1000) / 1000, angle: Math.round(ang * 10) / 10 });
    }
  }
  return out;
}

export class Scene3dViewer {
  readonly viewer: Viewer3d;
  private model: Model3d | null = null;
  private src: Source3d | null = null;
  private display: Model3dStyle = 'ballstick';
  private picked: number[] = [];
  private marks: Mark3d[] = [];
  private surfaceRun = 0;
  private bg = '#111111';
  private spinning = false;
  private colour: ColourScheme = 'element';
  private single = '#9aa4b2';
  private polymer: PolymerRep = 'cartoon';
  private overrides: Override3d[] = [];
  private labelKind: LabelKind = 'none';
  private labelValues: (string | null)[] | null = null;
  private atomLabels: unknown[] = [];
  private markLabels: unknown[] = [];
  private markShapes: unknown[] = [];
  private hbondShapes: unknown[] = [];
  private hbondsOn = false;
  private hbondList: HBond3d[] = [];
  private ortho = false;
  private cell = false;
  private framed = false;
  private hidden: Selection3d | null = null;
  private translucent: Selection3d | null = null;

  constructor(readonly host: HTMLElement, readonly lib: Lib3d, private readonly hooks: ViewerHooks) {
    lib.setSyncSurface?.(false);
    this.viewer = lib.createViewer(host, { backgroundColor: this.bg, antialias: true, defaultcolors: PALETTE, cartoonQuality: 8 });
    this.viewer.setViewChangeCallback(() => this.hooks.view());
  }

  get source(): Source3d | null { return this.src; }
  get isStructure(): boolean { return this.src?.kind === 'structure'; }

  load(src: Source3d, display: Model3dStyle, opts: { frames?: boolean; cell?: boolean } = {}): void {
    this.src = src;
    this.picked = [];
    this.marks = [];
    this.atomLabels = [];
    this.markLabels = [];
    this.markShapes = [];
    this.hbondShapes = [];
    this.labelValues = null;
    this.overrides = [];
    this.hidden = null;
    this.translucent = null;
    if (this.model && this.cell) this.viewer.removeUnitCell(this.model);
    this.viewer.removeAllSurfaces();
    this.viewer.removeAllShapes();
    this.viewer.removeAllLabels();
    this.viewer.removeAllModels();
    const format = src.kind === 'mol' ? 'sdf' : src.format === 'cif' ? 'mcif' : src.format;
    this.framed = !!opts.frames;
    this.frameIndex = 0;
    this.model = this.framed ? this.viewer.addModelsAsFrames(src.text, format, { keepH: true, assignBonds: true }) : this.viewer.addModel(src.text, format, { keepH: true, assignBonds: true });
    this.cell = !!opts.cell;
    if (this.cell) this.viewer.addUnitCell(this.model, { alabel: 'a', blabel: 'b', clabel: 'c', box: { color: '#9aa4b2' } });
    this.display = display;
    this.restyle();
    this.refreshLabels();
    this.refreshHBonds();
    this.viewer.setClickable({}, true, (atom: Atom3d) => this.hooks.pick(atom.index));
    this.viewer.zoomTo(this.isStructure ? NOT_WATER : {});
    this.viewer.render();
  }

  atoms(): Atom3d[] {
    return this.model ? this.model.selectedAtoms({}) : [];
  }

  atomId(index: number): string {
    const src = this.src;
    if (!src) return String(index);
    if (src.kind === 'mol') return src.atoms[index]?.id ?? String(index);
    const a = this.atoms()[index];
    return a ? String(a.serial) : String(index);
  }

  indexOf(id: string): number {
    const src = this.src;
    if (!src) return -1;
    if (src.kind === 'mol') return src.atoms.findIndex((a) => a.id === id);
    return this.atoms().findIndex((a) => String(a.serial) === id);
  }

  atomName(index: number): string {
    const a = this.atoms()[index];
    if (!a) return '?';
    const sym = canonicalSymbol(a.elem);
    if (this.src?.kind === 'structure' && a.resn) return `${a.resn}${a.resi ?? ''} ${a.atom ?? sym}`;
    const n = this.atoms().slice(0, index + 1).filter((b) => canonicalSymbol(b.elem) === sym).length;
    return `${sym}${n}`;
  }

  setDisplay(display: Model3dStyle): void {
    if (display === this.display) return;
    this.display = display;
    this.restyle();
    this.viewer.render();
  }

  private scheme(ligand = false): unknown {
    const atoms = this.atoms();
    switch (this.colour) {
      case 'chain': return 'chain';
      case 'residue': return 'amino';
      case 'structure': return 'ssJmol';
      case 'bfactor': {
        const bs = atoms.map((a) => a.b ?? 0);
        return { prop: 'b', gradient: 'rwb', min: Math.max(...bs), max: Math.min(...bs) };
      }
      case 'charge': {
        const span = Math.max(0.05, ...atoms.map((a) => Math.abs(Number(a.properties?.partialCharge ?? 0))));
        return { prop: 'partialCharge', gradient: 'rwb', min: -span, max: span };
      }
      case 'single': return { color: this.single };
      default: return ligand ? LIGAND_SCHEME : undefined;
    }
  }

  private polymerStyle(): Style3d {
    const s = this.scheme();
    const colour = this.colour === 'element' ? { color: 'spectrum' } : isFlat(s) ? { color: s.color } : { colorscheme: s };
    if (this.polymer === 'trace') return { cartoon: { style: 'trace', thickness: 0.4, ...colour } };
    if (this.polymer === 'ribbon') return { cartoon: { ribbon: true, thickness: 0.4, ...colour } };
    return { cartoon: colour };
  }

  private restyle(): void {
    const v = this.viewer;
    v.setStyle({}, {});
    const flat = (d: Model3dStyle): Model3dStyle => (d === 'cartoon' ? 'ballstick' : d);
    if (this.isStructure) {
      const polymer = this.atoms().some((a) => !a.hetflag);
      if (this.display === 'cartoon' && polymer) {
        v.setStyle({ hetflag: false }, this.polymerStyle());
        v.setStyle(LIGAND, atomStyle('ballstick', this.scheme(true)));
      } else {
        v.setStyle(NOT_WATER, atomStyle(flat(this.display), this.scheme()));
      }
    } else {
      v.setStyle({}, atomStyle(flat(this.display), this.scheme()));
    }
    for (const o of this.overrides) {
      const sel = o.atoms ? { index: o.atoms } : o.sel ?? {};
      v.setStyle(sel, o.display === 'cartoon' ? this.polymerStyle() : atomStyle(o.display, this.scheme(o.key === 'ligand')));
    }
    if (this.translucent) {
      const d = flat(this.display);
      const base = atomStyle(d, this.scheme()) as Record<string, Record<string, unknown>>;
      v.setStyle(this.translucent, Object.fromEntries(Object.entries(base).map(([k, s]) => [k, { ...s, opacity: 0.45 }])));
    }
    if (this.hidden) v.setStyle(this.hidden, {});
    for (const i of this.picked) v.addStyle({ index: i }, { sphere: { scale: this.display === 'spacefill' ? 1.06 : 0.36, color: PICK_COLOUR, opacity: 0.85 } });
  }

  setColour(scheme: ColourScheme, single?: string): void {
    if (scheme === this.colour && (!single || single === this.single)) return;
    this.colour = scheme;
    if (single) this.single = single;
    this.restyle();
    this.viewer.render();
  }

  get colourScheme(): ColourScheme { return this.colour; }

  setCharges(charges: (number | null)[] | null): void {
    this.atoms().forEach((a, i) => { a.properties = { ...(a.properties ?? {}), partialCharge: charges?.[i] ?? 0 }; });
    if (this.colour === 'charge') { this.restyle(); this.viewer.render(); }
  }

  setPolymer(rep: PolymerRep): void {
    if (rep === this.polymer) return;
    this.polymer = rep;
    this.restyle();
    this.viewer.render();
  }

  setOverride(o: Override3d | null, key?: string): void {
    const k = o?.key ?? key;
    this.overrides = this.overrides.filter((x) => x.key !== k);
    if (o) this.overrides.push(o);
    this.restyle();
    this.viewer.render();
  }

  get overrideList(): readonly Override3d[] { return this.overrides; }

  setVisibility(hidden: Selection3d | null, translucent: Selection3d | null): void {
    this.hidden = hidden;
    this.translucent = translucent;
    this.restyle();
    this.viewer.render();
  }

  siteSelection(resn?: string, distance = 5): Selection3d | null {
    const het = resn ?? this.ligands()[0];
    if (!het) return null;
    return { within: { distance, sel: { resn: het, hetflag: true } }, byres: true, hetflag: false, not: { resn: WATERS } };
  }

  siteResidues(resn?: string, distance = 5): string[] {
    const sel = this.siteSelection(resn, distance);
    if (!sel) return [];
    const seen = new Set<string>();
    for (const a of this.viewer.selectedAtoms(sel)) seen.add(`${a.chain ?? ''}:${a.resn ?? ''}${a.resi ?? ''}`);
    return [...seen];
  }

  setLabels(kind: LabelKind, values: (string | null)[] | null = null): void {
    this.labelKind = kind;
    this.labelValues = values;
    this.refreshLabels();
    this.viewer.render();
  }

  private refreshLabels(): void {
    const v = this.viewer;
    for (const l of this.atomLabels) v.removeLabel(l);
    this.atomLabels = [];
    if (this.labelKind === 'none') return;
    const atoms = this.atoms();
    const seen = new Set<string>();
    let n = 0;
    for (let i = 0; i < atoms.length && n < LABEL_LIMIT; i++) {
      const a = atoms[i];
      if (this.isStructure && a.resn && WATERS.includes(a.resn)) continue;
      let text: string | null = null;
      if (this.labelKind === 'symbol') text = canonicalSymbol(a.elem);
      else if (this.labelKind === 'index') text = String(i + 1);
      else if (this.labelKind === 'residue') {
        const key = `${a.chain ?? ''}:${a.resi ?? ''}`;
        if (!a.resn || seen.has(key) || (a.atom && a.atom !== 'CA' && !a.hetflag)) continue;
        seen.add(key);
        text = `${a.resn}${a.resi ?? ''}`;
      } else text = this.labelValues?.[i] ?? null;
      if (!text) continue;
      this.atomLabels.push(v.addLabel(text, { position: { x: a.x, y: a.y, z: a.z }, fontSize: 11, fontColor: '#ffffff', backgroundColor: '#1b1b1f', backgroundOpacity: 0.6, borderThickness: 0, inFront: true, alignment: 'center' }));
      n++;
    }
  }

  setHBonds(on: boolean): HBond3d[] {
    this.hbondsOn = on;
    this.refreshHBonds();
    this.viewer.render();
    return this.hbondList;
  }

  get hbonds(): readonly HBond3d[] { return this.hbondList; }

  private refreshHBonds(): void {
    const v = this.viewer;
    for (const s of this.hbondShapes) v.removeShape(s);
    this.hbondShapes = [];
    const atoms = this.atoms();
    this.hbondList = this.hbondsOn ? findHBonds(atoms, (a) => this.isStructure && !!a.resn && WATERS.includes(a.resn)) : [];
    for (const h of this.hbondList) {
      const p = atoms[h.hydrogen], q2 = atoms[h.acceptor];
      if (!p || !q2) continue;
      this.hbondShapes.push(v.addCylinder({ start: { x: p.x, y: p.y, z: p.z }, end: { x: q2.x, y: q2.y, z: q2.z }, radius: 0.04, color: HBOND_COLOUR, dashed: true, dashLength: 0.15, gapLength: 0.12, fromCap: 1, toCap: 1 }));
    }
  }

  setProjection(ortho: boolean): void {
    if (ortho === this.ortho) return;
    this.ortho = ortho;
    this.viewer.setCameraParameters({ orthographic: ortho });
    this.viewer.render();
  }

  get orthographic(): boolean { return this.ortho; }

  alignAxis(axis: Axis3d): void {
    const view = this.viewer.getView();
    const s = Math.SQRT1_2;
    const quat = axis === 'z' ? [0, 0, 0, 1] : axis === 'x' ? [0, -s, 0, s] : [s, 0, 0, s];
    this.viewer.setView([view[0], view[1], view[2], view[3], ...quat]);
    this.viewer.render();
  }

  turn(degrees: number, axis: Axis3d = 'y'): void {
    this.viewer.rotate(degrees, axis, 0);
    this.viewer.render();
  }

  zoomBy(factor: number): void {
    this.viewer.zoom(factor, 0);
    this.viewer.render();
  }

  get frames(): number { return this.framed ? this.viewer.getNumFrames() : 1; }

  frameIndex = 0;

  async setFrame(n: number): Promise<void> {
    if (!this.framed) return;
    this.frameIndex = n;
    await this.viewer.setFrame(n);
    this.restyle();
    this.refreshLabels();
    this.refreshHBonds();
    this.viewer.render();
  }

  setPicked(indices: number[]): void {
    this.picked = [...indices];
    this.restyle();
    this.viewer.render();
  }

  setMarks(marks: Mark3d[]): void {
    this.marks = marks;
    const v = this.viewer;
    for (const s of this.markShapes) v.removeShape(s);
    for (const l of this.markLabels) v.removeLabel(l);
    this.markShapes = [];
    this.markLabels = [];
    const atoms = this.atoms();
    for (const m of marks) {
      const pts = m.atoms.map((i) => atoms[i]).filter((a): a is Atom3d => !!a);
      if (pts.length !== m.atoms.length) continue;
      for (let k = 0; k + 1 < pts.length; k++) {
        this.markShapes.push(v.addCylinder({ start: { x: pts[k].x, y: pts[k].y, z: pts[k].z }, end: { x: pts[k + 1].x, y: pts[k + 1].y, z: pts[k + 1].z }, radius: 0.035, color: MARK_COLOUR, dashed: true, dashLength: 0.12, gapLength: 0.1, fromCap: 1, toCap: 1 }));
      }
      this.markLabels.push(v.addLabel(m.text, { position: centroid(pts), fontSize: 12, fontColor: '#ffffff', backgroundColor: '#1b1b1f', backgroundOpacity: 0.82, borderThickness: 0, inFront: true, alignment: 'center' }));
    }
    v.render();
  }

  state(): ViewerState {
    return { colour: this.colour, single: this.single, polymer: this.polymer, overrides: this.overrides.map((o) => ({ ...o })), labelKind: this.labelKind, labelValues: this.labelValues, hbonds: this.hbondsOn, ortho: this.ortho, hidden: this.hidden, translucent: this.translucent, marks: this.marks };
  }

  copyState(s: ViewerState): void {
    this.colour = s.colour;
    this.single = s.single;
    this.polymer = s.polymer;
    this.overrides = s.overrides.map((o) => ({ ...o }));
    this.hidden = s.hidden;
    this.translucent = s.translucent;
    if (s.ortho !== this.ortho) { this.ortho = s.ortho; this.viewer.setCameraParameters({ orthographic: s.ortho }); }
    this.restyle();
    this.labelKind = s.labelKind;
    this.labelValues = s.labelValues;
    this.refreshLabels();
    this.hbondsOn = s.hbonds;
    this.refreshHBonds();
    this.setMarks(s.marks);
  }

  get markCount(): number { return this.marks.length; }

  get loadOptions(): { frames: boolean; cell: boolean } { return { frames: this.framed, cell: this.cell }; }
  get displayStyle(): Model3dStyle { return this.display; }
  get background(): string { return this.bg; }
  get surfaceNow(): { spec: Surface3d | null; charges: (number | null)[] | null } { return this.lastSurface; }
  private lastSurface: { spec: Surface3d | null; charges: (number | null)[] | null } = { spec: null, charges: null };

  async setSurface(s: Surface3d | null, charges: (number | null)[] | null = null): Promise<void> {
    this.lastSurface = { spec: s, charges };
    const run = ++this.surfaceRun;
    this.viewer.removeAllSurfaces();
    if (!s || !this.model) { this.viewer.render(); return; }
    const kind = s.kind === 'sas' ? this.lib.SurfaceType.SAS : s.kind === 'ses' ? this.lib.SurfaceType.SES : this.lib.SurfaceType.VDW;
    let style: Record<string, unknown> = { opacity: s.opacity, color: SURFACE_UNIFORM };
    if (s.color === 'esp' && charges) {
      const atoms = this.atoms();
      let span = 0;
      atoms.forEach((a, i) => {
        const q = charges[i] ?? 0;
        a.properties = { ...(a.properties ?? {}), partialCharge: q };
        span = Math.max(span, Math.abs(q));
      });
      span = Math.max(0.05, span);
      style = { opacity: s.opacity, colorscheme: { prop: 'partialCharge', gradient: 'rwb', min: -span, max: span } };
    }
    const sel = this.isStructure ? NOT_WATER : {};
    await this.viewer.addSurface(kind, style, sel, sel);
    if (run !== this.surfaceRun) return;
    this.viewer.render();
  }

  setBackground(css: string): void {
    const hex = cssHex(css);
    if (hex === this.bg) return;
    this.bg = hex;
    this.viewer.setBackgroundColor(hex, 1);
    this.viewer.render();
  }

  setSpin(on: boolean): void {
    if (on === this.spinning) return;
    this.spinning = on;
    this.viewer.spin(on ? 'y' : false, SPIN_SPEED);
  }

  reset(): void {
    this.viewer.zoomTo(this.isStructure ? NOT_WATER : {});
    this.viewer.render();
  }

  ligands(): string[] {
    if (!this.isStructure) return [];
    const out = new Set<string>();
    for (const a of this.atoms()) if (a.hetflag && a.resn && !WATERS.includes(a.resn)) out.add(a.resn);
    return [...out];
  }

  focusLigand(resn?: string): boolean {
    const het = resn ?? this.ligands()[0];
    if (!het) return false;
    this.viewer.zoomTo({ resn: het, hetflag: true }, 300);
    this.viewer.render();
    return true;
  }

  camera(): Camera3d { return viewToCamera(this.viewer.getView()); }

  setCamera(c: Camera3d | undefined): boolean {
    const v = c ? cameraToView(c) : null;
    if (!v) return false;
    this.viewer.setView(v);
    this.viewer.render();
    return true;
  }

  png(transparent: boolean): string {
    const v = this.viewer;
    if (!transparent) { v.render(); return v.pngURI(); }
    v.setBackgroundColor(this.bg, 0);
    v.render();
    const uri = v.pngURI();
    v.setBackgroundColor(this.bg, 1);
    v.render();
    return uri;
  }

  scene(): Scene3d {
    const atoms = this.atoms();
    const keep = atoms.map((a) => !(this.isStructure && a.resn && WATERS.includes(a.resn)));
    const map = new Map<number, number>();
    const out: SceneAtom[] = [];
    const display = this.display === 'cartoon' ? 'ballstick' : this.display;
    const radius = (sym: string): number => (display === 'spacefill' ? vdwRadius(sym) : display === 'ballstick' ? vdwRadius(sym) * 0.24 : display === 'stick' ? 0.14 : 0.05);
    const bondR = display === 'spacefill' ? 0 : display === 'ballstick' ? 0.1 : display === 'stick' ? 0.14 : 0.05;
    atoms.forEach((a, i) => {
      if (!keep[i]) return;
      map.set(a.index, out.length);
      out.push({ at: [a.x, a.y, a.z], colour: rgb3d(a.elem), radius: radius(a.elem) });
    });
    const bonds: SceneBond[] = [];
    for (const a of atoms) {
      const ia = map.get(a.index);
      if (ia === undefined) continue;
      a.bonds.forEach((b, k) => {
        const ib = map.get(b);
        if (ib === undefined || b <= a.index) return;
        bonds.push({ a: ia, b: ib, order: display === 'ballstick' || display === 'stick' ? a.bondOrder[k] ?? 1 : 1, radius: bondR });
      });
    }
    return { atoms: out, bonds };
  }

  resize(): void {
    this.viewer.resize();
    this.viewer.render();
  }

  dispose(): void {
    this.surfaceRun++;
    this.viewer.setViewChangeCallback(null);
    this.viewer.spin(false);
    this.viewer.clear();
  }
}
