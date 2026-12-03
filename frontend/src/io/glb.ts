export type Vec3 = [number, number, number];

export interface SceneAtom { at: Vec3; colour: Vec3; radius: number }
export interface SceneBond { a: number; b: number; order: number; radius: number }
export interface Scene3d { atoms: SceneAtom[]; bonds: SceneBond[] }

export interface GlbOptions { scale?: number; generator?: string; name?: string; detail?: 'low' | 'medium' | 'high' }

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const FLOAT = 5126;
const UINT = 5125;
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;
const BOND_GAP = 0.9;

const DETAIL = { low: [6, 8, 8], medium: [10, 14, 12], high: [16, 24, 18] } as const;

class Mesh {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  vertex(p: Vec3, n: Vec3, c: Vec3): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.col.push(c[0], c[1], c[2]);
    return this.pos.length / 3 - 1;
  }

  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 1]; };

function anyNormal(d: Vec3): Vec3 {
  const ref: Vec3 = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  return unit(cross(d, ref));
}

const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const srgbToLinear = (c: Vec3): Vec3 => [linear(c[0]), linear(c[1]), linear(c[2])];

function sphere(m: Mesh, centre: Vec3, r: number, colour: Vec3, rings: number, segs: number): void {
  const first = m.pos.length / 3;
  for (let i = 0; i <= rings; i++) {
    const th = (Math.PI * i) / rings;
    const st = Math.sin(th), ct = Math.cos(th);
    for (let j = 0; j <= segs; j++) {
      const ph = (2 * Math.PI * j) / segs;
      const n: Vec3 = [st * Math.cos(ph), ct, st * Math.sin(ph)];
      m.vertex(add(centre, mul(n, r)), n, colour);
    }
  }
  const row = segs + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = first + i * row + j, b = a + row;
      if (i > 0) m.tri(a, a + 1, b);
      if (i < rings - 1) m.tri(a + 1, b + 1, b);
    }
  }
}

function tube(m: Mesh, from: Vec3, to: Vec3, r: number, colour: Vec3, segs: number): void {
  const d = sub(to, from);
  if (len(d) < 1e-9) return;
  const axis = unit(d);
  const u = anyNormal(axis);
  const v = cross(axis, u);
  const first = m.pos.length / 3;
  for (let j = 0; j <= segs; j++) {
    const ph = (2 * Math.PI * j) / segs;
    const n = add(mul(u, Math.cos(ph)), mul(v, Math.sin(ph)));
    m.vertex(add(from, mul(n, r)), n, colour);
    m.vertex(add(to, mul(n, r)), n, colour);
  }
  for (let j = 0; j < segs; j++) {
    const a = first + 2 * j;
    m.tri(a, a + 2, a + 1);
    m.tri(a + 1, a + 2, a + 3);
  }
}

function bondPlane(scene: Scene3d, b: SceneBond, axis: Vec3, links: number[][]): Vec3 {
  for (const end of [b.a, b.b]) {
    for (const n of links[end] ?? []) {
      if (n === b.a || n === b.b) continue;
      const side = sub(scene.atoms[n].at, scene.atoms[end].at);
      const off = sub(side, mul(axis, dot(side, axis)));
      if (len(off) > 1e-6) return unit(off);
    }
  }
  return anyNormal(axis);
}

function bond(m: Mesh, scene: Scene3d, b: SceneBond, links: number[][], segs: number): void {
  const A = scene.atoms[b.a], B = scene.atoms[b.b];
  if (!A || !B) return;
  const axis = unit(sub(B.at, A.at));
  const mid = mul(add(A.at, B.at), 0.5);
  const n = Math.max(1, Math.min(3, Math.round(b.order)));
  const r = n === 1 ? b.radius : b.radius * 0.6;
  const side = n === 1 ? ([0, 0, 0] as Vec3) : bondPlane(scene, b, axis, links);
  const gap = r * 2.4;
  for (let k = 0; k < n; k++) {
    const off = mul(side, (k - (n - 1) / 2) * gap);
    const a = add(A.at, off), c = add(mid, off), z = add(B.at, off);
    tube(m, a, c, r, A.colour, segs);
    tube(m, c, z, r, B.colour, segs);
  }
}

