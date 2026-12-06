export const FORMAT = 'formchem';
export const FORMAT_VERSION = 1;

export type Id = string;
export type Color = string;
export type Point = [number, number];

export interface Font { family: string; size: number; bold?: boolean; italic?: boolean }

export type Units = 'pt' | 'mm' | 'cm' | 'in';
export type TerminalCarbon = 'line' | 'ch3' | 'me';
export type LonePairStyle = 'dots' | 'bar';
export type StereoLabels = 'none' | 'cip' | 'cip_enhanced';
export type GridType = 'lines' | 'dots' | 'crosses' | 'isometric' | 'isometric-dots' | 'hex' | 'hex-dots';
export type GridStrength = 'faint' | 'normal' | 'strong';
export interface GridSpec { type?: GridType; spacing?: number | 'bond'; major?: number; strength?: GridStrength }

export interface Style {
  preset: string;
  chain_angle: number;
  bond_length: number;
  line_width: number;
  bold_width: number;
  bond_spacing: number;
  bond_spacing_abs?: number;
  hash_spacing: number;
  margin_width: number;
  label_font: Font;
  caption_font: Font;
  foreground: Color;
  background: Color;
  units: Units;
  show_hetero_h: boolean;
  terminal_carbon: TerminalCarbon;
  allene_dot: boolean;
  vertical_labels: boolean;
  aromatic_circle: boolean;
  charge_circle: boolean;
  lone_pair: LonePairStyle;
  color_by_element: boolean;
  stereo_labels: StereoLabels;
  grid?: GridSpec;
}
export type StyleOverride = Partial<Style>;
export interface StylePreset extends StyleOverride { id: Id; name: string }

export type PageSize = { w: number; h: number } | 'auto';
export interface Page {
  id: Id;
  name?: string;
  size: PageSize;
  margins?: number;
  background?: Color | null;
  order: Id[];
  header?: string;
  footer?: string;
  reactions?: Reaction[];
}

export interface Reaction { id: Id; steps: ReactionStep[] }
export interface ReactionStep {
  id: Id;
  arrow: Id;
  reactants: Id[];
  products: Id[];
  agents: Id[];
  conditions?: Id[];
  explicit?: boolean;
  coefficients?: Record<Id, number>;
  stoich?: Stoich;
}
export interface StoichComponent {
  equiv?: number;
  mass_mg?: number;
  volume_ml?: number;
  density_g_ml?: number;
  conc_m?: number;
  purity_pct?: number;
  mw?: number;
  label?: string;
}
export interface Stoich {
  scale_mmol?: number;
  limiting?: Id;
  product?: Id;
  components: Record<Id, StoichComponent>;
  isolated_mg?: number;
}

export type Radical = 'none' | 'doublet' | 'singlet' | 'triplet';
export type LabelSide = 'auto' | 'left' | 'right' | 'centre' | 'above' | 'below';
export type ShowCarbon = 'auto' | 'always';
export type GenericClass = 'R' | 'Ar' | 'Alk' | 'Het' | 'Hal' | 'M' | 'G' | 'X';
export type QueryGeneric = 'A' | 'AH' | 'Q' | 'QH' | 'X' | 'XH' | 'M' | 'MH';
export interface AtomQuery {
  list?: string[];
  not?: boolean;
  generic?: QueryGeneric;
  ring_bonds?: number;
  subst?: number;
  unsat?: boolean;
  h_min?: number;
  aromatic?: boolean;
  smarts?: string;
}

export interface Atom {
  id: Id;
  element: string;
  x: number;
  y: number;
  charge?: number;
  isotope?: number;
  radical?: Radical;
  hydrogens?: number;
  label?: string;
  expansion?: Id;
  generic?: GenericClass;
  rgroup?: number;
  label_side?: LabelSide;
  show_carbon?: ShowCarbon;
  map?: number;
  lone_pairs?: number;
  charge_angle?: number;
  query?: AtomQuery;
  note?: string;
  ignore_warnings?: boolean;
  show_number?: boolean;
  number?: string;
  color?: Color;
  data?: Record<string, unknown>;
}

