import { t } from '../i18n';
import { overlayRoot } from './dom';
import { Scene3dViewer } from './view3d-viewer';

export type Stereo = 'none' | 'cross' | 'parallel';
export interface RenderAsk { width: number; height: number; transparent: boolean; stereo: Stereo; separation: number }

export const RENDER_MIN = 64;
export const RENDER_MAX = 8192;
export const STEREO_DEGREES = 5;
const GAP_FRACTION = 0.02;

function glLimit(): number {
  try {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2') ?? c.getContext('webgl');
    if (!g) return 0;
    const dims = g.getParameter(g.MAX_VIEWPORT_DIMS) as Int32Array;
    const rb = g.getParameter(g.MAX_RENDERBUFFER_SIZE) as number;
    g.getExtension('WEBGL_lose_context')?.loseContext();
    return Math.min(dims[0], dims[1], rb);
  } catch {
    return 0;
  }
}

async function decode(uri: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = uri;
  await img.decode();
  return img;
}

function toBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error(t('PNG encoding failed')))), 'image/png'));
}

async function shot(from: Scene3dViewer, w: number, h: number, transparent: boolean, turn: number): Promise<HTMLImageElement> {
  const dpr = window.devicePixelRatio || 1;
  const host = document.createElement('div');
  host.className = 'fc-v3d-offscreen';
  host.style.width = `${w / dpr}px`;
  host.style.height = `${h / dpr}px`;
  overlayRoot().appendChild(host);
  const clone = new Scene3dViewer(host, from.lib, { pick: () => undefined, view: () => undefined });
  try {
    const src = from.source;
    if (!src) throw new Error(t('Nothing to export: the 3D view is empty.'));
    clone.setBackground(from.background);
    clone.load(src, from.displayStyle, from.loadOptions);
    if (from.frameIndex) await clone.setFrame(from.frameIndex);
    clone.copyState(from.state());
    const surf = from.surfaceNow;
    if (surf.spec) await clone.setSurface(surf.spec, surf.charges);
    clone.setCamera(from.camera());
    if (turn) clone.turn(turn, 'y');
    return await decode(clone.png(transparent));
  } finally {
    clone.dispose();
    host.remove();
  }
}

export async function renderPng(from: Scene3dViewer, ask: RenderAsk): Promise<{ blob: Blob; width: number; height: number }> {
  const limit = glLimit() || RENDER_MAX;
  const pair = ask.stereo !== 'none';
  const gap = pair ? Math.round(ask.width * GAP_FRACTION) : 0;
  const each = pair ? Math.floor((ask.width - gap) / 2) : ask.width;
  if (each > limit || ask.height > limit) throw new Error(t(`This graphics card renders at most ${limit} pixels a side; choose a smaller size.`));
  const out = document.createElement('canvas');
  out.width = ask.width;
  out.height = ask.height;
  const g = out.getContext('2d');
  if (!g) throw new Error(t('PNG encoding failed'));
  if (!ask.transparent) { g.fillStyle = from.background; g.fillRect(0, 0, out.width, out.height); }
  if (!pair) {
    g.drawImage(await shot(from, each, ask.height, ask.transparent, 0), 0, 0, each, ask.height);
  } else {
    const half = ask.separation / 2;
    const left = await shot(from, each, ask.height, ask.transparent, ask.stereo === 'parallel' ? -half : half);
    const right = await shot(from, each, ask.height, ask.transparent, ask.stereo === 'parallel' ? half : -half);
    g.drawImage(left, 0, 0, each, ask.height);
    g.drawImage(right, each + gap, 0, each, ask.height);
  }
  return { blob: await toBlob(out), width: out.width, height: out.height };
}
