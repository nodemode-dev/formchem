import { marksView, setMarksView } from '../canvas/marks-options';
import { attachmentAtoms } from '../canvas/render/marks-query';
import { stereoCentres } from '../canvas/render/marks-stereo';
import { atomsByFragment, bondsByFragment, isEmpty, makeSelection } from '../canvas/selection';
import { selectionKey, type Hit, type Selection } from '../canvas/types';
import { quickFormula } from '../chem/formula';
import { commands, type CommandDef } from '../commands/registry';
import { analysisApi, sourceFor, type EngineTx, type EngineWarning, type Properties, type Source } from '../engine/analysis-api';
import type { DocumentClient } from '../engine/client-api';
import type { BondQuery, FormChemDocument, Fragment, Id, Page, Point } from '../engine/model';
import type { Op } from '../engine/ops';
import { t } from '../i18n';
import { ApiError } from '../io/api';
import { askAbbreviation } from '../ui/abbreviation-dialog';
import { setAnalysisOpen, refreshAnalysis } from '../ui/analysis-panel';
import { askAtomList } from '../ui/atom-list-dialog';
import { copyText, promptName } from '../ui/dialogs';
import { inTauri } from '../ui/dom';
import { showMarkushResults } from '../ui/markush-dialog';
import type { MenuItem } from '../ui/menu';
import { pref, setPref } from '../ui/prefs/store';
import { atomQuerySubmenu, BOND_QUERY_LABELS, queryBondSubmenu, stereoGroupSubmenu, type AtomTarget, type TempCommand } from '../ui/query-menus';
import { askRGroup } from '../ui/rgroup-dialog';
import { openStereoPopover } from '../ui/stereo-popover';
import { showStructureCheck, type CheckRow } from '../ui/structure-check';
import { toast } from '../ui/toast';
import { formatAnalysisText } from './analysis-text';
import { atomListOps, atomQueryOps, bondQueryOps, bondTopologyOps, clearStereoGroupOps, rgroupAtomOps, rgroupOps, stereoGroupOps, usedRGroups, type GroupKind } from './chem-edits';

export interface ChemHost {
  readonly client: DocumentClient | null;
  readonly doc: FormChemDocument;
  selection(): Selection;
  setSelection(s: Selection): void;
  page(): Page | null;
  style(): { bond_length: number };
  toClient(p: Point): { x: number; y: number };
  focus(): void;
}

export interface ChemCommandDeps {
  host: ChemHost;
  homeOpen(): boolean;
}

type Targets = Map<Id, Id[] | null>;

const NEED_DRAWING = 'Open or create a drawing first';
const NEED_ATOMS = 'Select one or more atoms first';
const NEED_BONDS = 'Select one or more bonds first';
const MENU_PREFIX = 'canvas-menu:chem-';

export const CHEM_COMMAND_IDS: readonly string[] = [
  'add-hydrogens', 'remove-hydrogens', 'expand-abbreviation', 'contract-abbreviation', 'show-stereo', 'show-stereo-groups', 'show-query-marks',
  'set-stereo-group', 'set-stereo-group-abs', 'set-stereo-group-and', 'set-stereo-group-or', 'clear-stereo-group', 'stereo-group-popover',
  'set-atom-list', 'set-query-bond', ...BOND_QUERY_LABELS.map(([q]) => `set-query-bond-${q}`), 'clear-query-bond', 'define-rgroup',
  'assign-wedges', 'check-structure', 'compute-properties', 'copy-analysis', 'search-substructure', 'enumerate-markush', 'copy-smarts', 'export-smarts',
];

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function topFragments(doc: FormChemDocument, ids: readonly Id[], out: Id[] = [], seen = new Set<Id>()): Id[] {
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const o = doc.objects[id];
    if (o?.kind === 'fragment' && Object.keys(o.atoms).length) out.push(id);
    else if (o?.kind === 'group') topFragments(doc, o.children, out, seen);
  }
  return out;
}

function pageFragmentIds(host: ChemHost): Id[] {
  const page = host.page();
  return page && host.client ? topFragments(host.client.doc, page.order) : [];
}

function selectedAtoms(host: ChemHost): Map<Id, Id[]> {
  const doc = host.client?.doc;
  const sel = host.selection();
  const out = atomsByFragment(sel);
  if (!doc) return out;
  for (const fid of topFragments(doc, [...sel.objects])) {
    const f = doc.objects[fid] as Fragment;
    out.set(fid, Object.keys(f.atoms));
  }
  for (const [fid, list] of out) {
    const f = doc.objects[fid];
    const live = f?.kind === 'fragment' ? list.filter((a) => !!f.atoms[a]) : [];
    if (live.length) out.set(fid, live);
    else out.delete(fid);
  }
  return out;
}