export type BondOrder = 1 | 2 | 3 | 4 | 1.5 | 'dative' | 'zero' | 'hydrogen' | 'ionic';
export type BondStereo = 'none' | 'wedge' | 'hash' | 'hollow' | 'wavy' | 'either';
export type DoublePosition = 'auto' | 'left' | 'right' | 'centre';
export type BondQuery = 'any' | 'single_or_double' | 'single_or_aromatic' | 'double_or_aromatic';
export type BondTopology = 'ring' | 'chain';
export type ReactingMark = 'broken' | 'formed' | 'order' | 'stereo' | 'unchanged' | 'centre';

export interface Bond {
  id: Id;
  a: Id;
  b: Id;
  order?: BondOrder;
  stereo?: BondStereo;
  double?: DoublePosition;
  bold?: boolean;
  dashed?: boolean;
  hashed?: boolean;
  query?: BondQuery;
  topology?: BondTopology;
  reacting?: ReactingMark;
  z?: number;
  color?: Color;
  data?: Record<string, unknown>;
}

export interface ObjectBase {
  id: Id;
  kind: string;
  name?: string;
  hidden?: boolean;
  locked?: boolean;
  color?: Color;
  style?: StyleOverride;
  data?: Record<string, unknown>;
}

export interface StereoGroup { kind: 'abs' | 'and' | 'or'; n?: number; atoms?: Id[] }
export interface RGroupDef { members: Id[]; occurrence?: string; rest_h?: boolean; if_then?: number; attach?: Record<Id, Id[]> }

export interface Fragment extends ObjectBase {
  kind: 'fragment';
  atoms: Record<Id, Atom>;
  bonds: Record<Id, Bond>;
  chiral?: 'absolute' | 'relative' | 'racemic';
  stereo_groups?: StereoGroup[];
  rgroups?: Record<string, RGroupDef>;
  conformers?: Conformer[];
  conformer?: Id;
}

export interface Run {
  t: string;
  b?: boolean;
  i?: boolean;
  u?: boolean;
  sub?: boolean;
  sup?: boolean;
  font?: string;
  size?: number;
  color?: Color;
}
export type Align = 'l' | 'c' | 'r' | 'j';
export interface TextFields {
  x: number;
  y: number;
  w?: number;
  rot?: number;
  align?: Align;
  line_spacing?: 'auto' | number;
  formula?: boolean;
  runs: Run[];
}
export interface TextObject extends ObjectBase, TextFields { kind: 'text' }
export interface CaptionObject extends ObjectBase, TextFields {
  kind: 'caption';
  target?: Id;
  offset?: Point;
  number?: { auto: boolean; value: string };
}

export type ArrowType =
  | 'forward' | 'equilibrium' | 'equilibrium_unbalanced' | 'reversible' | 'resonance' | 'retro'
  | 'nogo_cross' | 'nogo_slash' | 'dashed' | 'curved' | 'fishhook' | 'arc' | 'plain' | 'fragmentation' | 'dissociation';
export type ArrowHead = 'full' | 'half_left' | 'half_right' | 'open' | 'hollow' | 'none';
export type Anchor =
  | { object: Id; atom: Id; lone_pair?: number }
  | { object: Id; bond: Id }
  | { object: Id; between: [Id, Id] };
export interface ArrowObject extends ObjectBase {
  kind: 'arrow';
  type: ArrowType;
  x1: number; y1: number; x2: number; y2: number;
  bend?: number;
  head?: ArrowHead;
  tail?: ArrowHead;
  head_length?: number;
  head_width?: number;
  shorter?: number;
  line_width?: number;
  dashed?: boolean;
  anchors?: { tail?: Anchor; head?: Anchor };
}

export interface PlusObject extends ObjectBase { kind: 'plus'; x: number; y: number; symbol?: 'plus' | 'equals' | 'dot' | 'bullet'; size?: number }

export type BracketSemantic =
  | 'sru' | 'copolymer' | 'alt' | 'ran' | 'blk' | 'mon' | 'mer' | 'xl' | 'grf' | 'mod' | 'mix' | 'f' | 'c' | 'multiple' | 'gen' | 'any' | 'data';
