import type { EngineDocumentClient } from '../engine/client';
import { resolveStyle, type Expansion, type Fragment, type Id } from '../engine/model';
import { session } from '../engine/session';
import { t } from '../i18n';
import { post } from '../io/api';
import { Dialog } from './dialogs';
import { el, escapeHtml, patchList, pendingClass, q, setAttr, setClass, setDisabled, setHidden, setHtml, setStyleVar, setText, setTitle } from './dom';
import { placeTemplateOps, type TemplateHooks } from './template-dialog';
import { templateThumb, thumbBounds } from './template-thumb';
import { toast } from './toast';

const DEBOUNCE_MS = 260;
const PX_PER_POINT = 2.6;
const EXAMPLE = 'PEPTIDE1{C.Y.I.Q.N.C.P.L.G.[am]}$PEPTIDE1,PEPTIDE1,1:R3-6:R3$$$V2.0';
const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

export interface HelmNote { code?: string; text: string; position?: number }

export interface HelmMethod { reader: string; monomers: string; chemistry: string; mass: string; layout: string }

export interface HelmPolymer { id: string; type: string; monomers: number }

export interface HelmRead {
  ok: boolean;
  helm: string;
  method: HelmMethod | null;
  warnings: HelmNote[];
  error: HelmNote | null;
  smiles?: string;
  inchikey?: string | null;
  formula?: string;
  average_mass?: number;
  exact_mass?: number;
  polymers?: HelmPolymer[];
  connections?: number;
  heavy_atoms?: number;
  layout?: string;
  molfile?: string;
  fragment?: Fragment | null;
}

export interface HelmOfStructure {
  ok: boolean;
  helm: string | null;
  method: HelmMethod | null;
  warnings: HelmNote[];
  reason?: string | null;
  inchikey?: string | null;
  formula?: string;
}

export interface HelmStructureSource { fragment?: Fragment; expansions?: Record<Id, Expansion>; smiles?: string; molfile?: string }

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

function notes(v: unknown): HelmNote[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isRec).filter((n) => typeof n.text === 'string').map((n) => ({
    text: n.text as string,
    ...(typeof n.code === 'string' ? { code: n.code } : {}),
    ...(typeof n.position === 'number' ? { position: n.position } : {}),
  }));
}

function method(v: unknown): HelmMethod | null {
  if (!isRec(v)) return null;
  const s = (k: string): string => (typeof v[k] === 'string' ? (v[k] as string) : '');
  return { reader: s('reader'), monomers: s('monomers'), chemistry: s('chemistry'), mass: s('mass'), layout: s('layout') };
}

function readOf(raw: unknown, text: string): HelmRead {
  const r = isRec(raw) ? raw : {};
  const num = (k: string): number | undefined => (typeof r[k] === 'number' ? (r[k] as number) : undefined);
  const str = (k: string): string | undefined => (typeof r[k] === 'string' ? (r[k] as string) : undefined);
  const frag = isRec(r.fragment) && isRec(r.fragment.atoms) ? (r.fragment as unknown as Fragment) : null;
  return {
    ok: r.ok === true,
    helm: str('helm') ?? text,
    method: method(r.method),
    warnings: notes(r.warnings),
    error: notes(isRec(r.error) ? [r.error] : [])[0] ?? null,
    smiles: str('smiles'),
    inchikey: str('inchikey') ?? null,
    formula: str('formula'),
    average_mass: num('average_mass'),
    exact_mass: num('exact_mass'),
    polymers: Array.isArray(r.polymers) ? (r.polymers.filter(isRec) as unknown as HelmPolymer[]) : [],
    connections: num('connections'),
    heavy_atoms: num('heavy_atoms'),
    layout: str('layout'),
    molfile: str('molfile'),
    fragment: frag,
  };
}