function selectedBonds(host: ChemHost): Map<Id, Id[]> {
  const doc = host.client?.doc;
  const out = bondsByFragment(host.selection());
  for (const [fid, list] of out) {
    const f = doc?.objects[fid];
    const live = f?.kind === 'fragment' ? list.filter((b) => !!f.bonds[b]) : [];
    if (live.length) out.set(fid, live);
    else out.delete(fid);
  }
  return out;
}

function targetsOf(host: ChemHost): Targets {
  const sel = selectedAtoms(host);
  if (sel.size) return new Map([...sel].map(([fid, atoms]) => [fid, isWhole(host, fid, atoms) ? null : atoms]));
  return new Map(pageFragmentIds(host).map((fid) => [fid, null]));
}

function isWhole(host: ChemHost, fid: Id, atoms: Id[]): boolean {
  const f = host.client?.doc.objects[fid];
  return f?.kind === 'fragment' && atoms.length === Object.keys(f.atoms).length;
}

let busy = false;

async function engineEdit<R extends { tx: EngineTx | null; warnings: EngineWarning[] }>(
  host: ChemHost,
  label: string,
  targets: Targets,
  call: (src: Source, atoms: Id[] | undefined) => Promise<R>,
): Promise<R[] | null> {
  const client = host.client;
  if (!client || !targets.size || busy) return null;
  busy = true;
  const doc = client.doc;
  const asked = new Map<Id, Fragment>();
  const results: R[] = [];
  const ops: Op[] = [];
  try {
    for (const [fid, atoms] of targets) {
      const src = sourceFor(doc, fid);
      if (!src) continue;
      asked.set(fid, src.fragment);
      const r = await call(src, atoms ?? undefined);
      results.push(r);
      if (r.tx?.ops.length) ops.push(...r.tx.ops);
    }
  } catch (e) {
    toast(`${label}: ${errText(e)}`, 'error');
    return null;
  } finally {
    busy = false;
  }
  if (host.client !== client || [...asked].some(([fid, f]) => client.doc.objects[fid] !== f)) {
    toast(t('The drawing changed while the engine worked; try again.'), 'error');
    return null;
  }
  if (ops.length) client.commit(label, ops);
  const note = results.flatMap((r) => r.warnings)[0];
  if (note) toast(note.text);
  return results;
}

function commitPerFragment(host: ChemHost, label: string, groups: Map<Id, Id[]>, build: (f: Fragment, ids: Id[]) => Op[]): boolean {
  const client = host.client;
  if (!client) return false;
  const ops: Op[] = [];
  for (const [fid, ids] of groups) {
    const f = client.doc.objects[fid];
    if (f?.kind === 'fragment') ops.push(...build(f, ids));
  }
  if (!ops.length) return false;
  return !!client.commit(label, ops);
}

export async function addHydrogens(host: ChemHost): Promise<void> {
  const res = await engineEdit(host, t('Add Explicit Hydrogens'), targetsOf(host), (src, atoms) => analysisApi.hydrogens(src, 'add', atoms));
  if (res && !res.some((r) => r.count)) toast(t('No implicit hydrogens to add.'));
}

export async function removeHydrogens(host: ChemHost): Promise<void> {
  const res = await engineEdit(host, t('Remove Explicit Hydrogens'), targetsOf(host), (src, atoms) => analysisApi.hydrogens(src, 'remove', atoms));
  if (!res) return;
  const kept = res.reduce((n, r) => n + r.kept.length, 0);
  if (kept) toast(`${kept} ${t('hydrogens kept because they carry stereo, an isotope, a charge or a map number')}`);
  else if (!res.some((r) => r.count)) toast(t('No explicit hydrogens to remove.'));
}

function abbreviationAtoms(host: ChemHost): Targets {
  const doc = host.client?.doc;
  if (!doc) return new Map();
  const sel = selectedAtoms(host);
  const scope = sel.size ? sel : new Map(pageFragmentIds(host).map((fid) => [fid, Object.keys((doc.objects[fid] as Fragment).atoms)]));
  const out: Targets = new Map();
  for (const [fid, atoms] of scope) {
    const f = doc.objects[fid] as Fragment;
    const hits = atoms.filter((a) => !!f.atoms[a]?.expansion);
    if (hits.length) out.set(fid, hits);
  }
  return out;
}

export async function expandAbbreviation(host: ChemHost): Promise<void> {
  const targets = abbreviationAtoms(host);
  if (!targets.size) { toast(t('Select an abbreviation such as Ph or OTs to expand.')); return; }
  const bl = host.style().bond_length;
  const doc = host.client?.id;
  const res = await engineEdit(host, t('Expand Abbreviation'), targets, (src, atoms) => analysisApi.expand(doc ? { doc, object: src.fragment.id } : src, atoms, bl));
  if (!res) return;
  const keys: string[] = [];
  [...targets.keys()].forEach((fid, i) => { for (const list of Object.values(res[i]?.expanded ?? {})) for (const a of list) keys.push(selectionKey(fid, a)); });
  if (keys.length) host.setSelection(makeSelection(keys));
}