export interface BracketObject extends ObjectBase {
  kind: 'bracket';
  shape: 'square' | 'round' | 'curly';
  sides?: 'both' | 'left' | 'right';
  x: number; y: number; w: number; h: number;
  rot?: number;
  semantic?: BracketSemantic;
  fragment?: Id;
  atoms?: Id[];
  label?: string;
  connect?: 'ht' | 'hh' | 'eu';
  charge_label?: string;
  avg_mass?: number;
  repeat?: number;
}

export type Dash = 'solid' | 'dash' | 'dot' | 'dash_dot';
export interface Stroke { color?: Color; width?: number; dash?: Dash }
export type ShapeFill =
  | null
  | { type: 'solid'; color: Color }
  | { type: 'linear'; angle?: number; stops: { pos: number; color: Color }[] };
export interface ShapeObject extends ObjectBase {
  kind: 'shape';
  geom: 'rect' | 'round_rect' | 'ellipse' | 'polygon' | 'path';
  x: number; y: number; w: number; h: number;
  rot?: number;
  radius?: number;
  sides?: number;
  path?: string;
  stroke?: Stroke | null;
  fill?: ShapeFill;
  opacity?: number;
  shadow?: { dx: number; dy: number; color: Color } | null;
}
export interface LineObject extends ObjectBase { kind: 'line'; points: Point[]; stroke?: Stroke | null; smooth?: boolean }

export interface TableCell { runs?: Run[]; object?: Id }
export interface TableRow { id: Id; h: number; cells: TableCell[] }
export interface TableObject extends ObjectBase {
  kind: 'table';
  x: number; y: number;
  cols: number[];
  rows: TableRow[];
  padding?: number;
  header?: boolean;
  borders?: 'all' | 'outer' | 'none';
  auto_grow?: boolean;
  stoich?: { reaction: Id; step: Id };
}

export interface ImageObject extends ObjectBase {
  kind: 'image';
  media: Id;
  x: number; y: number; w: number; h: number;
  rot?: number;
  crop?: { l: number; t: number; r: number; b: number };
  opacity?: number;
}

export interface GroupObject extends ObjectBase { kind: 'group'; children: Id[]; integral?: boolean }

export interface TlcSpot { id: Id; rf: number; rx?: number; ry?: number; shape?: 'circle' | 'ellipse' | 'smear'; fill?: 'outline' | 'filled' | 'hatched'; color?: Color }
export interface TlcLane { id: Id; label?: string; spots: TlcSpot[] }
export interface TlcObject extends ObjectBase {
  kind: 'tlc';
  x: number; y: number; w: number; h: number;
  origin?: number;
  front?: number;
  lanes: TlcLane[];
  show_rf?: boolean;
}

export interface OrbitalObject extends ObjectBase {
  kind: 'orbital';
  type: 's' | 'p' | 'd' | 'dz2' | 'sp' | 'sigma' | 'pi';
  x: number; y: number;
  size: number;
  rot?: number;
  fill?: 'filled' | 'hollow' | 'shaded';
  phase?: boolean;
  atom?: { object: Id; atom: Id };
}

export interface AtomRef { object: Id; atoms: Id[] }
export type SpectrumTechnique = 'ir' | 'raman' | 'uvvis' | 'ms' | 'nmr';
export interface SpectrumPeak { id: Id; x: number; y?: number; label?: string; atoms?: AtomRef }
export interface SpectrumIntegral { id: Id; from: number; to: number; value?: number; atoms?: AtomRef }
export interface SpectrumMultiplet { id: Id; from: number; to: number; shift: number; kind?: string; j?: number[]; atoms?: AtomRef }
export type SpectrumSource =
  | { media: Id; block?: number }
  | { predicted: { fragment: Id; method: string; version?: string; frequency?: number } };
export interface SpectrumObject extends ObjectBase {
  kind: 'spectrum';
  x: number; y: number; w: number; h: number;
  technique: SpectrumTechnique;
  nucleus?: string;
  source: SpectrumSource;
  view?: { x_from?: number; x_to?: number; y_from?: number; y_to?: number; y_mode?: 'transmittance' | 'absorbance' };
  peaks?: SpectrumPeak[];
  integrals?: SpectrumIntegral[];
  multiplets?: SpectrumMultiplet[];
  overlays?: Id[];
}

