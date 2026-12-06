export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

const MONO_LEVEL = 128;
const STRIP_BYTES = 65536;
const LZW_CLEAR = 256;
const LZW_END = 257;
const LZW_LIMIT = 4093;

const CRC_TABLE = ((): Uint32Array => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export function monoRows(px: Pixels): { rows: Uint8Array; rowBytes: number } {
  const { data, width, height } = px;
  const rowBytes = (width + 7) >> 3;
  const rows = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = data[i + 3] / 255;
      const lum = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) * a + 255 * (1 - a);
      if (lum < MONO_LEVEL) rows[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { rows, rowBytes };
}

export function thresholdInPlace(px: Pixels): void {
  const d = px.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) * a + 255 * (1 - a);
    const v = lum < MONO_LEVEL ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
}

class BitWriter {
  private buf: Uint8Array;
  private len = 0;
  private acc = 0;
  private bits = 0;
  constructor(size: number) { this.buf = new Uint8Array(Math.max(64, size)); }
  put(code: number, width: number): void {
    this.acc = (this.acc << width) | code;
    this.bits += width;
    while (this.bits >= 8) {
      this.bits -= 8;
      this.byte((this.acc >>> this.bits) & 0xff);
    }
    this.acc &= (1 << this.bits) - 1;
  }
  private byte(b: number): void {
    if (this.len === this.buf.length) {
      const next = new Uint8Array(this.buf.length * 2);
      next.set(this.buf);
      this.buf = next;
    }
    this.buf[this.len++] = b;
  }
  done(): Uint8Array {
    if (this.bits > 0) this.byte((this.acc << (8 - this.bits)) & 0xff);
    return this.buf.subarray(0, this.len);
  }
}

export function lzw(input: Uint8Array): Uint8Array {
  const out = new BitWriter(input.length >> 1);
  const codes = new Int16Array(4096 * 256);
  const stamp = new Uint16Array(4096 * 256);
  let gen = 1;
  let next = 258;
  let width = 9;
  out.put(LZW_CLEAR, width);
  if (!input.length) { out.put(LZW_END, width); return out.done(); }
  let prefix = input[0];
  for (let i = 1; i < input.length; i++) {
    const c = input[i];
    const key = prefix * 256 + c;
    if (stamp[key] === gen) { prefix = codes[key]; continue; }
    out.put(prefix, width);
    stamp[key] = gen;
    codes[key] = next++;
    if (next >= 1 << width && width < 12) width++;
    if (next >= LZW_LIMIT) {
      out.put(LZW_CLEAR, width);
      gen++;
      if (gen === 0xffff) { stamp.fill(0); gen = 1; }
      next = 258;
      width = 9;
    }
    prefix = c;
  }
  out.put(prefix, width);
  next++;
  if (next >= 1 << width && width < 12) width++;
  out.put(LZW_END, width);
  return out.done();
}

interface Tag { id: number; type: 3 | 4 | 5 | 2; values: number[] | string }