export async function contractAbbreviation(host: ChemHost): Promise<void> {
  const sel = selectedAtoms(host);
  if (sel.size !== 1) { toast(t('Select the atoms of one group in one structure to contract.')); return; }
  const [[fid, atoms]] = [...sel];
  if (atoms.length < 2 || isWhole(host, fid, atoms)) { toast(t('Select the group to contract, without the atom it is attached to.')); return; }
  const label = await askAbbreviation({ title: t('Contract Abbreviation'), okLabel: t('Contract'), hint: t('Pick a library abbreviation or type a new label for the selected atoms.') });
  if (!label) return;
  const res = await engineEdit(host, t('Contract Abbreviation'), new Map([[fid, atoms]]), (src, ids) => analysisApi.contract(src, ids ?? atoms, label));
  const atom = res?.[0]?.atom;
  if (atom) host.setSelection(makeSelection([selectionKey(fid, atom)]));
}

function stereoTargets(host: ChemHost): Map<Id, Id[]> {
  const client = host.client;
  const out = new Map<Id, Id[]>();
  if (!client) return out;
  const derived = client.derived;
  for (const [fid, atoms] of selectedAtoms(host)) {
    const f = client.doc.objects[fid] as Fragment;
    const centres = stereoCentres(f, derived?.fragments[fid]?.cip);
    const hit = atoms.filter((a) => centres.has(a));
    out.set(fid, hit.length ? hit : atoms);
  }
  return out;
}

export function setStereoGroup(host: ChemHost, kind: GroupKind, n?: number): boolean {
  return commitPerFragment(host, t('Set Stereo Group'), stereoTargets(host), (f, ids) => stereoGroupOps(f, ids, kind, n));
}

export function clearStereoGroup(host: ChemHost): boolean {
  return commitPerFragment(host, t('Clear Stereo Group'), stereoTargets(host), (f, ids) => clearStereoGroupOps(f, ids));
}

function firstTarget(host: ChemHost, groups: Map<Id, Id[]>): AtomTarget | null {
  const first = [...groups][0];
  const f = first && host.client?.doc.objects[first[0]];
  return f?.kind === 'fragment' ? { frag: f, atoms: first[1] } : null;
}

export function openStereoGroupPopover(host: ChemHost, at?: { x: number; y: number }): void {
  const groups = stereoTargets(host);
  const first = firstTarget(host, groups);
  if (!first) { toast(t(NEED_ATOMS)); return; }
  const fid = first.frag.id, ids = first.atoms;
  const a = first.frag.atoms[ids[0]];
  const p = at ?? host.toClient([a.x, a.y]);
  openStereoPopover(p.x + 12, p.y + 12, {
    target: () => { const f = host.client?.doc.objects[fid]; return f?.kind === 'fragment' ? { frag: f, atoms: ids.filter((x) => !!f.atoms[x]) } : null; },
    commit: (label, ops) => { if (ops.length) host.client?.commit(label, ops); },
  });
}

export async function setAtomList(host: ChemHost, groups = selectedAtoms(host)): Promise<void> {
  const first = firstTarget(host, groups);
  if (!first) { toast(t(NEED_ATOMS)); return; }
  const q = first.frag.atoms[first.atoms[0]]?.query;
  const value = await askAtomList({ list: q?.list ?? [], not: !!q?.not });
  if (!value) return;
  const label = value.list.length ? t('Set Atom List') : t('Clear Atom List');
  commitPerFragment(host, label, groups, (f, ids) => (value.list.length ? atomListOps(f, ids, value.list, value.not) : atomQueryOps(f, ids, { list: undefined, not: undefined })));
}

export function setQueryBond(host: ChemHost, query: BondQuery | null): boolean {
  return commitPerFragment(host, query ? t('Set Query Bond') : t('Clear Bond Query'), selectedBonds(host), (f, ids) => (query ? bondQueryOps(f, ids, query) : [...bondQueryOps(f, ids, null), ...bondTopologyOps(f, ids, null)]));
}

function nextFreeR(doc: FormChemDocument): number {
  const used = usedRGroups(doc.objects);
  for (let n = 1; n <= 32; n++) if (!used.has(n)) return n;
  return 1;
}