export interface Conformer {
  id: Id;
  coords: Record<Id, [number, number, number]>;
  h?: Record<Id, [number, number, number][]>;
  expanded?: Record<Id, [number, number, number][]>;
  energy?: number;
  method?: string;
  converged?: boolean;
  scan?: { atoms: string[]; angle: number };
  program?: ConformerProgram;
}
export interface ConformerProgram {
  name: 'xtb' | 'CREST';
  version: string;
  method: 'GFN2-xTB' | 'GFN-FF';
  solvent: string;
  charge: number;
  uhf: number;
  energy_eh: number | null;
  gap_ev?: number;
}
export type Model3dStyle = 'wire' | 'stick' | 'ballstick' | 'spacefill' | 'cartoon';
export interface Model3dLabel { id: Id; kind: 'distance' | 'angle' | 'dihedral'; atoms: string[]; value?: number }
export interface Model3dObject extends ObjectBase {
  kind: 'model3d';
  x: number; y: number; w: number; h: number;
  source: { fragment: Id } | { media: Id; format: 'pdb' | 'cif' | 'sdf' | 'mol' };
  display?: Model3dStyle;
  surface?: { kind: 'vdw' | 'sas' | 'ses'; color?: 'esp' | 'uniform'; opacity?: number };
  camera?: { matrix: number[]; zoom?: number };
  focus?: Record<string, string>;
  snapshot?: Id;
  labels?: Model3dLabel[];
}

export type DocObject =
  | Fragment | TextObject | CaptionObject | ArrowObject | PlusObject | BracketObject | ShapeObject
  | LineObject | TableObject | ImageObject | GroupObject | TlcObject | OrbitalObject | SpectrumObject | Model3dObject;
export type ObjectKind = DocObject['kind'];

export interface Expansion {
  id: Id;
  label: string;
  reversed?: string;
  atoms: Record<Id, Atom>;
  bonds: Record<Id, Bond>;
  attach: Id[];
  source?: 'builtin' | 'user';
}

export interface Media { name: string; mime: string; bytes: number; w?: number; h?: number; sha256?: string }

