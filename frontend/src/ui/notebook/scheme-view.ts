import { pictureSvg } from '../../app/picture';
import { databaseApi, type Entry } from '../../engine/database-api';
import type { EngineDocumentClient } from '../../engine/client';
import type { FormChemDocument, Id } from '../../engine/model';
import { session } from '../../engine/session';
import { t } from '../../i18n';
import { upload } from '../../io/api';
import { confirmAction } from '../dialogs';
import { el, overlayRoot, q, setDisabled, setHidden, setText } from '../dom';
import { icon } from '../icons';
import { toast } from '../toast';
import { notebookApi } from './notebook-api';

const UPLOAD_URL = '/api/documents/upload';
const MAX_PICTURE_H = 340;

export interface SchemeHost {
  db(): string | null;
  entry(): Entry | null;
  readonly(): boolean;
  changed(entry: Entry): void;
  leave(): void;
  back(): void;
}

interface Link { db: string; uid: string; number: number; title: string }

const links = new Map<Id, Link>();
const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

function reachable(doc: FormChemDocument, ids: readonly Id[], out: Set<Id>): void {
  for (const id of ids) {
    if (out.has(id)) continue;
    out.add(id);
    const o = doc.objects[id];
    if (o?.kind === 'group') reachable(doc, o.children, out);
  }
}

export function onePage(doc: FormChemDocument): FormChemDocument {
  const page = doc.pages[0];
  const keep = new Set<Id>();
  if (page) reachable(doc, page.order, keep);
  const copy = JSON.parse(JSON.stringify(doc)) as FormChemDocument & { derived?: unknown };
  delete copy.derived;
  copy.pages = page ? [JSON.parse(JSON.stringify(page))] : [];
  copy.objects = Object.fromEntries(Object.entries(copy.objects).filter(([id]) => keep.has(id)));
  return copy;
}

export async function schemePicture(scheme: unknown): Promise<string | null> {
  if (!scheme || typeof scheme !== 'object') return null;
  try {
    const pic = await pictureSvg(scheme as FormChemDocument, null, { scale: 1, margin: 10, background: 'transparent', embedSource: false, fonts: 'none' });
    return pic.svg;
  } catch {
    return null;
  }
}

export class SchemeView {
  readonly root: HTMLElement;
  private readonly paper: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly editBtn: HTMLButtonElement;
  private readonly newBtn: HTMLButtonElement;
  private shownKey = '';
  private wantKey = '';
  private svg: string | null = null;

  constructor(private readonly host: SchemeHost) {
    this.root = el(`<section class="fc-nb-scheme">
<div class="fc-nb-scheme-paper" role="img"></div>
<p class="fc-nb-scheme-empty"></p>
<div class="fc-nb-scheme-actions">
  <button class="fc-btn fc-btn-sm" type="button" data-act="edit">${icon('pen', 14)}<span></span></button>
  <button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="new">${icon('molecule', 14)}<span></span></button>
</div>
</section>`);
    this.paper = q(this.root, '.fc-nb-scheme-paper');
    this.empty = q(this.root, '.fc-nb-scheme-empty');
    this.editBtn = q<HTMLButtonElement>(this.root, '[data-act="edit"]');
    this.newBtn = q<HTMLButtonElement>(this.root, '[data-act="new"]');
    setText(q(this.editBtn, 'span:not(.icon)'), t('Edit Scheme'));
    setText(q(this.newBtn, 'span:not(.icon)'), t('New Scheme from Drawing'));
    this.paper.setAttribute('aria-label', t('Reaction scheme'));
    setText(this.empty, t('No scheme yet. Draw the reaction, then choose New Scheme from Drawing.'));
    this.editBtn.addEventListener('click', () => void this.edit());
    this.newBtn.addEventListener('click', () => void this.fromDrawing());
  }

  currentSvg(): string | null { return this.svg; }

  update(entry: Entry | null): void {
    const has = !!entry?.scheme;
    setHidden(this.empty, has);
    setHidden(this.paper, !has);
    setDisabled(this.editBtn, !has);
    setDisabled(this.newBtn, this.host.readonly() || !entry);
    const key = has ? JSON.stringify(entry!.scheme) : '';
    if (key === this.wantKey) return;
    this.wantKey = key;
    if (!has) { this.svg = null; this.shownKey = ''; this.paper.replaceChildren(); return; }
    void this.render(entry!.scheme, key);
  }