export async function defineRGroup(host: ChemHost): Promise<void> {
  const client = host.client;
  const sel = selectedAtoms(host);
  const first = firstTarget(host, sel);
  if (!client || !first) { toast(t('Select the atom that carries the R-group.')); return; }
  const core = first.frag;
  const atom = core.atoms[first.atoms[0]];
  const n = atom.element === 'R#' && atom.rgroup ? atom.rgroup : nextFreeR(client.doc);
  const doc = client.doc;
  const candidates = pageFragmentIds(host).filter((fid) => fid !== core.id).map((fid) => {
    const f = doc.objects[fid] as Fragment;
    const points = attachmentAtoms(f, core.rgroups?.[String(n)]).length;
    return { id: fid, label: f.name ?? (quickFormula(f, doc.expansions) || fid), detail: points === 1 ? t('1 attachment point') : `${points} ${t('attachment points')}` };
  });
  const others = [...usedRGroups(doc.objects)].sort((a, b) => a - b);
  const answer = await askRGroup({ n, def: core.rgroups?.[String(n)] ?? null, candidates, others });
  if (!answer) return;
  const now = client.doc.objects[core.id];
  if (now?.kind !== 'fragment') return;
  const ops: Op[] = [...rgroupAtomOps(now, first.atoms.filter((a) => now.atoms[a]?.element !== 'R#' || now.atoms[a]?.rgroup !== answer.n), answer.n), ...rgroupOps(now, answer.n, answer.def)];
  if (ops.length) client.commit(answer.def ? t('Define R-Group') : t('Remove R-Group Definition'), ops);
}

export async function assignWedges(host: ChemHost): Promise<void> {
  const res = await engineEdit(host, t('Assign Wedges'), targetsOf(host), (src, atoms) => analysisApi.wedges(src, atoms));
  if (res && !res.some((r) => r.changed.length)) toast(t('The wedges already match the stereocentres.'));
}

function derivedRows(host: ChemHost, fids: readonly Id[]): CheckRow[] {
  const client = host.client;
  const d = client?.derived && client.derived.rev === client.rev ? client.derived : null;
  const rows: CheckRow[] = [];
  for (const fid of fids) {
    const f = client?.doc.objects[fid];
    const df = d?.fragments[fid];
    if (f?.kind !== 'fragment' || !df) continue;
    for (const e of df.valence_errors ?? []) {
      const a = f.atoms[e.atom];
      if (!a || a.ignore_warnings) continue;
      rows.push({ key: `${fid}/valence/${e.atom}`, frag: fid, severity: 'error', code: 'valence', text: `${a.label ?? a.element}: ${t('valence')} ${e.valence}, ${t('allowed')} ${e.allowed.join(', ') || '-'}`, atoms: [e.atom], bonds: [], fixable: false });
    }
    for (const w of df.warnings ?? []) rows.push({ key: `${fid}/${w.code}/${(w.atoms ?? []).join(',')}/${(w.bonds ?? []).join(',')}`, frag: fid, severity: 'warning', code: w.code, text: w.text, atoms: w.atoms ?? [], bonds: w.bonds ?? [], fixable: false });
  }
  return rows;
}

export function checkStructure(host: ChemHost): void {
  if (!host.client) return;
  const sel = selectedAtoms(host);
  const fids = sel.size ? [...sel.keys()] : pageFragmentIds(host);
  const fixes = new Map<string, EngineTx>();
  const named = new Map<string, 'wedges' | 'expand'>();
  const scope = sel.size ? t('The selected structures') : t('Every structure on this page');
  showStructureCheck({
    scopeLabel: () => scope,
    run: async () => {
      fixes.clear();
      named.clear();
      const client = host.client;
      if (!client) return [];
      const rows: CheckRow[] = [];
      const seen = new Map<string, number>();
      try {
        for (const fid of fids) {
          const src = sourceFor(client.doc, fid);
          if (!src) continue;
          const res = await analysisApi.check(src);
          for (const issue of res.issues) {
            const base = `${fid}/${issue.code}/${issue.atoms.join(',')}/${issue.bonds.join(',')}`;
            const k = seen.get(base) ?? 0;
            seen.set(base, k + 1);
            const key = k ? `${base}#${k}` : base;
            if (issue.fix?.ops.length) fixes.set(key, issue.fix);
            else if (issue.fixCommand) named.set(key, issue.fixCommand);
            rows.push({ key, frag: fid, severity: issue.severity, code: issue.code, text: issue.text, atoms: issue.atoms, bonds: issue.bonds, fixable: fixes.has(key) || named.has(key) });
          }
        }
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return derivedRows(host, fids);
        throw e;
      }
      return rows;
    },
    select: (row) => {
      host.setSelection(makeSelection(row.atoms.map((a) => selectionKey(row.frag, a)), row.bonds.map((b) => selectionKey(row.frag, b))));
    },
    fix: async (row) => {
      const client = host.client;
      const tx = fixes.get(row.key);
      if (tx && client) { client.commit(tx.label || t('Fix Structure'), tx.ops); return; }
      const cmd = named.get(row.key);
      const src = client && cmd ? sourceFor(client.doc, row.frag) : null;
      if (!client || !cmd || !src) return;
      const atoms = row.atoms.length ? row.atoms : undefined;
      try {
        const res = cmd === 'wedges' ? await analysisApi.wedges(src, atoms) : await analysisApi.expand({ doc: client.id, object: row.frag }, atoms);
        if (host.client !== client || client.doc.objects[row.frag] !== src.fragment) { toast(t('The drawing changed while the engine worked; try again.')); return; }
        if (res.tx?.ops.length) client.commit(t('Fix Structure'), res.tx.ops);
      } catch (e) {
        toast(`${t('Fix')}: ${errText(e)}`, 'error');
      }
    },
  });
}

