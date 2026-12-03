import type { Derived, DocObject, FormChemDocument, Id, ObjectKind, Style } from '../../engine/model';
import { isFragment, resolveStyle } from '../../engine/model';
import { arrowKind } from './arrow';
import { plusKind } from './plus';
import { bracketKind } from './bracket';
import { shapeKind } from './shape';
import { lineKind } from './line';
import { tableKind } from './table';
import { imageKind } from './image';
import { tlcKind } from './tlc';
import { orbitalKind } from './orbital';
import { model3dKind } from './model3d';
import { spectrumKind } from './spectrum';
import { groupKind } from './group';
import { captionKind, textKind } from './caption';
import type { Box, V } from './geom';
import type { NodeSpec } from './svg';

export interface ChemGeometry {
  atomPos(frag: Id, atom: Id): V | null;
  lonePair(frag: Id, atom: Id, index: number): V | null;
  bondLength(frag: Id): number;
}

export interface MediaRef { href: string | null; failed: boolean }

export interface ObjectCtx {
  doc: FormChemDocument;
  style: Style;
  colour: string;
  chem: ChemGeometry;
  derived: Derived | null;
  boxOf(id: Id): Box | null;
  media(id: Id): MediaRef;
  scale?: number;
}

export interface ObjectView { specs: NodeSpec[]; box: Box | null }

export type ObjectOf<K extends ObjectKind> = Extract<DocObject, { kind: K }>;

export interface ObjectKindDef<K extends ObjectKind> {
  view(obj: ObjectOf<K>, ctx: ObjectCtx): ObjectView;
  deps?(obj: ObjectOf<K>, doc: FormChemDocument): unknown[];
  derived?: boolean;
  scaled?: boolean;
  watch?(changed: () => void): () => void;
}

type Registry = { [K in ObjectKind]?: ObjectKindDef<K> };

export const OBJECT_KINDS: Registry = {
  arrow: arrowKind,
  plus: plusKind,
  bracket: bracketKind,
  shape: shapeKind,
  line: lineKind,
  table: tableKind,
  image: imageKind,
  tlc: tlcKind,
  orbital: orbitalKind,
  spectrum: spectrumKind,
  model3d: model3dKind,
  group: groupKind,
  text: textKind,
  caption: captionKind,
};

export function kindDef(kind: string): ObjectKindDef<ObjectKind> | undefined {
  return (OBJECT_KINDS as Record<string, ObjectKindDef<ObjectKind> | undefined>)[kind];
}

export function objectView(obj: DocObject, ctx: ObjectCtx): ObjectView | null {
  const def = kindDef(obj.kind);
  return def ? def.view(obj as never, ctx) : null;
}

export function objectDeps(obj: DocObject, doc: FormChemDocument): unknown[] {
  return kindDef(obj.kind)?.deps?.(obj as never, doc) ?? [];
}

export function docChem(doc: FormChemDocument): ChemGeometry {
  return {
    atomPos(f, a) {
      const frag = doc.objects[f];
      const atom = isFragment(frag) ? frag.atoms[a] : undefined;
      return atom ? [atom.x, atom.y] : null;
    },
    lonePair: () => null,
    bondLength(f) {
      const frag = doc.objects[f];
      return frag ? resolveStyle(doc, frag).bond_length : resolveStyle(doc).bond_length;
    },
  };
}

export function docCtx(doc: FormChemDocument, obj: DocObject, boxOf: (id: Id) => Box | null = () => null): ObjectCtx {
  const style = resolveStyle(doc, obj);
  return {
    doc,
    style,
    colour: obj.color ?? style.foreground,
    chem: docChem(doc),
    derived: null,
    boxOf,
    media: () => ({ href: null, failed: false }),
  };
}
