import { analysisApi } from '../engine/analysis-api';
import { isFragment, type DocObject, type FormChemDocument, type Fragment, type Id, type Reaction, type StereoGroup } from '../engine/model';
import { reactionsApi, warningText, type ReactionFormat } from '../engine/reactions-api';
import { ApiError, post } from '../io/api';
import { clipFragments, clipMeta, clipPage, fragmentsDoc, readClip } from './clip-data';

export type TextFormat = 'smiles' | 'cxsmiles' | 'molfile' | 'inchi' | 'inchikey' | 'smarts' | 'cdxml' | 'rsmiles' | 'rxn';

export interface TextOut { text: string; format: string; notes: string[] }

export interface ParsedClip { doc: FormChemDocument; format: string; notes: string[]; reaction: boolean }

interface ExportAnswer { format?: string; text?: string | null; report?: Array<{ text?: string; severity?: string }> }
interface ParseAnswer { format?: string; fragments?: Fragment[]; warnings?: Array<{ text?: string } | string>; report?: Array<{ text?: string; severity?: string }> }
interface ReactionParse { format?: string; objects?: DocObject[]; reaction?: Reaction | null; warnings?: Array<{ text?: string } | string>; report?: Array<{ text?: string; severity?: string }> }

const EXPORT_URL = '/api/chem/export';
const PARSE_URL = '/api/chem/parse';
const CONVERT_URL = '/api/chem/convert';
const REACTION_PARSE_URL = '/api/chem/reactions/import';
const SMARTS_IMPORT_URL = '/api/analysis/smarts/import';

let fioExport: boolean | null = null;

const noteOf = (w: { text?: string } | string | undefined): string => (typeof w === 'string' ? w : w?.text ?? '');
const notesOf = (list: Array<{ text?: string } | string> | undefined): string[] => (list ?? []).map(noteOf).filter(Boolean);
type Report = Array<{ text?: string; severity?: string }> | undefined;
const reportNotes = (report: Report, warnings?: Array<{ text?: string } | string>): string[] =>
  report ? [...new Set(report.filter((i) => i.severity !== 'info').map((i) => i.text ?? '').filter(Boolean))] : notesOf(warnings);
const ONE_LINE = new Set(['smiles', 'cxsmiles', 'rsmiles', 'inchi', 'inchikey', 'smarts']);

export function clipReactions(doc: FormChemDocument): Reaction[] {
  return (clipPage(doc)?.reactions ?? []).filter((r) => r.steps.some((s) => s.reactants.length || s.products.length));
}

export const isReactionClip = (doc: FormChemDocument): boolean => clipReactions(doc).length > 0;

export function mergedFragment(frags: Fragment[]): Fragment {
  const out: Fragment = { id: 'fclip', kind: 'fragment', atoms: {}, bonds: {} };
  const groups: StereoGroup[] = [];
  for (const f of frags) {
    Object.assign(out.atoms, f.atoms);
    Object.assign(out.bonds, f.bonds);
    if (f.stereo_groups) groups.push(...f.stereo_groups);
    if (f.chiral && !out.chiral) out.chiral = f.chiral;
  }
  if (groups.length) out.stereo_groups = groups;
  return out;
}

const needsV3000 = (f: Fragment): boolean =>
  !!f.stereo_groups?.length || !!f.rgroups || Object.values(f.atoms).some((a) => a.query || a.element === 'R#' || a.generic) || Object.values(f.bonds).some((b) => b.query || b.order === 'dative' || b.order === 'hydrogen');