export function encodeTiff(px: Pixels, dpi: number, mono: boolean, alpha: boolean): Uint8Array {
  const { width, height, data } = px;
  let raw: Uint8Array;
  let rowBytes: number;
  let samples: number;
  if (mono) {
    const m = monoRows(px);
    raw = m.rows;
    rowBytes = m.rowBytes;
    samples = 1;
  } else {
    samples = alpha ? 4 : 3;
    rowBytes = width * samples;
    raw = new Uint8Array(rowBytes * height);
    for (let p = 0, o = 0; p < data.length; p += 4) {
      raw[o++] = data[p]; raw[o++] = data[p + 1]; raw[o++] = data[p + 2];
      if (alpha) raw[o++] = data[p + 3];
    }
  }
  const rowsPerStrip = Math.max(1, Math.floor(STRIP_BYTES / rowBytes));
  const strips: Uint8Array[] = [];
  for (let y = 0; y < height; y += rowsPerStrip) strips.push(lzw(raw.subarray(y * rowBytes, Math.min(height, y + rowsPerStrip) * rowBytes)));
  const software = 'FormChem\0';
  const tags: Tag[] = [
    { id: 256, type: 4, values: [width] },
    { id: 257, type: 4, values: [height] },
    { id: 258, type: 3, values: mono ? [1] : Array(samples).fill(8) },
    { id: 259, type: 3, values: [5] },
    { id: 262, type: 3, values: [mono ? 0 : 2] },
    { id: 273, type: 4, values: strips.map(() => 0) },
    { id: 277, type: 3, values: [samples] },
    { id: 278, type: 4, values: [rowsPerStrip] },
    { id: 279, type: 4, values: strips.map((s) => s.length) },
    { id: 282, type: 5, values: [Math.round(dpi), 1] },
    { id: 283, type: 5, values: [Math.round(dpi), 1] },
    { id: 284, type: 3, values: [1] },
    { id: 296, type: 3, values: [2] },
    { id: 305, type: 2, values: software },
  ];
  if (!mono && alpha) tags.push({ id: 338, type: 3, values: [2] });
  tags.sort((a, b) => a.id - b.id);
  const size = (t: Tag): number => (t.type === 2 ? (t.values as string).length : t.type === 3 ? 2 * (t.values as number[]).length : t.type === 4 ? 4 * (t.values as number[]).length : 8 * ((t.values as number[]).length / 2));
  const ifdAt = 8;
  const ifdSize = 2 + tags.length * 12 + 4;
  let extraAt = ifdAt + ifdSize;
  const extraOf = new Map<number, number>();
  for (const t of tags) if (size(t) > 4) { extraOf.set(t.id, extraAt); extraAt += size(t) + (size(t) & 1); }
  let dataAt = extraAt;
  const offsets = strips.map((s) => { const at = dataAt; dataAt += s.length; return at; });
  (tags.find((t) => t.id === 273)!.values as number[]).splice(0, offsets.length, ...offsets);
  const head = new Uint8Array(extraAt);
  const v = new DataView(head.buffer);
  head.set([0x49, 0x49, 42, 0], 0);
  v.setUint32(4, ifdAt, true);
  v.setUint16(ifdAt, tags.length, true);
  const write = (at: number, t: Tag): void => {
    if (t.type === 2) { for (let i = 0; i < (t.values as string).length; i++) head[at + i] = (t.values as string).charCodeAt(i); return; }
    const vals = t.values as number[];
    for (let i = 0; i < vals.length; i++) {
      if (t.type === 3) v.setUint16(at + 2 * i, vals[i], true);
      else v.setUint32(at + 4 * i, vals[i], true);
    }
  };
  tags.forEach((t, i) => {
    const at = ifdAt + 2 + i * 12;
    const n = t.type === 2 ? (t.values as string).length : t.type === 5 ? (t.values as number[]).length / 2 : (t.values as number[]).length;
    v.setUint16(at, t.id, true);
    v.setUint16(at + 2, t.type, true);
    v.setUint32(at + 4, n, true);
    const far = extraOf.get(t.id);
    if (far !== undefined) { v.setUint32(at + 8, far, true); write(far, t); } else write(at + 8, t);
  });
  v.setUint32(ifdAt + 2 + tags.length * 12, 0, true);
  return concat([head, ...strips]);
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

async function zlib(data: Uint8Array): Promise<Uint8Array> {
  const Stream = (globalThis as { CompressionStream?: new (f: string) => GenericTransformStream }).CompressionStream;
  if (!Stream) throw new Error('this window cannot compress a one-bit PNG');
  const piped = new Blob([data as BlobPart]).stream().pipeThrough(new Stream('deflate') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

export async function encodeMonoPng(px: Pixels): Promise<Uint8Array> {
  const { rows, rowBytes } = monoRows(px);
  const filtered = new Uint8Array((rowBytes + 1) * px.height);
  for (let y = 0; y < px.height; y++) {
    const src = rows.subarray(y * rowBytes, (y + 1) * rowBytes);
    const at = y * (rowBytes + 1) + 1;
    for (let i = 0; i < rowBytes; i++) filtered[at + i] = ~src[i] & 0xff;
  }
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, px.width);
  v.setUint32(4, px.height);
  ihdr[8] = 1;
  ihdr[9] = 0;
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', await zlib(filtered)), pngChunk('IEND', new Uint8Array(0))]);
}

export function jpegWithDensity(jpeg: Uint8Array, dpi: number): Uint8Array {
  const d = Math.max(1, Math.min(65535, Math.round(dpi)));
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
  const isJfif = jpeg[2] === 0xff && jpeg[3] === 0xe0 && String.fromCharCode(...jpeg.subarray(6, 10)) === 'JFIF' && jpeg[10] === 0;
  if (isJfif) {
    const out = jpeg.slice();
    const v = new DataView(out.buffer);
    out[13] = 1;
    v.setUint16(14, d);
    v.setUint16(16, d);
    return out;
  }
  const app0 = new Uint8Array([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, d >> 8, d & 0xff, d >> 8, d & 0xff, 0, 0]);
  return concat([jpeg.subarray(0, 2), app0, jpeg.subarray(2)]);
}