export const helmApi = {
  async parse(text: string, opts: { bondLength?: number; draw?: boolean } = {}, signal?: AbortSignal): Promise<HelmRead> {
    const body: Rec = { helm: text, draw: opts.draw !== false };
    if (opts.bondLength) body.bond_length = opts.bondLength;
    return readOf(await post<unknown>('/api/helm/parse', body, signal), text);
  },
  async fromStructure(src: HelmStructureSource, signal?: AbortSignal): Promise<HelmOfStructure> {
    const r = await post<unknown>('/api/helm/from-structure', src, signal);
    const o = isRec(r) ? r : {};
    return {
      ok: o.ok === true,
      helm: typeof o.helm === 'string' ? o.helm : null,
      method: method(o.method),
      warnings: notes(o.warnings),
      reason: typeof o.reason === 'string' ? o.reason : null,
      inchikey: typeof o.inchikey === 'string' ? o.inchikey : null,
      formula: typeof o.formula === 'string' ? o.formula : undefined,
    };
  },
};

function bondLength(): number | undefined {
  return session.active ? resolveStyle(session.active.doc).bond_length : undefined;
}

export function monomerCount(r: HelmRead): number {
  return (r.polymers ?? []).reduce((n, p) => n + (Number(p.monomers) || 0), 0);
}

export function massLine(r: HelmRead): string {
  if (typeof r.average_mass !== 'number' || typeof r.exact_mass !== 'number') return '';
  const avg = r.average_mass.toFixed(2), mono = r.exact_mass.toFixed(4);
  return t(`Average mass ${avg}, monoisotopic mass ${mono}`);
}

function shortName(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length <= 80 ? one : `${one.slice(0, 77)}...`;
}

export async function insertHelmRead(found: HelmRead, hooks: TemplateHooks = {}, fromAgent = false): Promise<string | undefined> {
  const refuse = (text: string): undefined => {
    toast(text, 'error');
    if (fromAgent) throw new Error(text);
    return undefined;
  };
  if (!found.ok || !found.fragment) return refuse(`${t('Could not read the HELM')}: ${t(found.error?.text ?? 'it holds no structure')}`);
  const had = session.active;
  let created = '';
  const c: EngineDocumentClient | null = had ?? await session.create(hooks.createOptions?.() ?? {}).catch((e: unknown) => { created = errText(e); return null; });
  if (!c) return refuse(`${t('Could not create a drawing')}: ${created}`);
  let frag: Fragment = found.fragment;
  const length = resolveStyle(c.doc).bond_length;
  if (!had && Math.abs(length - 14.4) > 1e-6) {
    try {
      const again = await helmApi.parse(found.helm, { bondLength: length });
      if (again.fragment) frag = again.fragment;
    } catch { void 0; }
  }
  const name = shortName(found.helm);
  frag = { ...frag, name };
  const xs = Object.values(frag.atoms).map((a) => a.x), ys = Object.values(frag.atoms).map((a) => a.y);
  const bounds = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  const placed = placeTemplateOps(c, { id: frag.id, name, objects: [frag], order: [frag.id], bounds }, hooks.placement?.(c) ?? null);
  if (!placed) return refuse(t('The drawing has no page to insert into.'));
  let errors: string[] = [];
  const off = c.on((e) => { if (e.type === 'rejected') errors = e.errors; });
  const tx = c.commit(t('Insert Biopolymer from HELM'), placed.ops);
  off();
  if (!tx) return refuse(`${t('Could not insert the structure')}: ${errors[0] ?? ''}`);
  hooks.inserted?.(c, placed.fragments);
  const m = found.method;
  const how = m ? `${m.reader}, ${m.monomers}; masses: ${m.mass}` : 'FormChem HELM';
  return `Inserted ${found.formula ?? ''} (average mass ${found.average_mass ?? '?'}, monoisotopic ${found.exact_mass ?? '?'}; ${how}) from HELM into "${c.title || 'Untitled'}" (${c.id}) as one undo step`;
}