async function viaFio(doc: FormChemDocument, format: TextFormat): Promise<TextOut | null> {
  if (fioExport === false) return null;
  const page = clipPage(doc);
  const frags = clipFragments(doc);
  const objects: Record<Id, DocObject> = {};
  for (const [id, o] of Object.entries(doc.objects)) if (!isFragment(o)) objects[id] = o;
  const body = { format, fragments: frags, objects, reactions: page?.reactions ?? [], expansions: doc.expansions ?? {}, options: format === 'molfile' || format === 'rxn' ? { version: 'auto' } : {}, name: doc.title };
  try {
    const r = await post<ExportAnswer>(EXPORT_URL, body);
    fioExport = true;
    const text = r.text ?? '';
    return { text: ONE_LINE.has(format) ? text.trim() : text, format: r.format ?? format, notes: reportNotes(r.report ?? []) };
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 405)) { fioExport = false; return null; }
    throw e;
  }
}

async function reactionText(doc: FormChemDocument, format: ReactionFormat): Promise<TextOut> {
  const meta = clipMeta(doc);
  const r = clipReactions(doc)[0];
  const step = r?.steps[0];
  if (!meta || !r || !step) throw new Error('the reaction was not copied from an open drawing');
  const out = await reactionsApi.exportText(meta.from, { page: meta.page, reaction: r.id, step: step.id }, format);
  return { text: out.text, format: format === 'smiles' ? 'rsmiles' : 'rxn', notes: out.warnings.map(warningText).filter(Boolean) };
}

async function legacy(doc: FormChemDocument, format: TextFormat): Promise<TextOut> {
  if (format === 'rsmiles') return reactionText(doc, 'smiles');
  if (format === 'rxn') return reactionText(doc, 'rxn');
  const frags = clipFragments(doc);
  if (!frags.length) throw new Error('there is no structure to write');
  const expansions = doc.expansions && Object.keys(doc.expansions).length ? doc.expansions : undefined;
  if (format === 'smarts') {
    const parts: string[] = [];
    const notes: string[] = [];
    for (const f of frags) {
      const r = await analysisApi.smarts(expansions ? { fragment: f, expansions } : { fragment: f });
      if (r.smarts) parts.push(r.smarts);
      notes.push(...r.warnings.map((w) => w.text));
    }
    return { text: parts.join('.'), format, notes };
  }
  if (format === 'cdxml') throw new Error('CDXML needs the file formats engine of this version; update the engine and try again');
  const one = mergedFragment(frags);
  if (format === 'molfile' && needsV3000(one)) {
    const r = await post<{ text: string; warnings?: Array<{ text?: string } | string> }>('/api/analysis/molfile', { fragment: one, ...(expansions ? { expansions } : {}) });
    return { text: r.text, format: 'molfile3000', notes: notesOf(r.warnings) };
  }
  const r = await post<{ text: string; warnings?: Array<{ text?: string } | string> }>(CONVERT_URL, { fragment: one, to: format, ...(expansions ? { expansions } : {}) });
  return { text: r.text, format, notes: notesOf(r.warnings) };
}

export async function clipText(doc: FormChemDocument, format: TextFormat): Promise<TextOut> {
  let want = format;
  if (isReactionClip(doc)) {
    if (format === 'smiles' || format === 'cxsmiles') want = 'rsmiles';
    else if (format === 'molfile') want = 'rxn';
  }
  const fio = await viaFio(doc, want);
  if (fio?.text) return fio;
  return legacy(doc, want);
}

export function plainText(doc: FormChemDocument): string {
  const out: string[] = [];
  const page = clipPage(doc);
  for (const id of page?.order ?? []) {
    const o = doc.objects[id] as DocObject | undefined;
    if (o && (o.kind === 'text' || o.kind === 'caption')) out.push(o.runs.map((r) => r.t).join(''));
  }
  return out.join('\n');
}