export function computeProperties(): void {
  setAnalysisOpen(true);
  refreshAnalysis();
}

function mergedSource(doc: FormChemDocument, fids: readonly Id[]): Source | null {
  const frags = fids.map((id) => doc.objects[id]).filter((f): f is Fragment => f?.kind === 'fragment');
  if (!frags.length) return null;
  if (frags.length === 1) return sourceFor(doc, frags[0].id);
  const fragment: Fragment = { id: 'f~analysis', kind: 'fragment', atoms: {}, bonds: {} };
  for (const f of frags) { Object.assign(fragment.atoms, f.atoms); Object.assign(fragment.bonds, f.bonds); }
  return doc.expansions ? { fragment, expansions: doc.expansions } : { fragment };
}

export async function copyAnalysis(host: ChemHost, props?: Properties | null): Promise<void> {
  const client = host.client;
  if (!client) return;
  const sel = selectedAtoms(host);
  const fids = sel.size ? [...sel.keys()] : pageFragmentIds(host);
  let p = props ?? null;
  const src = mergedSource(client.doc, fids);
  if (!src) { toast(t('There is no structure to analyse.')); return; }
  const isotopes = analysisApi.isotopePattern(src).catch(() => null);
  if (!p) {
    try { p = await analysisApi.properties(src); } catch (e) { toast(`${t('Copy Analysis')}: ${errText(e)}`, 'error'); return; }
  }
  const smiles = fids.length === 1 ? client.derived?.fragments[fids[0]]?.smiles : undefined;
  const ok = await copyText(formatAnalysisText(p, { title: client.doc.title, smiles, methods: true, isotopes: await isotopes }));
  toast(ok ? t('Analysis copied') : t('Could not copy to the clipboard'), ok ? 'info' : 'error');
}

function queryOf(host: ChemHost): { query: Fragment; from: Id } | null {
  const doc = host.client?.doc;
  const sel = selectedAtoms(host);
  if (!doc || sel.size !== 1) return null;
  const [[fid, atoms]] = [...sel];
  const f = doc.objects[fid] as Fragment;
  const keep = new Set(atoms);
  const query: Fragment = { id: fid, kind: 'fragment', atoms: {}, bonds: {} };
  for (const a of atoms) query.atoms[a] = f.atoms[a];
  for (const b of Object.values(f.bonds)) if (keep.has(b.a) && keep.has(b.b)) query.bonds[b.id] = b;
  return { query, from: fid };
}

export async function searchSubstructure(host: ChemHost): Promise<void> {
  const client = host.client;
  if (!client) return;
  const drawn = queryOf(host);
  let query: Fragment | { smarts: string };
  if (drawn) query = drawn.query;
  else {
    const smarts = await promptName(t('Find Substructure'), '', t('Find'), t('SMARTS'));
    if (!smarts) return;
    query = { smarts };
  }
  const doc = client.doc;
  const targets: Record<Id, Fragment> = {};
  for (const fid of pageFragmentIds(host)) if (fid !== drawn?.from) targets[fid] = doc.objects[fid] as Fragment;
  if (!Object.keys(targets).length) { toast(t('Draw the structures to search on this page first.')); return; }
  try {
    const res = await analysisApi.substructure(query, targets, { maxHits: 1000 });
    const atoms: string[] = [], bonds: string[] = [];
    for (const h of res.hits) {
      for (const a of h.atoms) atoms.push(selectionKey(h.object, a));
      for (const b of h.bonds) bonds.push(selectionKey(h.object, b));
    }
    if (host.client === client && res.hits.length) host.setSelection(makeSelection(atoms, bonds));
    const structures = Object.keys(res.byObject).length || new Set(res.hits.map((h) => h.object)).size;
    toast(res.count ? `${res.count} ${res.count === 1 ? t('match') : t('matches')} ${t('in')} ${structures} ${structures === 1 ? t('structure') : t('structures')}${res.truncated ? ` (${t('first results only')})` : ''}` : t('No matches on this page.'));
  } catch (e) {
    toast(`${t('Find Substructure')}: ${errText(e)}`, 'error');
  }
}

function markushScaffold(host: ChemHost): Id | null {
  const doc = host.client?.doc;
  if (!doc) return null;
  const hasSites = (fid: Id): boolean => {
    const f = doc.objects[fid];
    return f?.kind === 'fragment' && (!!f.rgroups || Object.values(f.atoms).some((a) => a.element === 'R#'));
  };
  return [...selectedAtoms(host).keys()].find(hasSites) ?? pageFragmentIds(host).find(hasSites) ?? null;
}

