import { commands, type CommandDef } from '../commands/registry';
import { t } from '../i18n';
import { nameSource } from '../ui/analysis-name';
import { copyText } from '../ui/dialogs';
import { helmApi, helmDialog, insertHelm } from '../ui/helm-dialog';
import type { TemplateHooks } from '../ui/template-dialog';
import { toast } from '../ui/toast';
import type { ChemHost } from './chem-commands';
import { namedFragments } from './name-commands';

export interface HelmCommandDeps {
  host: ChemHost;
  hooks: TemplateHooks;
  homeOpen(): boolean;
  leaveHome?(): void;
}

const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));

export async function copyHelm(host: ChemHost, fromAgent = false): Promise<string | undefined> {
  const refuse = (text: string): undefined => {
    toast(text, 'error');
    if (fromAgent) throw new Error(text);
    return undefined;
  };
  const doc = host.client?.doc;
  const frags = namedFragments(host);
  const src = doc ? nameSource(doc, frags) : null;
  if (!src) return refuse(t('Draw or select a peptide or nucleic acid to copy as HELM.'));
  let found;
  try {
    found = await helmApi.fromStructure(src);
  } catch (e) {
    return refuse(`${t('HELM could not be written')}: ${errText(e)}`);
  }
  if (!found.ok || !found.helm) return refuse(found.reason ? t(found.reason) : t('FormChem could not write this structure as HELM.'));
  const ok = await copyText(found.helm);
  if (!ok && !fromAgent) return refuse(t('Could not copy to the clipboard'));
  const assumed = found.warnings.find((w) => w.code === 'stereo_assumed');
  toast(assumed ? t(assumed.text) : t('Copied as HELM'));
  const how = found.method ? `${found.method.reader}, ${found.method.monomers}` : 'FormChem HELM';
  return `${ok ? 'Copied' : 'Wrote'} HELM ${found.helm} (${how}; read back to the same structure${found.inchikey ? `, InChIKey ${found.inchikey}` : ''})`
    + found.warnings.map((w) => ` Note: ${w.text}`).join('');
}

export function helmCommandDefs(deps: HelmCommandDeps): CommandDef[] {
  const { host, hooks } = deps;
  const hasStructure = (): boolean => !deps.homeOpen() && namedFragments(host).length > 0;
  return [
    {
      id: 'insert-helm',
      label: () => t('Biopolymer from HELM...'),
      group: 'Insert',
      icon: 'fileText',
      mutates: true,
      description: 'Adds a peptide, nucleic acid or linker written in HELM version 2 notation to the active drawing (a new one when none is open) as atoms, laid out by FormChem, centred in the view and selected, as one undo step. Reads PEPTIDE, RNA and CHEM polymers, connections such as PEPTIDE1,PEPTIDE1,1:R3-6:R3 for disulfides and cyclisation, and empty group and annotation sections, against FormChem\'s own monomer data. With helm it inserts that text; without it opens the Biopolymer from HELM dialog, which validates as you type and shows the formula and masses.',
      params: { helm: { type: 'string', description: 'HELM text to insert; leave it out to open the dialog', example: 'PEPTIDE1{G.G}$$$$V2.0' } },
      run: (p) => {
        deps.leaveHome?.();
        const text = typeof p?.helm === 'string' ? p.helm.trim() : '';
        return text ? insertHelm(text, hooks, true) : helmDialog(hooks);
      },
    },
    {
      id: 'copy-helm',
      label: () => t('Copy as HELM'),
      group: 'Edit',
      icon: 'copy',
      description: 'Copies the selected peptide or nucleic acid (or the structures on the page) as HELM version 2 text. Residues are recognised along the backbone against FormChem\'s monomer data, and the HELM is offered only when it reads back to the same structure; anything else is refused with the reason.',
      when: 'Draw or select a peptide or nucleic acid first',
      enabled: hasStructure,
      run: (p) => copyHelm(host, p !== undefined),
    },
  ];
}

export function registerHelmCommands(deps: HelmCommandDeps): () => void {
  return commands.register(...helmCommandDefs(deps));
}
