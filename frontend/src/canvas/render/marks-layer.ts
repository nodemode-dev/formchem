import type { DocObject, Fragment, Id, Style } from '../../engine/model';
import type { MarksView } from '../marks-options';
import type { Box } from './geom';
import { queryMarkSpecs, type QueryMarkOptions } from './marks-query';
import { reactingMarkSpecs, reactionSource, schemeMarkSpecs, type SchemeFragment } from './marks-reaction';
import { stereoMarkSpecs, type MarkSpec, type StereoMarkOptions } from './marks-stereo';
import { Keyed, specKey, svgEl } from './svg';

export interface MarkFragment {
  id: Id;
  frag: Fragment;
  style: Style;
  colour: string;
  cip?: Readonly<Record<Id, string>>;
}

export type MarkOptions = StereoMarkOptions & QueryMarkOptions;

export function markOptionsFor(style: Style, view: MarksView): MarkOptions {
  const cip = style.stereo_labels !== 'none';
  return {
    cip,
    enhanced: style.stereo_labels === 'cip_enhanced' || (cip && view.enhanced),
    groupColours: view.groupColours,
    atoms: view.query,
    bonds: view.query,
    rgroups: view.query,
  };
}

interface Cached { inputs: unknown[]; marks: MarkSpec[] }

const sameList = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

export class ChemMarks {
  private readonly keyed: Keyed<SVGGElement>;
  private readonly cache = new Map<Id, Cached>();

  constructor(private readonly parent: SVGGElement) {
    this.keyed = new Keyed(parent, (id) => svgEl('g', { class: 'fc-chem-mark', 'data-id': id }));
  }

  sync(
    objects: Readonly<Record<Id, DocObject>>,
    frags: Iterable<MarkFragment>,
    labelBox: (frag: Id, atom: Id) => Box | null,
    view: MarksView,
    epoch: number,
  ): number {
    const keep = new Set<string>();
    const live = new Set<Id>();
    const scheme = new Map<Id, SchemeFragment>();
    let patched = 0;
    for (const f of frags) {
      live.add(f.id);
      const opts = markOptionsFor(f.style, view);
      const optsKey = JSON.stringify(opts);
      const inputs: unknown[] = [f.frag, f.cip, f.style, f.colour, optsKey, epoch, f.frag.rgroups ? objects : null];
      let hit = this.cache.get(f.id);
      if (!hit || !sameList(hit.inputs, inputs)) {
        const marks = [
          ...stereoMarkSpecs(f.id, f.frag, f.cip, f.style, f.colour, (a) => labelBox(f.id, a), opts),
          ...queryMarkSpecs(f.id, f.frag, objects, f.style, labelBox, opts),
          ...reactingMarkSpecs(f.id, f.frag, f.style),
        ];
        hit = { inputs, marks };
        this.cache.set(f.id, hit);
      }
      for (const m of hit.marks) {
        if (keep.has(m.key)) continue;
        keep.add(m.key);
        if (this.keyed.patch(m.key, m.specs, specKey(m.specs))) patched++;
      }
      scheme.set(f.id, { id: f.id, frag: f.frag, style: f.style });
    }
    const src = reactionSource(this.parent);
    if (src) {
      const first = scheme.values().next().value?.style ?? null;
      for (const m of schemeMarkSpecs(objects, src, scheme, labelBox, first)) {
        if (keep.has(m.key)) continue;
        keep.add(m.key);
        if (this.keyed.patch(m.key, m.specs, specKey(m.specs))) patched++;
      }
    }
    for (const id of [...this.cache.keys()]) if (!live.has(id)) this.cache.delete(id);
    this.keyed.keep(keep);
    return patched;
  }

  clear(): void {
    this.cache.clear();
    this.keyed.clear();
  }
}