export async function enumerateMarkush(host: ChemHost): Promise<void> {
  const client = host.client;
  const fid = markushScaffold(host);
  const src = client && fid ? sourceFor(client.doc, fid) : null;
  if (!src) { toast(t('Draw a structure with R-group atoms and define its R-groups first.')); return; }
  try {
    showMarkushResults(await analysisApi.markush(src, 1000));
  } catch (e) {
    toast(`${t('Enumerate R-Groups')}: ${errText(e)}`, 'error');
  }
}

async function smartsOf(host: ChemHost): Promise<{ text: string; warnings: EngineWarning[] } | null> {
  const client = host.client;
  if (!client) return null;
  const sel = selectedAtoms(host);
  const scope: Targets = sel.size ? new Map([...sel].map(([fid, atoms]) => [fid, isWhole(host, fid, atoms) ? null : atoms])) : new Map(pageFragmentIds(host).map((fid) => [fid, null]));
  const parts: string[] = [];
  const warnings: EngineWarning[] = [];
  for (const [fid, atoms] of scope) {
    const src = sourceFor(client.doc, fid);
    if (!src) continue;
    const r = await analysisApi.smarts(src, atoms ?? undefined);
    if (r.smarts) parts.push(r.smarts);
    warnings.push(...r.warnings);
  }
  return parts.length ? { text: parts.join('.'), warnings } : null;
}

export async function copySmarts(host: ChemHost): Promise<void> {
  try {
    const out = await smartsOf(host);
    if (!out) { toast(t('There is no structure to write as SMARTS.')); return; }
    const ok = await copyText(out.text);
    const note = out.warnings[0]?.text;
    toast(ok ? `${t('Copied the SMARTS')}${note ? ` (${note})` : ''}` : t('Could not copy to the clipboard'), ok ? 'info' : 'error');
  } catch (e) {
    toast(`${t('Copy as SMARTS')}: ${errText(e)}`, 'error');
  }
}