export function sceneMesh(scene: Scene3d, detail: GlbOptions['detail'] = 'medium'): Mesh {
  const many = scene.atoms.length > 2000;
  const [rings, segs, tubeSegs] = DETAIL[many && detail !== 'low' ? 'low' : detail];
  const m = new Mesh();
  const links: number[][] = scene.atoms.map(() => []);
  for (const b of scene.bonds) {
    links[b.a]?.push(b.b);
    links[b.b]?.push(b.a);
  }
  for (const a of scene.atoms) if (a.radius > 0) sphere(m, a.at, a.radius, a.colour, rings, segs);
  for (const b of scene.bonds) if (b.radius > 0) bond(m, scene, { ...b, radius: Math.min(b.radius, BOND_GAP) }, links, tubeSegs);
  return m;
}

function bounds(pos: Float32Array): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = pos[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return { min, max };
}

const pad4 = (n: number): number => (n + 3) & ~3;

export function writeGlb(scene: Scene3d, opts: GlbOptions = {}): Uint8Array {
  const scale = opts.scale ?? 0.01;
  const m = sceneMesh(scene, opts.detail);
  const count = m.pos.length / 3;
  let cx = 0, cy = 0, cz = 0;
  for (const a of scene.atoms) { cx += a.at[0]; cy += a.at[1]; cz += a.at[2]; }
  const nA = Math.max(1, scene.atoms.length);
  cx /= nA; cy /= nA; cz /= nA;
  const pos = new Float32Array(m.pos.length);
  for (let i = 0; i < m.pos.length; i += 3) {
    pos[i] = (m.pos[i] - cx) * scale;
    pos[i + 1] = (m.pos[i + 1] - cy) * scale;
    pos[i + 2] = (m.pos[i + 2] - cz) * scale;
  }
  const nrm = new Float32Array(m.nrm);
  const col = new Float32Array(m.col.length);
  for (let i = 0; i < m.col.length; i++) col[i] = linear(m.col[i]);
  const idx = new Uint32Array(m.idx);

  const views = [pos, nrm, col, idx];
  const offsets: number[] = [];
  let total = 0;
  for (const v of views) { offsets.push(total); total = pad4(total + v.byteLength); }
  const bin = new Uint8Array(total);
  views.forEach((v, i) => bin.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), offsets[i]));

  const { min, max } = bounds(pos);
  const gltf = {
    asset: { version: '2.0', generator: opts.generator ?? 'FormChem' },
    scene: 0,
    scenes: [{ name: opts.name ?? 'Molecule', nodes: [0] }],
    nodes: [{ name: opts.name ?? 'Molecule', mesh: 0 }],
    meshes: [{ name: 'ball-and-stick', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    materials: [{ name: 'element-colours', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.55 } }],
    buffers: [{ byteLength: total }],
    bufferViews: [
      { buffer: 0, byteOffset: offsets[0], byteLength: pos.byteLength, target: ARRAY_BUFFER },
      { buffer: 0, byteOffset: offsets[1], byteLength: nrm.byteLength, target: ARRAY_BUFFER },
      { buffer: 0, byteOffset: offsets[2], byteLength: col.byteLength, target: ARRAY_BUFFER },
      { buffer: 0, byteOffset: offsets[3], byteLength: idx.byteLength, target: ELEMENT_ARRAY_BUFFER },
    ],
    accessors: [
      { bufferView: 0, componentType: FLOAT, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: FLOAT, count, type: 'VEC3' },
      { bufferView: 2, componentType: FLOAT, count, type: 'VEC3' },
      { bufferView: 3, componentType: UINT, count: idx.length, type: 'SCALAR' },
    ],
  };

  const text = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonLen = pad4(text.length);
  const out = new Uint8Array(12 + 8 + jsonLen + 8 + total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, out.length, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, JSON_CHUNK, true);
  out.set(text, 20);
  out.fill(0x20, 20 + text.length, 20 + jsonLen);
  const binAt = 20 + jsonLen;
  dv.setUint32(binAt, total, true);
  dv.setUint32(binAt + 4, BIN_CHUNK, true);
  out.set(bin, binAt + 8);
  return out;
}
