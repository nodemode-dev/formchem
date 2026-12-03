import { fragmentsTouched, isEmpty } from '../canvas/selection';
import { commands, type CommandDef } from '../commands/registry';
import type { FormChemDocument, Fragment, Id } from '../engine/model';
import { namesApi, type NameItem } from '../engine/names-api';
import { t } from '../i18n';
import { currentNameSection, nameSource } from '../ui/analysis-name';
import { copyText } from '../ui/dialogs';
import { insertName, methodLabel, nameDialog } from '../ui/name-dialog';
import type { TemplateHooks } from '../ui/template-dialog';
import { toast } from '../ui/toast';
import type { ChemHost } from './chem-commands';

export interface NameCommandDeps {
  host: ChemHost;
  hooks: TemplateHooks;
  homeOpen(): boolean;
  leaveHome?(): void;
}

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

function fragmentsIn(doc: FormChemDocument, ids: Iterable<Id>, out: Fragment[] = [], seen = new Set<Id>()): Fragment[] {
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const o = doc.objects[id];
    if (o?.kind === 'fragment' && Object.keys(o.atoms).length) out.push(o);
    else if (o?.kind === 'group') fragmentsIn(doc, o.children, out, seen);
  }
  return out;
}

export function namedFragments(host: ChemHost): Fragment[] {
  const doc = host.client?.doc;
  if (!doc) return [];
  const sel = host.selection();
  if (!isEmpty(sel)) {
    const picked = fragmentsIn(doc, [...fragmentsTouched(sel), ...sel.objects]);
    if (picked.length) return picked;
  }
  return fragmentsIn(doc, host.page()?.order ?? []);
}

function pick(names: NameItem[], kind: unknown): NameItem | undefined {
  if (kind === 'trivial' || kind === 'systematic') return names.find((n) => n.kind === kind);
  return names[0];
}

export async function copyName(host: ChemHost, kind?: unknown, fromAgent = false): Promise<string | undefined> {
  const refuse = (text: string): undefined => {
    toast(text, 'error');
    if (fromAgent) throw new Error(text);
    return undefined;
  };
  const doc = host.client?.doc;
  const frags = namedFragments(host);
  const src = doc ? nameSource(doc, frags) : null;
  if (!src) return refuse(t('Draw or select a structure to name.'));
  const shown = currentNameSection()?.current();
  let found = shown && frags.length === 1 && kind === undefined ? shown : null;
  if (!found) {
    try {
      found = await namesApi.toName(src);
    } catch (e) {
      return refuse(`${t('Names could not be computed')}: ${errText(e)}`);
    }
  }
  const item = pick(found.names, kind);
  if (!item) return refuse(found.reason ? t(found.reason) : t('FormChem has no name for this structure.'));
  const ok = await copyText(item.text);
  if (!ok && !fromAgent) return refuse(t('Could not copy to the clipboard'));
  toast(`${t('Copied name')}: ${item.text}`);
  return `${ok ? 'Copied' : 'Named'} "${item.text}" (${item.kind}, ${methodLabel(item.method)}, ${item.confidence} confidence, ${found.engine} ${found.version})`;
}

export function nameCommandDefs(deps: NameCommandDeps): CommandDef[] {
  const { host, hooks } = deps;
  const hasStructure = (): boolean => !deps.homeOpen() && namedFragments(host).length > 0;
  return [
    {
      id: 'insert-name',
      label: () => t('Structure from Name...'),
      group: 'Insert',
      icon: 'fileText',
      mutates: true,
      description: 'Adds the structure of a chemical name (a common name such as aspirin or DMSO, or a systematic name such as 2-methylpropan-1-ol) to the active drawing (a new one when none is open), centred in the view, selected, as one undo step. Names are read offline: FormChem\'s dictionary first, then its systematic name parser; the answer gives the method, confidence and version. With name it inserts that name; without it opens the Structure from Name dialog.',
      params: { name: { type: 'string', description: 'Chemical name to insert; leave it out to open the dialog', example: '2-methylpropan-1-ol' } },
      run: (p) => {
        deps.leaveHome?.();
        const name = typeof p?.name === 'string' ? p.name.trim() : '';
        return name ? insertName(name, hooks, true) : nameDialog(hooks);
      },
    },
    {
      id: 'copy-name',
      label: () => t('Copy Name'),
      group: 'Edit',
      icon: 'copy',
      description: 'Copies the name of the selected structure (or of the structures on the page) as plain text: the common name when FormChem knows one, otherwise its systematic name, which is only offered when it reads back to the same structure.',
      params: { kind: { type: 'string', description: 'trivial or systematic to choose which name to copy; leave it out for the first one', example: 'systematic' } },
      when: 'Draw or select a structure first',
      enabled: hasStructure,
      run: (p) => copyName(host, p?.kind, typeof p?.kind === 'string'),
    },
  ];
}

export function registerNameCommands(deps: NameCommandDeps): () => void {
  return commands.register(...nameCommandDefs(deps));
}