const SMARTS_HINT = /\[[^\]]*([;&,!~$]|#\d)[^\]]*\]|~|\$\(|\[\*\]|\[[^\]]*[DXRrvx]\d*[^\]]*\]/;
const NAME_HINT = /^[A-Za-z0-9][A-Za-z0-9 ,'()[\]{}+-]*[A-Za-z0-9)\]]$/;
const WORDY = /[a-z]{4,}/;

export const looksLikeSmarts = (text: string): boolean => SMARTS_HINT.test(text.trim().split(/\s+/)[0] ?? '');

export function looksLikeName(text: string): boolean {
  const s = text.trim();
  return s.length > 2 && s.length < 200 && !s.includes('\n') && NAME_HINT.test(s) && WORDY.test(s.toLowerCase()) && s.split(/\s+/).length <= 8;
}

export function looksLikeReaction(text: string): boolean {
  const s = text.trimStart();
  if (s.startsWith('$RXN')) return true;
  const first = s.split(/\s+/)[0] ?? '';
  return /^[^>]*>[^>]*>[^>]*$/.test(first.replace(/->|<-/g, ''));
}

export interface ParseOptions { bondLength?: number; format?: string }

async function parseReaction(text: string, opts: ParseOptions): Promise<ParsedClip | null> {
  const r = await post<ReactionParse>(REACTION_PARSE_URL, { text, ...(opts.bondLength ? { bond_length: opts.bondLength } : {}), ...(opts.format ? { format: opts.format } : {}) });
  const objects = r.objects ?? [];
  if (!objects.some((o) => isFragment(o) && Object.keys(o.atoms).length)) return null;
  const frags = objects.filter(isFragment);
  const rest = objects.filter((o) => !isFragment(o));
  return { doc: fragmentsDoc(frags, 'Reaction', { objects: rest, reactions: r.reaction ? [r.reaction] : [] }), format: r.format ?? 'rsmiles', notes: reportNotes(r.report, r.warnings), reaction: true };
}

async function parseSmarts(text: string, opts: ParseOptions): Promise<ParsedClip | null> {
  let r: ParseAnswer;
  try {
    r = await post<ParseAnswer>(PARSE_URL, { text, format: 'smarts', ...(opts.bondLength ? { bond_length: opts.bondLength } : {}) });
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 422) throw e;
    r = await post<ParseAnswer>(SMARTS_IMPORT_URL, { text: text.trim(), ...(opts.bondLength ? { bond_length: opts.bondLength } : {}) });
  }
  const frags = (r.fragments ?? []).filter((f) => isFragment(f) && Object.keys(f.atoms).length);
  return frags.length ? { doc: fragmentsDoc(frags), format: 'smarts', notes: reportNotes(r.report, r.warnings), reaction: false } : null;
}

export async function parseClipText(text: string, opts: ParseOptions = {}): Promise<ParsedClip | null> {
  const s = text.replace(/^﻿/, '');
  if (!s.trim()) return null;
  const trimmed = s.trim();
  if (trimmed.startsWith('{')) {
    const native = readClip(trimmed);
    if (native) return { doc: native, format: 'formchem', notes: [], reaction: isReactionClip(native) };
  }
  const fmt = opts.format;
  if (fmt === 'smarts') return parseSmarts(trimmed, opts);
  if (fmt === 'rsmiles' || fmt === 'rxn' || (!fmt && looksLikeReaction(s))) {
    try {
      const r = await parseReaction(s, opts);
      if (r || fmt) return r;
    } catch (e) {
      if (fmt) throw e;
    }
  }
  let r: ParseAnswer | null = null;
  try {
    r = await post<ParseAnswer>(PARSE_URL, { text: s, ...(fmt ? { format: fmt } : {}), ...(opts.bondLength ? { bond_length: opts.bondLength } : {}) });
  } catch (e) {
    if (fmt || !(e instanceof ApiError) || e.status !== 422) throw e;
  }
  const frags = (r?.fragments ?? []).filter((f) => isFragment(f) && Object.keys(f.atoms).length);
  if (frags.length) {
    return { doc: fragmentsDoc(frags), format: r?.format ?? 'smiles', notes: reportNotes(r?.report, r?.warnings), reaction: false };
  }
  if (!fmt && looksLikeSmarts(trimmed)) return parseSmarts(trimmed, opts).catch(() => null);
  return null;
}