  private async render(scheme: unknown, key: string): Promise<void> {
    const svg = await schemePicture(scheme);
    if (key !== this.wantKey || key === this.shownKey) return;
    this.shownKey = key;
    this.svg = svg;
    if (!svg) { this.paper.replaceChildren(el(`<p class="fc-nb-scheme-fail"></p>`)); setText(this.paper.firstElementChild, t('The scheme could not be drawn.')); return; }
    const t0 = document.createElement('template');
    t0.innerHTML = svg;
    const node = t0.content.firstElementChild as SVGSVGElement | null;
    if (!node) return;
    const vb = node.viewBox.baseVal;
    node.removeAttribute('width');
    node.removeAttribute('height');
    node.style.maxHeight = `${MAX_PICTURE_H}px`;
    if (vb && vb.width > 0) node.style.aspectRatio = `${vb.width} / ${vb.height}`;
    this.paper.replaceChildren(node);
  }

  async edit(): Promise<void> {
    const db = this.host.db(), entry = this.host.entry();
    if (!db || !entry?.scheme) return;
    try {
      const pkg = await notebookApi.schemePackage(db, entry.uid);
      const file = new File([pkg.blob], pkg.name, { type: 'application/x-formchem' });
      const info = await upload<{ id: string }>(UPLOAD_URL, [file], 'file');
      links.set(info.id, { db, uid: entry.uid, number: entry.number, title: entry.title });
      const client = await session.attach(info.id);
      session.activate(client.id);
      bar().sync();
      this.host.leave();
    } catch (e) {
      toast(t(`Could not open the scheme: ${errText(e)}`), 'error');
    }
  }

  async fromDrawing(): Promise<void> {
    const db = this.host.db(), entry = this.host.entry();
    const client = session.active;
    if (!db || !entry) return;
    if (!client) { toast(t('Open or draw the reaction first, then choose New Scheme from Drawing.'), 'error'); return; }
    if (entry.scheme && !(await confirmAction(t('Replace Scheme'), t(`Replace the scheme of entry ${entry.number} with the drawing ${client.title}?`), t('Replace')))) return;
    await saveScheme(db, entry.uid, entry.number, client, (e) => this.host.changed(e));
  }
}

async function saveScheme(db: string, uid: string, number: number, client: EngineDocumentClient, done?: (e: Entry) => void): Promise<void> {
  const doc = onePage(client.doc);
  if (!Object.values(doc.objects).some((o) => o.kind === 'fragment' && Object.keys(o.atoms).length)) {
    toast(t('The drawing has no structures on its first page.'), 'error');
    return;
  }
  try {
    const saved = await databaseApi.updateEntry(db, uid, { scheme: doc });
    toast(t(`Saved the scheme to entry ${number}.`));
    done?.(saved);
  } catch (e) {
    toast(t(`Could not save the scheme: ${errText(e)}`), 'error');
  }
}

class SchemeBar {
  private readonly root: HTMLElement;
  private readonly label: HTMLElement;
  private readonly save: HTMLButtonElement;
  private back: (() => void) | null = null;
  private onSaved: ((e: Entry) => void) | null = null;

  constructor() {
    this.root = el(`<div class="fc-nb-bar" role="region" hidden>
<span class="fc-nb-bar-icon">${icon('notes', 16)}</span><span class="fc-nb-bar-label"></span>
<button class="fc-btn fc-btn-sm fc-btn-primary" type="button" data-act="save"></button>
<button class="fc-btn fc-btn-sm fc-btn-ghost" type="button" data-act="back"></button>
</div>`);
    this.label = q(this.root, '.fc-nb-bar-label');
    this.save = q<HTMLButtonElement>(this.root, '[data-act="save"]');
    setText(this.save, t('Save to Entry'));
    setText(q(this.root, '[data-act="back"]'), t('Back to Notebook'));
    this.root.setAttribute('aria-label', t('Notebook scheme'));
    this.save.addEventListener('click', () => void this.saveNow());
    q(this.root, '[data-act="back"]').addEventListener('click', () => this.back?.());
    overlayRoot().appendChild(this.root);
    session.onActive(() => this.sync());
    session.onDocuments((docs) => { for (const id of [...links.keys()]) if (!docs.some((d) => d.id === id)) links.delete(id); this.sync(); });
  }

  bind(back: () => void, onSaved: (e: Entry) => void): void { this.back = back; this.onSaved = onSaved; }

  link(): Link | null {
    const id = session.active?.id;
    return id ? links.get(id) ?? null : null;
  }

  sync(): void {
    const l = this.link();
    setHidden(this.root, !l);
    if (l) setText(this.label, t(`Scheme of entry ${l.number}: ${l.title}`));
  }

  async saveNow(): Promise<void> {
    const l = this.link(), client = session.active;
    if (!l || !client) return;
    setDisabled(this.save, true);
    try { await saveScheme(l.db, l.uid, l.number, client, (e) => this.onSaved?.(e)); } finally { setDisabled(this.save, false); }
  }
}

let theBar: SchemeBar | null = null;

export function bar(): SchemeBar {
  if (!theBar) theBar = new SchemeBar();
  return theBar;
}

export function schemeLinkOpen(): boolean { return !!theBar?.link(); }