export async function insertHelm(text: string, hooks: TemplateHooks = {}, fromAgent = false): Promise<string | undefined> {
  let found: HelmRead;
  try {
    found = await helmApi.parse(text.trim(), { bondLength: bondLength() });
  } catch (e) {
    const msg = `${t('Could not read the HELM')}: ${errText(e)}`;
    toast(msg, 'error');
    if (fromAgent) throw new Error(msg);
    return undefined;
  }
  if (!found.ok && fromAgent && found.error) {
    const at = typeof found.error.position === 'number' ? found.error.position + 1 : 0;
    const msg = `Could not read the HELM at character ${at}: ${found.error.text}`;
    toast(t(`Could not read the HELM at character ${at}`), 'error');
    throw new Error(msg);
  }
  return insertHelmRead(found, hooks, fromAgent);
}

class HelmDialog extends Dialog {
  private readonly input = el<HTMLInputElement>('<input class="fc-input fc-nd-input" type="text" spellcheck="false" autocomplete="off" translate="no">');
  private readonly preview = el('<div class="fc-nd-preview" aria-live="polite"><div class="fc-nd-thumb"></div><p class="fc-nd-empty"></p></div>');
  private readonly meta = el('<div class="fc-nd-meta"><span class="fc-nd-chip"></span><span class="fc-nd-method"></span><span class="fc-nd-formula" translate="no"></span></div>');
  private readonly masses = el('<div class="fc-nd-meta"><span class="fc-nd-method fc-hd-mass"></span></div>');
  private readonly where = el('<p class="fc-nd-where" translate="no" hidden></p>');
  private readonly notes = el('<ul class="fc-nd-notes" hidden></ul>');
  private readonly insertBtn: HTMLButtonElement;
  private hooks: TemplateHooks = {};
  private found: HelmRead | null = null;
  private timer = 0;
  private ctrl: AbortController | null = null;
  private running: Promise<void> | null = null;
  private settle: (() => void) | null = null;
  private ticket = 0;
  private busy = false;

