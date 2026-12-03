export const SVG_NS = 'http://www.w3.org/2000/svg';

export type Attrs = Record<string, string>;

export interface SpanSpec { a: Attrs; text: string }
export interface NodeSpec { tag: string; a: Attrs; spans?: SpanSpec[]; kids?: NodeSpec[] }

export function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs?: Attrs): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const [k, val] of Object.entries(attrs)) node.setAttribute(k, val);
  return node;
}

export function setAttrs(node: Element, next: Attrs, prev?: Attrs): void {
  for (const [k, val] of Object.entries(next)) if (node.getAttribute(k) !== val) node.setAttribute(k, val);
  if (prev) for (const k of Object.keys(prev)) if (!(k in next)) node.removeAttribute(k);
}

const ATTRS = new WeakMap<Element, Attrs>();

function patchSpans(text: Element, spans: SpanSpec[]): void {
  let i = 0;
  for (const s of spans) {
    let node = text.children[i] as SVGTSpanElement | undefined;
    if (!node || node.tagName !== 'tspan') {
      const fresh = svgEl('tspan');
      if (node) text.replaceChild(fresh, node);
      else text.appendChild(fresh);
      node = fresh;
    }
    setAttrs(node, s.a, ATTRS.get(node));
    ATTRS.set(node, s.a);
    if (node.textContent !== s.text) node.textContent = s.text;
    i++;
  }
  while (text.children.length > i) text.lastChild!.remove();
}

export function patchChildren(group: Element, specs: readonly NodeSpec[]): void {
  let i = 0;
  for (const spec of specs) {
    let node = group.children[i] as SVGElement | undefined;
    if (!node || node.tagName !== spec.tag) {
      const fresh = svgEl(spec.tag as keyof SVGElementTagNameMap);
      if (node) group.replaceChild(fresh, node);
      else group.appendChild(fresh);
      node = fresh;
    }
    setAttrs(node, spec.a, ATTRS.get(node));
    ATTRS.set(node, spec.a);
    if (spec.spans) patchSpans(node, spec.spans);
    else if (spec.kids || node.children.length) patchChildren(node, spec.kids ?? []);
    i++;
  }
  while (group.children.length > i) group.lastChild!.remove();
}

export const specKey = (specs: readonly NodeSpec[]): string => JSON.stringify(specs);

export class Keyed<T extends SVGElement = SVGGElement> {
  readonly nodes = new Map<string, { node: T; key: string }>();
  constructor(readonly parent: Element, private make: (id: string) => T) {}

  get(id: string): T {
    let rec = this.nodes.get(id);
    if (!rec) {
      rec = { node: this.make(id), key: '' };
      this.parent.appendChild(rec.node);
      this.nodes.set(id, rec);
    }
    return rec.node;
  }

  patch(id: string, specs: readonly NodeSpec[], key = specKey(specs)): boolean {
    const node = this.get(id);
    const rec = this.nodes.get(id)!;
    if (rec.key === key) return false;
    rec.key = key;
    patchChildren(node, specs);
    return true;
  }

  drop(id: string): void {
    const rec = this.nodes.get(id);
    if (!rec) return;
    rec.node.remove();
    this.nodes.delete(id);
  }

  keep(ids: ReadonlySet<string>): void {
    for (const id of [...this.nodes.keys()]) if (!ids.has(id)) this.drop(id);
  }

  clear(): void {
    for (const id of [...this.nodes.keys()]) this.drop(id);
  }
}