export interface DocMeta {
  author?: string;
  app?: string;
  locale?: string;
  notes?: string;
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface FormChemDocument {
  format: typeof FORMAT;
  format_version: number;
  id: Id;
  title: string;
  created: string;
  modified: string;
  style: StyleOverride;
  presets?: Record<Id, StylePreset>;
  pages: Page[];
  objects: Record<Id, DocObject>;
  expansions?: Record<Id, Expansion>;
  media?: Record<Id, Media>;
  meta: DocMeta;
}

export interface ValenceError { atom: Id; valence: number; allowed: number[] }
export interface ChemWarning { code: string; atoms?: Id[]; bonds?: Id[]; text: string }
export interface DerivedFragment {
  rev: number;
  smiles?: string;
  cxsmiles?: string;
  inchi?: string;
  inchikey?: string;
  formula?: string;
  mw?: number;
  exact_mass?: number;
  mz?: number;
  elemental_analysis?: Record<string, number>;
  implicit_h?: Record<Id, number>;
  valence_errors?: ValenceError[];
  aromatic_rings?: Id[][];
  cip?: Record<Id, string>;
  warnings?: ChemWarning[];
}
export interface BalanceSide { left: number; right: number; diff: number }
export interface DerivedReactionCheck {
  balanced: boolean;
  elements: Array<{ element: string } & BalanceSide>;
  charge: BalanceSide;
  mass: BalanceSide;
  warnings: ChemWarning[];
}
export interface Derived { doc: Id; rev: number; fragments: Record<Id, DerivedFragment>; reactions?: Record<Id, DerivedReactionCheck> }

export const ELEMENTS: readonly string[] = [
  'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne', 'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca',
  'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr', 'Rb', 'Sr', 'Y', 'Zr',
  'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe', 'Cs', 'Ba', 'La', 'Ce', 'Pr', 'Nd',
  'Pm', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb', 'Lu', 'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg',
  'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn', 'Fr', 'Ra', 'Ac', 'Th', 'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm',
  'Md', 'No', 'Lr', 'Rf', 'Db', 'Sg', 'Bh', 'Hs', 'Mt', 'Ds', 'Rg', 'Cn', 'Nh', 'Fl', 'Mc', 'Lv', 'Ts', 'Og',
];
export const SPECIAL_ELEMENTS: readonly string[] = ['*', 'R#'];
export const atomicNumber = (symbol: string): number => ELEMENTS.indexOf(symbol) + 1;

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function newId(prefix: string, length = 8): Id {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = prefix;
  for (const b of bytes) out += ID_ALPHABET[b % ID_ALPHABET.length];
  return out;
}

export const nowIso = (): string => new Date().toISOString();

const font = (family: string, size: number): Font => ({ family, size, bold: false, italic: false });

export function defaultStyle(): Style {
  return {
    preset: 'journal-1996',
    chain_angle: 120,
    bond_length: 14.4,
    line_width: 0.6,
    bold_width: 2.0,
    bond_spacing: 18,
    hash_spacing: 2.5,
    margin_width: 1.6,
    label_font: font('Arimo', 10),
    caption_font: font('Arimo', 10),
    foreground: '#000000',
    background: '#ffffff',
    units: 'pt',
    show_hetero_h: true,
    terminal_carbon: 'line',
    allene_dot: false,
    vertical_labels: false,
    aromatic_circle: false,
    charge_circle: false,
    lone_pair: 'dots',
    color_by_element: false,
    stereo_labels: 'none',
  };
}

function preset(id: string, name: string, bond: number, line: number, bold: number, margin: number, hash: number, spacing: number, label: Font, caption: Font): StylePreset {
  return { id, name, bond_length: bond, line_width: line, bold_width: bold, margin_width: margin, hash_spacing: hash, bond_spacing: spacing, label_font: label, caption_font: caption };
}

export const STYLE_PRESETS: Readonly<Record<string, StylePreset>> = Object.freeze({
  'journal-1996': preset('journal-1996', 'Journal standard (1996)', 14.4, 0.6, 2.0, 1.6, 2.5, 18, font('Arimo', 10), font('Arimo', 10)),
  'journal-1996-serif': preset('journal-1996-serif', 'Journal standard (1996), serif', 14.4, 0.6, 2.0, 1.6, 2.5, 18, font('Tinos', 10), font('Tinos', 10)),
  'large-screen': preset('large-screen', 'Large screen', 30, 1.6, 4.0, 2.0, 2.7, 15, font('Arimo', 12), font('Arimo', 16)),
  'new-document': preset('new-document', 'New document', 30, 1.0, 2.0, 2.0, 2.7, 12, font('Arimo', 10), font('Arimo', 12)),
  'journal-a': preset('journal-a', 'Journal variant A', 17, 1.0, 2.0, 1.6, 2.5, 18, font('Arimo', 10), font('Tinos', 12)),
  'journal-b': preset('journal-b', 'Journal variant B', 17, 0.54, 2.9, 2.0, 2.0, 14, font('Arimo', 10), font('Arimo', 12)),
  'journal-c': preset('journal-c', 'Journal variant C', 18, 1.0, 2.5, 2.0, 2.5, 20, font('Arimo', 12), font('Arimo', 12)),
  'journal-d': preset('journal-d', 'Journal variant D', 20, 1.0, 1.33, 1.25, 3.0, 8, font('Arimo', 12), font('Arimo', 12)),
  'journal-e': preset('journal-e', 'Journal variant E', 17, 0.8, 2.0, 1.3, 2.5, 18, font('Arimo', 10), font('Arimo', 10)),
});

const STYLE_FIELDS = new Set(Object.keys(defaultStyle()));

function overlay(base: Style, over: StyleOverride | undefined): Style {
  if (!over) return base;
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(over)) if (v !== undefined && (STYLE_FIELDS.has(k) || k === 'bond_spacing_abs')) out[k] = v;
  return out as unknown as Style;
}

export function presetStyle(id: string, doc?: FormChemDocument): Style {
  const found = doc?.presets?.[id] ?? STYLE_PRESETS[id] ?? STYLE_PRESETS['journal-1996'];
  return { ...overlay(defaultStyle(), found), preset: id in STYLE_PRESETS || doc?.presets?.[id] ? id : 'journal-1996' };
}

