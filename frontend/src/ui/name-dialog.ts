import type { EngineDocumentClient } from '../engine/client';
import { resolveStyle, type Fragment } from '../engine/model';
import { namesApi, type NameConfidence, type StructureFromName } from '../engine/names-api';
import { session } from '../engine/session';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, escapeHtml, patchList, pendingClass, q, setAttr, setClass, setDisabled, setHidden, setHtml, setStyleVar, setText, setTitle } from './dom';
import { placeTemplateOps, type TemplateHooks } from './template-dialog';
import { templateThumb, thumbBounds } from './template-thumb';
import { toast } from './toast';

const DEBOUNCE_MS = 220;
const PX_PER_POINT = 2.6;
const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

const METHODS: Record<string, string> = {
  dictionary: 'Dictionary',
  'systematic parser': 'Systematic parser',
  'rule-based namer, round-trip checked': 'Rule-based namer, round-trip checked',
};

export function confidenceLabel(c: NameConfidence): string {
  if (c === 'high') return t('High confidence');
  if (c === 'medium') return t('Medium confidence');
  if (c === 'low') return t('Low confidence');
  return t('Not read');
}

export function methodLabel(method: string): string {
  return t(METHODS[method] ?? method);
}

export function engineLabel(r: { engine: string; version: string }): string {
  const who = r.engine === 'formchem' ? t('FormChem names') : r.engine;
  return [who, r.version].filter(Boolean).join(' ');
}

function bondLength(): number | undefined {
  return session.active ? resolveStyle(session.active.doc).bond_length : undefined;
}

export function resolveName(name: string, signal?: AbortSignal): Promise<StructureFromName> {
  return namesApi.toStructure(name, { bondLength: bondLength() }, signal);
}

export async function insertStructureFromName(found: StructureFromName, hooks: TemplateHooks = {}, fromAgent = false): Promise<string | undefined> {
  const refuse = (text: string): undefined => {
    toast(text, 'error');
    if (fromAgent) throw new Error(text);
    return undefined;
  };
  if (!found.fragment) return refuse(`${t('Could not read the name')}: ${t(found.error?.text ?? 'it holds no structure')}`);
  const had = session.active;
  let created = '';
  const c: EngineDocumentClient | null = had ?? await session.create(hooks.createOptions?.() ?? {}).catch((e: unknown) => { created = errText(e); return null; });
  if (!c) return refuse(`${t('Could not create a drawing')}: ${created}`);
  let frag: Fragment = found.fragment;
  const length = resolveStyle(c.doc).bond_length;
  if (!had && Math.abs(length - 14.4) > 1e-6) {
    try {
      const again = await namesApi.toStructure(found.name, { bondLength: length });
      if (again.fragment) frag = again.fragment;
    } catch { void 0; }
  }
  const xs = Object.values(frag.atoms).map((a) => a.x), ys = Object.values(frag.atoms).map((a) => a.y);
  const bounds = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  const placed = placeTemplateOps(c, { id: frag.id, name: found.name, objects: [frag], order: [frag.id], bounds }, hooks.placement?.(c) ?? null);
  if (!placed) return refuse(t('The drawing has no page to insert into.'));
  let errors: string[] = [];
  const off = c.on((e) => { if (e.type === 'rejected') errors = e.errors; });
  const tx = c.commit(`${t('Insert Structure from Name')}: ${found.name}`, placed.ops);
  off();
  if (!tx) return refuse(`${t('Could not insert the structure')}: ${errors[0] ?? ''}`);
  hooks.inserted?.(c, placed.fragments);
  const how = `${found.method}, ${found.confidence} confidence, ${found.engine} ${found.version}`;
  return `Inserted "${found.name}" as ${found.smiles ?? frag.id} (${how}) into "${c.title || 'Untitled'}" (${c.id}) as one undo step`;
}

export async function insertName(name: string, hooks: TemplateHooks = {}, fromAgent = false): Promise<string | undefined> {
  const text = name.trim();
  let found: StructureFromName;
  try {
    found = await resolveName(text);
  } catch (e) {
    const msg = `${t('Could not read the name')}: ${errText(e)}`;
    toast(msg, 'error');
    if (fromAgent) throw new Error(msg);
    return undefined;
  }
  return insertStructureFromName(found, hooks, fromAgent);
}

class NameDialog extends Dialog {
  private readonly input = el<HTMLInputElement>('<input class="fc-input fc-nd-input" type="text" spellcheck="false" autocomplete="off" translate="no">');
  private readonly preview = el('<div class="fc-nd-preview" aria-live="polite"><div class="fc-nd-thumb"></div><p class="fc-nd-empty"></p></div>');
  private readonly meta = el('<div class="fc-nd-meta"><span class="fc-nd-chip"></span><span class="fc-nd-method"></span><span class="fc-nd-formula" translate="no"></span></div>');
  private readonly where = el('<p class="fc-nd-where" translate="no" hidden></p>');
  private readonly notes = el('<ul class="fc-nd-notes" hidden></ul>');
  private readonly insertBtn: HTMLButtonElement;
  private hooks: TemplateHooks = {};
  private found: StructureFromName | null = null;
  private timer = 0;
  private ctrl: AbortController | null = null;
  private running: Promise<void> | null = null;
  private settle: (() => void) | null = null;
  private ticket = 0;
  private busy = false;