  constructor() {
    super(t('Biopolymer from HELM'), 560);
    setClass(this.frame, 'fc-nd-dialog', true);
    setAttr(this.input, 'placeholder', EXAMPLE);
    setAttr(this.input, 'aria-label', t('HELM notation'));
    const row = this.field(t('HELM'), this.input);
    setClass(row, 'is-stack', true);
    const info = el('<div class="fc-nd-info"></div>');
    info.append(this.where, this.notes);
    this.body.append(this.preview, this.meta, this.masses, info);
    this.button(t('Cancel'), 'ghost', () => this.close());
    this.insertBtn = this.button(t('Insert'), 'primary', () => void this.commit());
    this.input.addEventListener('input', () => this.schedule());
    this.input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      void this.commit();
    });
    this.onClose = () => { window.clearTimeout(this.timer); this.ctrl?.abort(); };
    this.paint();
  }

  show(hooks: TemplateHooks, text?: string): void {
    this.hooks = hooks;
    if (typeof text === 'string') this.input.value = text;
    this.open(this.input);
    this.input.select();
    this.schedule(0);
  }

  private schedule(delay = DEBOUNCE_MS): void {
    window.clearTimeout(this.timer);
    const text = this.input.value;
    if (!text.trim()) {
      this.ticket++;
      this.ctrl?.abort();
      this.found = null;
      this.paint();
      return;
    }
    this.timer = window.setTimeout(() => { this.running = this.lookup(text); }, delay);
  }

  private async lookup(text: string): Promise<void> {
    this.ctrl?.abort();
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    const mine = ++this.ticket;
    this.settle ??= pendingClass(this.preview, 200, 250);
    try {
      const found = await helmApi.parse(text, { bondLength: bondLength() }, ctrl.signal);
      if (mine !== this.ticket) return;
      this.found = found;
    } catch (e) {
      if (mine !== this.ticket || ctrl.signal.aborted) return;
      this.found = { ok: false, helm: text, method: null, warnings: [], error: { text: errText(e) }, fragment: null };
    } finally {
      if (mine === this.ticket) { this.settle?.(); this.settle = null; }
    }
    this.paint();
  }

  private paint(): void {
    const f = this.found;
    const raw = this.input.value;
    const thumb = q(this.preview, '.fc-nd-thumb');
    const empty = q(this.preview, '.fc-nd-empty');
    const frag = f?.ok ? f.fragment ?? null : null;
    const svg = frag ? templateThumb([frag], [frag.id]) : '';
    const b = frag ? thumbBounds([frag]) : null;
    if (b) setStyleVar(thumb, '--fc-nd-side', `${Math.round((Math.max(b.w, b.h, 24) + 16) * PX_PER_POINT)}px`);
    setHtml(thumb, svg, svg ? `h:${f?.inchikey ?? ''}:${f?.helm ?? ''}` : 'blank');
    setHidden(thumb, !svg);
    setText(empty, !raw.trim() ? t('Type HELM, such as PEPTIDE1{A.G.C}$$$$V2.0, to see its structure.') : f && !f.ok ? t('This HELM does not give a structure yet.') : '');
    setHidden(empty, !!svg);
    const chip = q(this.meta, '.fc-nd-chip');
    const count = f?.ok ? monomerCount(f) : 0;
    const chains = f?.ok ? (f.polymers ?? []).length : 0;
    const sized = chains === 1 ? t(`${count} monomers in one polymer`) : t(`${count} monomers in ${chains} polymers`);
    setText(chip, f?.ok ? sized : f ? t('Not valid HELM') : '');
    setClass(chip, 'is-high', !!f?.ok);
    setClass(chip, 'is-none', !!f && !f.ok);
    const m = f?.method;
    setText(q(this.meta, '.fc-nd-method'), m && f?.ok ? `${m.reader} · ${m.monomers}` : '');
    setText(q(this.meta, '.fc-nd-formula'), f?.ok ? f.formula ?? '' : '');
    setClass(this.meta, 'is-empty', !f);
    const mass = q(this.masses, '.fc-hd-mass');
    setText(mass, f?.ok ? massLine(f) : '');
    setTitle(mass, f?.ok && m ? t(`Computed by ${m.reader} with ${m.mass}`) : '');
    setClass(this.masses, 'is-empty', !f?.ok);
    const pos = f?.error?.position;
    if (f?.error && typeof pos === 'number' && pos >= 0) {
      setHtml(this.where, `${escapeHtml(raw.slice(0, pos))}<mark>${escapeHtml(raw.slice(pos)) || '&nbsp;'}</mark>`, `w:${pos}:${raw}`);
      setHidden(this.where, false);
    } else {
      setHidden(this.where, true);
    }
    const texts = [...(f?.error ? [f.error.text] : []), ...(f?.warnings.map((w) => w.text) ?? [])];
    patchList(this.notes, [...new Set(texts)], {
      key: (s) => s,
      create: (s) => { const li = document.createElement('li'); li.className = 'fc-nd-note'; setText(li, t(s)); return li; },
      update: () => undefined,
    });
    setClass(this.notes, 'is-error', !!f?.error);
    setHidden(this.notes, !texts.length);
    setDisabled(this.insertBtn, !frag || this.busy);
    setTitle(this.insertBtn, f?.ok ? f.smiles ?? '' : '');
  }

  private async commit(): Promise<void> {
    if (this.busy) return;
    window.clearTimeout(this.timer);
    const text = this.input.value;
    if (!text.trim()) return;
    if (!this.found || this.found.helm !== text) this.running = this.lookup(text);
    await this.running;
    const f = this.found;
    if (!f?.ok || !f.fragment) { this.input.focus(); return; }
    this.busy = true;
    this.paint();
    try {
      const done = await insertHelmRead(f, this.hooks);
      if (done) this.close();
    } finally {
      this.busy = false;
      this.paint();
    }
  }
}

let dialog: HelmDialog | null = null;

export function helmDialog(hooks: TemplateHooks = {}, text?: string): void {
  dialog ??= new HelmDialog();
  dialog.show(hooks, text);
}