export function resolveStyle(doc: FormChemDocument, obj?: ObjectBase): Style {
  const base = presetStyle(doc.style?.preset ?? 'journal-1996', doc);
  return overlay(overlay(base, doc.style), obj?.style);
}

export const bondSpacing = (style: Style): number => style.bond_spacing_abs ?? (style.bond_spacing / 100) * style.bond_length;

export const LETTER = { w: 612, h: 792 } as const;
export const A4 = { w: 595.28, h: 841.89 } as const;
export const pageSizeFor = (locale?: string): { w: number; h: number } => (locale === 'en-US' ? { ...LETTER } : { ...A4 });

export function emptyPage(locale?: string): Page {
  return { id: newId('p'), size: pageSizeFor(locale), margins: 36, order: [] };
}

export function emptyDocument(opts: { title?: string; locale?: string; app?: string; preset?: string } = {}): FormChemDocument {
  const at = nowIso();
  const meta: DocMeta = {};
  if (opts.app) meta.app = opts.app;
  if (opts.locale) meta.locale = opts.locale;
  return {
    format: FORMAT,
    format_version: FORMAT_VERSION,
    id: newId('d'),
    title: opts.title ?? 'Untitled',
    created: at,
    modified: at,
    style: presetStyle(opts.preset ?? 'journal-1996'),
    pages: [emptyPage(opts.locale)],
    objects: {},
    meta,
  };
}

export const emptyFragment = (id: Id = newId('f')): Fragment => ({ id, kind: 'fragment', atoms: {}, bonds: {} });

export const isFragment = (o: unknown): o is Fragment =>
  typeof o === 'object' && o !== null && (o as { kind?: unknown }).kind === 'fragment';

export const getObject = (doc: FormChemDocument, id: Id): DocObject | undefined => doc.objects[id];

export function getFragment(doc: FormChemDocument, id: Id): Fragment | undefined {
  const o = doc.objects[id];
  return isFragment(o) ? o : undefined;
}

export const getAtom = (frag: Fragment, id: Id): Atom | undefined => frag.atoms[id];
export const getBond = (frag: Fragment, id: Id): Bond | undefined => frag.bonds[id];

export function bondsOf(frag: Fragment, atom: Id): Bond[] {
  const out: Bond[] = [];
  for (const b of Object.values(frag.bonds)) if (b.a === atom || b.b === atom) out.push(b);
  return out;
}

export function neighbours(frag: Fragment, atom: Id): Id[] {
  return bondsOf(frag, atom).map((b) => (b.a === atom ? b.b : b.a));
}

export function bondBetween(frag: Fragment, a: Id, b: Id): Bond | undefined {
  for (const bd of Object.values(frag.bonds)) if ((bd.a === a && bd.b === b) || (bd.a === b && bd.b === a)) return bd;
  return undefined;
}

export interface Bounds { x: number; y: number; w: number; h: number }