  constructor() {
    super(t('Structure from Name'), 520);
    setClass(this.frame, 'fc-nd-dialog', true);
    setAttr(this.input, 'placeholder', t('A name, such as aspirin or 2-methylpropan-1-ol'));
    setAttr(this.input, 'aria-label', t('Chemical name'));
    const row = this.field(t('Name'), this.input);
    setClass(row, 'is-stack', true);
    const info = el('<div class="fc-nd-info"></div>');
    info.append(this.where, this.notes);
    this.body.append(this.preview, this.meta, info);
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

  show(hooks: TemplateHooks, text?: string, known?: StructureFromName): void {
    this.hooks = hooks;
    if (typeof text === 'string') this.input.value = text;
    this.open(this.input);
    this.input.select();
    if (known && known.name === this.input.value.trim()) {
      this.ticket++;
      this.found = known;
      this.paint();
    } else {
      this.schedule(0);
    }
  }

  private schedule(delay = DEBOUNCE_MS): void {
    window.clearTimeout(this.timer);
    const name = this.input.value.trim();
    if (!name) {
      this.ticket++;
      this.ctrl?.abort();
      this.found = null;
      this.paint();
      return;
    }
    this.timer = window.setTimeout(() => { this.running = this.lookup(name); }, delay);
  }

  private async lookup(name: string): Promise<void> {
    this.ctrl?.abort();
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    const mine = ++this.ticket;
    this.settle ??= pendingClass(this.preview, 200, 250);
    try {
      const found = await resolveName(name, ctrl.signal);
      if (mine !== this.ticket) return;
      this.found = found;
    } catch (e) {
      if (mine !== this.ticket || ctrl.signal.aborted) return;
      this.found = { name, smiles: null, inchikey: null, confidence: 'none', method: '', engine: '', version: '', warnings: [], error: { text: errText(e) }, fragment: null, formula: null };
    } finally {
      if (mine === this.ticket) { this.settle?.(); this.settle = null; }
    }
    this.paint();
  }

  private paint(): void {
    const f = this.found;
    const thumb = q(this.preview, '.fc-nd-thumb');
    const empty = q(this.preview, '.fc-nd-empty');
    const svg = f?.fragment ? templateThumb([f.fragment], [f.fragment.id]) : '';
    const b = f?.fragment ? thumbBounds([f.fragment]) : null;
    if (b) setStyleVar(thumb, '--fc-nd-side', `${Math.round((Math.max(b.w, b.h, 24) + 16) * PX_PER_POINT)}px`);
    setHtml(thumb, svg, svg ? `n:${f?.inchikey ?? ''}:${f?.name ?? ''}` : 'blank');
    setHidden(thumb, !svg);
    setText(empty, !this.input.value.trim() ? t('Type a name to see its structure.') : f?.error ? t('No structure for this name') : '');
    setHidden(empty, !!svg);
    const chip = q(this.meta, '.fc-nd-chip');
    setText(chip, f ? confidenceLabel(f.confidence) : '');
    for (const c of ['high', 'medium', 'low', 'none'] as const) setClass(chip, `is-${c}`, f?.confidence === c);
    setText(q(this.meta, '.fc-nd-method'), f?.method ? `${methodLabel(f.method)} · ${engineLabel(f)}` : '');
    setText(q(this.meta, '.fc-nd-formula'), f?.formula ?? '');
    setClass(this.meta, 'is-empty', !f);
    const pos = f?.error?.position;
    if (f?.error && typeof pos === 'number' && pos >= 0) {
      const shown = this.input.value.trim();
      setHtml(this.where, `${escapeHtml(shown.slice(0, pos))}<mark>${escapeHtml(shown.slice(pos)) || '&nbsp;'}</mark>`, `w:${pos}:${shown}`);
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
    setDisabled(this.insertBtn, !f?.fragment || this.busy);
    setTitle(this.insertBtn, f?.smiles ?? '');
  }

  private async commit(): Promise<void> {
    if (this.busy) return;
    window.clearTimeout(this.timer);
    const name = this.input.value.trim();
    if (!name) return;
    if (!this.found || this.found.name !== name) {
      this.running = this.lookup(name);
    }
    await this.running;
    const f = this.found;
    if (!f?.fragment) { this.input.focus(); return; }
    this.busy = true;
    this.paint();
    try {
      const done = await insertStructureFromName(f, this.hooks);
      if (done) this.close();
    } finally {
      this.busy = false;
      this.paint();
    }
  }
}

let dialog: NameDialog | null = null;

export function nameDialog(hooks: TemplateHooks = {}, text?: string, known?: StructureFromName): void {
  dialog ??= new NameDialog();
  dialog.show(hooks, text, known);
}

export async function offerName(text: string, hooks: TemplateHooks = {}): Promise<boolean> {
  const name = text.trim();
  if (!name || name.length > 300 || name.includes('\n')) return false;
  let found: StructureFromName;
  try {
    found = await resolveName(name);
  } catch {
    return false;
  }
  if (!found.fragment) return false;
  nameDialog(hooks, name, found);
  return true;
}
