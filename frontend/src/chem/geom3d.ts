export type P3 = { x: number; y: number; z: number };
export type MeasureKind = 'distance' | 'angle' | 'dihedral';

const v = (a: P3, b: P3): [number, number, number] => [b.x - a.x, b.y - a.y, b.z - a.z];
const dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: number[]): number => Math.hypot(a[0], a[1], a[2]);
const DEG = 180 / Math.PI;

export const distance = (a: P3, b: P3): number => norm(v(a, b));

export function angle(a: P3, b: P3, c: P3): number {
  const u = v(b, a), w = v(b, c);
  const d = norm(u) * norm(w);
  return d > 0 ? Math.acos(Math.max(-1, Math.min(1, dot(u, w) / d))) * DEG : 0;
}

export function dihedral(a: P3, b: P3, c: P3, d: P3): number {
  const b1 = v(a, b), b2 = v(b, c), b3 = v(c, d);
  return Math.atan2(norm(b2) * dot(b1, cross(b2, b3)), dot(cross(b1, b2), cross(b2, b3))) * DEG;
}

export const MEASURE_ATOMS: Record<MeasureKind, number> = { distance: 2, angle: 3, dihedral: 4 };

export function kindFor(count: number): MeasureKind | null {
  return count === 2 ? 'distance' : count === 3 ? 'angle' : count === 4 ? 'dihedral' : null;
}

export function measure(points: P3[]): { kind: MeasureKind; value: number } | null {
  const kind = kindFor(points.length);
  if (!kind) return null;
  const [a, b, c, d] = points;
  const value = kind === 'distance' ? distance(a, b) : kind === 'angle' ? angle(a, b, c) : dihedral(a, b, c, d);
  return { kind, value };
}

export function formatMeasure(kind: MeasureKind, value: number): string {
  return kind === 'distance' ? `${value.toFixed(3)} Å` : `${value.toFixed(1)}°`;
}

export function centroid(points: P3[]): P3 {
  const n = Math.max(1, points.length);
  let x = 0, y = 0, z = 0;
  for (const p of points) { x += p.x; y += p.y; z += p.z; }
  return { x: x / n, y: y / n, z: z / n };
}