export function fragmentBounds(frag: Fragment): Bounds | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of Object.values(frag.atoms)) {
    if (a.x < x0) x0 = a.x;
    if (a.y < y0) y0 = a.y;
    if (a.x > x1) x1 = a.x;
    if (a.y > y1) y1 = a.y;
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const RADICALS: readonly Radical[] = ['none', 'doublet', 'singlet', 'triplet'];
export const LABEL_SIDES: readonly LabelSide[] = ['auto', 'left', 'right', 'centre', 'above', 'below'];
export const SHOW_CARBON: readonly ShowCarbon[] = ['auto', 'always'];
export const BOND_ORDERS: readonly BondOrder[] = [1, 2, 3, 4, 1.5, 'dative', 'zero', 'hydrogen', 'ionic'];
export const BOND_STEREO: readonly BondStereo[] = ['none', 'wedge', 'hash', 'hollow', 'wavy', 'either'];
export const DOUBLE_POSITIONS: readonly DoublePosition[] = ['auto', 'left', 'right', 'centre'];
export const BOND_QUERIES: readonly BondQuery[] = ['any', 'single_or_double', 'single_or_aromatic', 'double_or_aromatic'];
export const BOND_TOPOLOGIES: readonly BondTopology[] = ['ring', 'chain'];

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const intIn = (v: unknown, lo: number, hi: number): boolean => isInt(v) && v >= lo && v <= hi;
const oneOf = (v: unknown, list: readonly unknown[]): boolean => list.includes(v);

function checkAtom(id: string, a: Rec, errors: string[]): void {
  const el = a.element;
  if (typeof el !== 'string' || !(ELEMENTS.includes(el) || SPECIAL_ELEMENTS.includes(el))) errors.push(`atom ${id}: bad element`);
  if (!isNum(a.x) || !isNum(a.y)) errors.push(`atom ${id}: bad position`);
  if (a.charge !== undefined && !intIn(a.charge, -15, 15)) errors.push(`atom ${id}: bad charge`);
  if (a.isotope !== undefined && !intIn(a.isotope, 1, 300)) errors.push(`atom ${id}: bad isotope`);
  if (a.hydrogens !== undefined && !intIn(a.hydrogens, 0, 12)) errors.push(`atom ${id}: bad hydrogens`);
  if (a.lone_pairs !== undefined && !intIn(a.lone_pairs, 0, 4)) errors.push(`atom ${id}: bad lone_pairs`);
  if (a.map !== undefined && !intIn(a.map, 1, Number.MAX_SAFE_INTEGER)) errors.push(`atom ${id}: bad map`);
  if (el === 'R#' ? !intIn(a.rgroup, 1, 32) : a.rgroup !== undefined) errors.push(`atom ${id}: bad rgroup`);
  if (a.radical !== undefined && !oneOf(a.radical, RADICALS)) errors.push(`atom ${id}: bad radical`);
  if (a.label_side !== undefined && !oneOf(a.label_side, LABEL_SIDES)) errors.push(`atom ${id}: bad label_side`);
  if (a.show_carbon !== undefined && !oneOf(a.show_carbon, SHOW_CARBON)) errors.push(`atom ${id}: bad show_carbon`);
  if (a.show_number !== undefined && typeof a.show_number !== 'boolean') errors.push(`atom ${id}: bad show_number`);
  if (a.number !== undefined && !(typeof a.number === 'string' && a.number.length >= 1 && a.number.length <= 8)) errors.push(`atom ${id}: bad number`);
}

function checkBond(id: string, b: Rec, atoms: Rec, pairs: Map<string, string>, errors: string[]): void {
  const ends = [b.a, b.b];
  for (const end of ends) if (typeof end !== 'string' || !(end in atoms)) errors.push(`bond ${id}: missing atom ${String(end)}`);
  if (b.a === b.b) errors.push(`bond ${id}: joins an atom to itself`);
  else if (typeof b.a === 'string' && typeof b.b === 'string') {
    const key = b.a < b.b ? `${b.a}|${b.b}` : `${b.b}|${b.a}`;
    const other = pairs.get(key);
    if (other !== undefined) errors.push(`bond ${id}: duplicates ${other}`);
    else pairs.set(key, id);
  }
  if (b.order !== undefined && !oneOf(b.order, BOND_ORDERS)) errors.push(`bond ${id}: bad order`);
  if (b.stereo !== undefined && !oneOf(b.stereo, BOND_STEREO)) errors.push(`bond ${id}: bad stereo`);
  if (b.double !== undefined && !oneOf(b.double, DOUBLE_POSITIONS)) errors.push(`bond ${id}: bad double`);
  if (b.query !== undefined && !oneOf(b.query, BOND_QUERIES)) errors.push(`bond ${id}: bad query`);
  if (b.topology !== undefined && !oneOf(b.topology, BOND_TOPOLOGIES)) errors.push(`bond ${id}: bad topology`);
}

export function validate(doc: unknown): string[] {
  const errors: string[] = [];
  if (!isRec(doc)) return ['document must be an object'];
  if (doc.format !== FORMAT) errors.push('format must be formchem');
  if (doc.format_version !== FORMAT_VERSION) errors.push('format_version must be 1');
  if (typeof doc.id !== 'string') errors.push('id must be a string');
  if (!isRec(doc.style)) errors.push('style must be an object');
  if (!isRec(doc.objects)) errors.push('objects must be a map');
  if (!Array.isArray(doc.pages) || doc.pages.length === 0) errors.push('pages must be a non-empty list');
  if (errors.length) return errors;
  const objects = doc.objects as Rec;
  const pages = doc.pages as unknown[];

  const seen = new Set<string>();
  const claim = (id: unknown): void => {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) errors.push(`bad id ${String(id)}`);
    else if (seen.has(id)) errors.push(`duplicate id ${id}`);
    else seen.add(id);
  };
  const keyed = (key: string, rec: unknown): rec is Rec => {
    if (!isRec(rec)) {
      errors.push(`record ${key} must be an object`);
      return false;
    }
    if (rec.id !== key) errors.push(`key ${key} does not match id ${String(rec.id)}`);
    return true;
  };

  for (const p of pages) {
    if (!isRec(p)) {
      errors.push('page must be an object');
      continue;
    }
    claim(p.id);
    if (!Array.isArray(p.order)) errors.push(`page ${String(p.id)}: order must be a list`);
  }
  for (const [key, o] of Object.entries(objects)) {
    claim(key);
    if (!keyed(key, o)) continue;
    if (typeof o.kind !== 'string') errors.push(`object ${key}: kind must be a string`);
    if (o.kind === 'fragment') {
      if (!isRec(o.atoms) || !isRec(o.bonds)) {
        errors.push(`fragment ${key}: atoms and bonds must be maps`);
        continue;
      }
      for (const [aid, a] of Object.entries(o.atoms)) {
        claim(aid);
        if (keyed(aid, a)) checkAtom(aid, a, errors);
      }
      const pairs = new Map<string, string>();
      for (const [bid, b] of Object.entries(o.bonds)) {
        claim(bid);
        if (keyed(bid, b)) checkBond(bid, b, o.atoms, pairs, errors);
      }
    } else if (o.kind === 'group') {
      if (!Array.isArray(o.children) || o.children.length === 0) errors.push(`group ${key} is empty`);
    }
  }

  const count = new Map<string, number>();
  const containers: [string, unknown[]][] = [];
  for (const p of pages) if (isRec(p) && Array.isArray(p.order)) containers.push([`page ${String(p.id)}`, p.order]);
  for (const [key, o] of Object.entries(objects)) if (isRec(o) && o.kind === 'group' && Array.isArray(o.children)) containers.push([`group ${key}`, o.children]);
  for (const [where, list] of containers) {
    for (const id of list) {
      if (typeof id !== 'string' || !(id in objects)) errors.push(`${where}: unknown object ${String(id)}`);
      else count.set(id, (count.get(id) ?? 0) + 1);
    }
  }
  for (const key of Object.keys(objects)) {
    const n = count.get(key) ?? 0;
    if (n !== 1) errors.push(`object ${key} appears ${n} times`);
  }
  const reached = new Set<string>();
  const stack: string[] = [];
  for (const p of pages) if (isRec(p) && Array.isArray(p.order)) for (const id of p.order) if (typeof id === 'string') stack.push(id);
  while (stack.length) {
    const id = stack.pop()!;
    if (reached.has(id) || !(id in objects)) continue;
    reached.add(id);
    const o = objects[id];
    if (isRec(o) && o.kind === 'group' && Array.isArray(o.children)) for (const c of o.children) if (typeof c === 'string') stack.push(c);
  }
  for (const key of Object.keys(objects)) if ((count.get(key) ?? 0) === 1 && !reached.has(key)) errors.push(`object ${key} is not on any page`);
  return errors;
}

export function pageOf(doc: FormChemDocument, objectId: Id): Page | undefined {
  const parent = new Map<Id, Id>();
  for (const o of Object.values(doc.objects)) if (o.kind === 'group') for (const c of o.children) parent.set(c, o.id);
  let top = objectId;
  const seen = new Set<Id>();
  while (parent.has(top) && !seen.has(top)) {
    seen.add(top);
    top = parent.get(top)!;
  }
  return doc.pages.find((p) => p.order.includes(top));
}