export async function exportSmarts(host: ChemHost): Promise<void> {
  try {
    const out = await smartsOf(host);
    if (!out) { toast(t('There is no structure to write as SMARTS.')); return; }
    if (inTauri()) {
      const ok = await copyText(out.text);
      toast(ok ? t('Saving SMARTS files arrives with the file formats in 0.7.0; the SMARTS was copied instead.') : t('Could not copy to the clipboard'), ok ? 'info' : 'error');
      return;
    }
    const name =`${(host.client?.doc.title || 'query').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'query'}.sma`;
    const url = URL.createObjectURL(new Blob([`${out.text}\n`], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`${t('Exported the SMARTS to')} ${name}`);
  } catch (e) {
    toast(`${t('Export SMARTS')}: ${errText(e)}`, 'error');
  }
}

export function chemContextItems(host: ChemHost, hit: Hit, temp: TempCommand[]): MenuItem[] {
  const commit = (label: string, ops: Op[]): void => { if (ops.length) host.client?.commit(label, ops); };
  if (hit.kind === 'atom') {
    const look = (): AtomTarget | null => {
      const f = host.client?.doc.objects[hit.frag];
      if (f?.kind !== 'fragment' || !f.atoms[hit.atom]) return null;
      const sel = selectedAtoms(host).get(hit.frag);
      return { frag: f, atoms: sel?.includes(hit.atom) ? sel : [hit.atom] };
    };
    const openList = (): void => { const l = look(); if (l) void setAtomList(host, new Map([[l.frag.id, l.atoms]])); };
    const popover = (): void => {
      const l = look();
      if (!l) return;
      if (!host.selection().atoms.has(selectionKey(l.frag.id, hit.atom))) host.setSelection(makeSelection(l.atoms.map((a) => selectionKey(l.frag.id, a))));
      openStereoGroupPopover(host);
    };
    const items: MenuItem[] = [atomQuerySubmenu(MENU_PREFIX, look, commit, temp, openList), stereoGroupSubmenu(MENU_PREFIX, look, commit, temp, popover)];
    if (commands.has('define-rgroup')) items.push('define-rgroup');
    const atom = look()?.frag.atoms[hit.atom];
    if (atom?.expansion && commands.has('expand-abbreviation')) items.push('expand-abbreviation');
    return items;
  }
  if (hit.kind === 'bond') {
    const look = (): { frag: Fragment; bonds: Id[] } | null => {
      const f = host.client?.doc.objects[hit.frag];
      if (f?.kind !== 'fragment' || !f.bonds[hit.bond]) return null;
      const sel = selectedBonds(host).get(hit.frag);
      return { frag: f, bonds: sel?.includes(hit.bond) ? sel : [hit.bond] };
    };
    return [queryBondSubmenu(MENU_PREFIX, look, commit, temp)];
  }
  return [];
}

export function registerChemCommands(deps: ChemCommandDeps): () => void {
  const { host } = deps;
  const open = (): boolean => !!host.client && !deps.homeOpen();
  const atomsOn = (): boolean => open() && selectedAtoms(host).size > 0;
  const bondsOn = (): boolean => open() && selectedBonds(host).size > 0;
  const kinds: GroupKind[] = ['abs', 'and', 'or'];

  const defs: CommandDef[] = [
    { id: 'add-hydrogens', label: () => t('Add Explicit Hydrogens'), group: 'Structure', icon: 'hydrogenAdd', mutates: true, description: 'Draws every implicit hydrogen of the selected atoms (or of every structure on the page) as an explicit H atom placed by the engine, in one undo step.', when: NEED_DRAWING, enabled: open, run: () => addHydrogens(host) },
    { id: 'remove-hydrogens', label: () => t('Remove Explicit Hydrogens'), group: 'Structure', icon: 'hydrogenRemove', mutates: true, description: 'Removes explicit H atoms from the selection (or the page), keeping hydrogens that carry stereo, an isotope, a charge, a map number or bridge two atoms.', when: NEED_DRAWING, enabled: open, run: () => removeHydrogens(host) },
    { id: 'expand-abbreviation', label: () => t('Expand Abbreviation'), group: 'Structure', icon: 'expandAbbr', mutates: true, description: 'Replaces the selected abbreviation atoms (or every abbreviation on the page) by their full structure, laid out along the attachment bond.', when: NEED_DRAWING, enabled: open, run: () => expandAbbreviation(host) },
    { id: 'contract-abbreviation', label: () => t('Contract Abbreviation...'), group: 'Structure', icon: 'contractAbbr', mutates: true, description: 'Collapses the selected group of atoms into one abbreviation atom with the label the person picks or types.', when: NEED_ATOMS, enabled: atomsOn, run: () => contractAbbreviation(host) },
    { id: 'show-stereo', label: () => t('Show Stereochemistry'), group: 'View', icon: 'stereoCentre', description: 'Shows or hides R, S, E and Z labels next to stereocentres and stereo double bonds.', checked: () => pref('stereoLabels'), run: () => setPref('stereoLabels', !pref('stereoLabels')) },
    { id: 'show-stereo-groups', label: () => t('Show Enhanced Stereo Groups'), group: 'View', icon: 'stereoGroup', description: 'Shows or hides the abs, and and or group labels next to stereocentres while stereo labels are on.', checked: () => marksView().enhanced, run: () => { setMarksView({ enhanced: !marksView().enhanced }); } },
    { id: 'show-query-marks', label: () => t('Show Query Features'), group: 'View', icon: 'queryBond', description: 'Shows or hides atom list, query bond and R-group marks on the canvas.', checked: () => marksView().query, run: () => { setMarksView({ query: !marksView().query }); } },
    { id: 'set-stereo-group', label: () => t('Set Stereo Group'), group: 'Structure', icon: 'stereoGroup', mutates: true, description: 'Puts the selected stereocentres in an enhanced stereo group: abs, and n or or n. Without n a new and or or group is made.', params: { kind: { type: 'string', required: true, enum: kinds, description: 'abs, and or or' }, n: { type: 'integer', min: 1, max: 99, description: 'Group number for and and or' } }, when: NEED_ATOMS, enabled: atomsOn, run: (p) => { const kind = kinds.includes(p?.kind as GroupKind) ? (p!.kind as GroupKind) : 'abs'; setStereoGroup(host, kind, typeof p?.n === 'number' ? p.n : undefined); } },
    { id: 'set-stereo-group-abs', label: () => t('Absolute (abs)'), group: 'Structure', mutates: true, when: NEED_ATOMS, enabled: atomsOn, run: () => { setStereoGroup(host, 'abs'); } },
    { id: 'set-stereo-group-and', label: () => t('New AND Group'), group: 'Structure', mutates: true, when: NEED_ATOMS, enabled: atomsOn, run: () => { setStereoGroup(host, 'and'); } },
    { id: 'set-stereo-group-or', label: () => t('New OR Group'), group: 'Structure', mutates: true, when: NEED_ATOMS, enabled: atomsOn, run: () => { setStereoGroup(host, 'or'); } },
    { id: 'clear-stereo-group', label: () => t('Clear Stereo Group'), group: 'Structure', mutates: true, when: NEED_ATOMS, enabled: atomsOn, run: () => { clearStereoGroup(host); } },
    { id: 'stereo-group-popover', label: () => t('Stereo Group...'), group: 'Structure', icon: 'stereoGroup', when: NEED_ATOMS, enabled: atomsOn, run: () => openStereoGroupPopover(host) },
    { id: 'set-atom-list', label: () => t('Atom List...'), group: 'Structure', icon: 'atomList', mutates: true, description: 'Turns the selected atoms into an atom list or not-list query picked on the periodic table.', when: NEED_ATOMS, enabled: atomsOn, run: () => setAtomList(host) },
    { id: 'set-query-bond', label: () => t('Set Query Bond'), group: 'Structure', icon: 'queryBond', mutates: true, description: 'Makes the selected bonds query bonds: any, single_or_double, single_or_aromatic or double_or_aromatic; leave query out to clear.', params: { query: { type: 'string', enum: BOND_QUERY_LABELS.map(([q]) => q), description: 'The query bond type' } }, when: NEED_BONDS, enabled: bondsOn, run: (p) => { const q = BOND_QUERY_LABELS.find(([k]) => k === p?.query)?.[0] ?? null; setQueryBond(host, q); } },
    ...BOND_QUERY_LABELS.map(([q, name]): CommandDef => ({ id: `set-query-bond-${q}`, label: () => t(name), group: 'Structure', mutates: true, when: NEED_BONDS, enabled: bondsOn, run: () => { setQueryBond(host, q); } })),
    { id: 'clear-query-bond', label: () => t('Clear Bond Query'), group: 'Structure', mutates: true, when: NEED_BONDS, enabled: bondsOn, run: () => { setQueryBond(host, null); } },
    { id: 'define-rgroup', label: () => t('Define R-Group...'), group: 'Structure', icon: 'rgroup', mutates: true, description: 'Makes the selected atom an R-group label and defines its members, occurrence, rest H and if-then condition.', when: NEED_ATOMS, enabled: atomsOn, run: () => defineRGroup(host) },
    { id: 'assign-wedges', label: () => t('Assign Wedges'), group: 'Structure', icon: 'assignWedges', mutates: true, description: 'Lets the engine choose wedge and hash bonds that express the stereocentres of the selection (or the page) unambiguously.', when: NEED_DRAWING, enabled: open, run: () => assignWedges(host) },
    { id: 'check-structure', label: () => t('Check Structure'), group: 'Structure', icon: 'approve', description: 'Lists valence, stereo, geometry and label problems of the selection (or the page) in a panel whose rows select the atoms.', when: NEED_DRAWING, enabled: open, run: () => checkStructure(host) },
    { id: 'compute-properties', label: () => t('Compute Properties'), group: 'Analysis', icon: 'flask', description: 'Opens the analysis panel with the calculated properties of the selection or the page.', when: NEED_DRAWING, enabled: open, run: () => computeProperties() },
    { id: 'copy-analysis', label: () => t('Copy Analysis'), group: 'Analysis', icon: 'copy', description: 'Copies formula, masses, elemental analysis and the calculated properties with their methods as text.', when: NEED_DRAWING, enabled: open, run: () => copyAnalysis(host) },
    { id: 'search-substructure', label: () => t('Find Substructure...'), group: 'Edit', icon: 'substructure', description: 'Selects every match of the selected atoms (or of a SMARTS pattern) in the other structures on the page.', when: NEED_DRAWING, enabled: open, run: () => searchSubstructure(host) },
    { id: 'enumerate-markush', label: () => t('Enumerate R-Groups...'), group: 'Structure', icon: 'rgroup', description: 'Lists every structure the selected Markush scaffold (or the first one on the page) stands for, with formula and SMILES, up to 1000; the list can be copied.', when: NEED_DRAWING, enabled: open, run: () => enumerateMarkush(host) },
    { id: 'copy-smarts', label: () => t('Copy as SMARTS'), group: 'Edit', icon: 'copy', description: 'Copies the selected atoms (or every structure on the page) as SMARTS, with atom lists, generic atoms, query bonds and the other query features.', when: NEED_DRAWING, enabled: open, run: () => copySmarts(host) },
    { id: 'export-smarts', label: () => t('Export SMARTS...'), group: 'File', icon: 'download', description: 'Saves the selected atoms (or every structure on the page) as a SMARTS file (.sma).', when: NEED_DRAWING, enabled: open, run: () => exportSmarts(host) },
  ];
  return commands.register(...defs);
}

export const CHEM_MENU_ITEMS = {
  structure: ['expand-abbreviation', 'contract-abbreviation', '-', 'add-hydrogens', 'remove-hydrogens', '-', 'assign-wedges', { label: 'Enhanced Stereo', items: ['set-stereo-group-abs', 'set-stereo-group-and', 'set-stereo-group-or', '-', 'clear-stereo-group', '-', 'stereo-group-popover'] }, { label: 'Query', items: ['set-atom-list', '-', ...BOND_QUERY_LABELS.map(([q]) => `set-query-bond-${q}`), 'clear-query-bond', '-', 'define-rgroup', 'enumerate-markush', '-', 'copy-smarts', 'export-smarts'] }] as MenuItem[],
  view: ['show-stereo', 'show-stereo-groups', 'show-query-marks'] as MenuItem[],
  analysis: ['compute-properties', '-', 'copy-analysis'] as MenuItem[],
  edit: ['search-substructure', 'copy-smarts'] as MenuItem[],
};
