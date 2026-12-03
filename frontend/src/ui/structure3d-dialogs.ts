import type { LigandInfo } from '../engine/three-api';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, q, setDisabled, setText } from './dom';

export type File3dFormat = 'mol' | 'sdf' | 'pdb' | 'xyz';
export interface File3dAsk { format: File3dFormat; all: boolean }

const FORMATS: readonly [File3dFormat, string][] = [
  ['sdf', 'SD File (.sdf)'],
  ['mol', 'MDL Molfile (.mol)'],
  ['pdb', 'PDB (.pdb)'],
  ['xyz', 'XYZ (.xyz)'],
];

class Export3dDialog extends Dialog {
  private readonly format = el<HTMLSelectElement>('<select class="fc-input"></select>');
  private readonly all = el<HTMLInputElement>('<input type="checkbox" checked>');
  private readonly note = el('<p class="fc-note"></p>');
  private resolve: ((v: File3dAsk | null) => void) | null = null;
  private count = 1;

  constructor() {
    super(t('Export 3D Structure'), 400);
    for (const [key, label] of FORMATS) {
      const o = el<HTMLOptionElement>('<option></option>');
      o.value = key;
      setText(o, t(label));
      this.format.appendChild(o);
    }
    this.field(t('Format'), this.format);
    const every = el('<label class="fc-check"><span></span></label>');
    every.prepend(this.all);
    setText(q(every, 'span'), t('Every conformer (SDF records, PDB models, XYZ frames)'));
    this.body.appendChild(every);
    this.body.appendChild(this.note);
    this.format.addEventListener('change', () => this.sync());
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.button(t('Export'), 'primary', () => this.finish({ format: this.format.value as File3dFormat, all: this.all.checked && this.format.value !== 'mol' }));
    this.onClose = () => this.finish(null);
  }

  ask(count: number): Promise<File3dAsk | null> {
    this.resolve?.(null);
    this.count = count;
    this.format.value = count > 1 ? 'sdf' : 'mol';
    this.sync();
    this.open(this.format);
    return new Promise((r) => { this.resolve = r; });
  }

  private sync(): void {
    const single = this.format.value === 'mol' || this.count < 2;
    setDisabled(this.all, single);
    setText(this.note, this.count === 1 ? t('1 conformer stored; every hydrogen is written with its 3D position.') : t(`${this.count} conformers stored; every hydrogen is written with its 3D position.`));
  }

  private finish(v: File3dAsk | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

class LigandDialog extends Dialog {
  private readonly pick = el<HTMLSelectElement>('<select class="fc-input" translate="no"></select>');
  private resolve: ((v: string | null) => void) | null = null;

  constructor() {
    super(t('Extract Ligand'), 420);
    this.field(t('Ligand'), this.pick);
    const note = el('<p class="fc-note"></p>');
    setText(note, t('The ligand becomes a 2D structure beside the model, with its coordinates from the file kept as its conformer.'));
    this.body.appendChild(note);
    this.button(t('Cancel'), 'ghost', () => this.finish(null));
    this.button(t('Extract'), 'primary', () => this.finish(this.pick.value || null));
    this.onClose = () => this.finish(null);
  }

  ask(ligands: LigandInfo[], chosen: string | undefined): Promise<string | null> {
    this.resolve?.(null);
    this.pick.replaceChildren(...ligands.map((l) => {
      const o = el<HTMLOptionElement>('<option></option>');
      o.value = l.key;
      setText(o, `${l.key}${l.name ? `  ${l.name}` : ''} (${l.atoms})`);
      return o;
    }));
    if (chosen && ligands.some((l) => l.key === chosen)) this.pick.value = chosen;
    this.open(this.pick);
    return new Promise((r) => { this.resolve = r; });
  }

  private finish(v: string | null): void {
    const r = this.resolve;
    this.resolve = null;
    if (this.isOpen) this.close();
    r?.(v);
  }
}

let exportDialog: Export3dDialog | null = null;
let ligandDialog: LigandDialog | null = null;

export function askFile3d(conformers: number): Promise<File3dAsk | null> {
  exportDialog ??= new Export3dDialog();
  return exportDialog.ask(conformers);
}

export function askLigand(ligands: LigandInfo[], chosen?: string): Promise<string | null> {
  ligandDialog ??= new LigandDialog();
  return ligandDialog.ask(ligands, chosen);
}
