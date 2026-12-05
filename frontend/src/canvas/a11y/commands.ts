import type { CommandDef } from '../../commands/registry';
import type { Fragment, Id } from '../../engine/model';
import { t } from '../../i18n';
import { openStructureSummary, summaryText } from '../../ui/structure-summary';
import { toast } from '../../ui/toast';
import { fragmentsTouched, isEmpty } from '../selection';
import type { CanvasA11y } from './controller';
import { describeFragments } from './describe-api';
import { fragmentsInReadingOrder } from './nav';
import { applyPalette, elementPalette } from './palette';
import type { ElementPalette } from '../render/atom';

const PALETTE_CHOICES: ReadonlyArray<[ElementPalette, () => string]> = [
  ['standard', () => t('Standard Colours')],
  ['high-contrast', () => t('High Contrast Colours')],
  ['colour-blind', () => t('Colour-Blind Safe Colours')],
];

export interface A11yCommandDeps {
  a11y: CanvasA11y;
  homeOpen: () => boolean;
}

function scopeFragments(a11y: CanvasA11y): Fragment[] {
  const v = a11y.view;
  const doc = v.doc;
  const s = v.selection();
  if (!isEmpty(s)) {
    const ids = new Set<Id>(fragmentsTouched(s));
    for (const id of s.objects) if (doc.objects[id]?.kind === 'fragment') ids.add(id);
    const picked = [...ids].map((id) => doc.objects[id]).filter((o): o is Fragment => o?.kind === 'fragment' && Object.keys(o.atoms).length > 0);
    if (picked.length) return picked;
  }
  const page = v.page();
  return page ? fragmentsInReadingOrder(doc, page, v.style().bond_length) : [];
}

let pending: AbortController | null = null;

export async function describeStructure(a11y: CanvasA11y): Promise<string | null> {
  const frags = scopeFragments(a11y);
  if (!frags.length) {
    a11y.announcer.announce(t('There is no structure to describe.'));
    return null;
  }
  pending?.abort();
  const ctl = new AbortController();
  pending = ctl;
  try {
    const d = await describeFragments(frags, a11y.view.doc.expansions, ctl.signal);
    if (ctl.signal.aborted) return null;
    const text = summaryText(d);
    a11y.announcer.announce(text);
    openStructureSummary(d);
    return text;
  } catch (e) {
    if (ctl.signal.aborted) return null;
    const msg = e instanceof Error ? e.message : String(e);
    const text = t(`The structure could not be described: ${msg}`);
    a11y.announcer.announce(text, 'assertive');
    toast(text, 'error');
    return null;
  } finally {
    if (pending === ctl) pending = null;
  }
}

export function a11yCommandDefs(deps: A11yCommandDeps): CommandDef[] {
  const { a11y, homeOpen } = deps;
  const open = (): boolean => !!a11y.view.client && !homeOpen();
  const when = 'Open or create a drawing first';
  return [
    {
      id: 'a11y-focus-structure', label: () => t('Focus Structure'), group: 'View', keys: ['Alt+Mod+A'], when, enabled: open,
      description: 'Moves keyboard focus to the drawing and puts the focus ring on an atom. Arrows follow bonds, Tab walks atoms, Ctrl or Alt with arrows walks bonds, Space selects.',
      run: () => a11y.focusStructure(),
    },
    {
      id: 'a11y-describe', label: () => t('Describe Structure'), group: 'View', keys: ['Alt+Mod+S'], when, enabled: open,
      description: 'Speaks and shows a summary of the selected structures, or of the whole page: formula, name, ring systems, functional groups, stereocentres and charge.',
      run: () => describeStructure(a11y),
    },
    {
      id: 'a11y-next-atom', label: () => t('Next Atom'), group: 'View', keys: ['Alt+Mod+]'], when, enabled: open,
      description: 'Moves the keyboard focus to the next atom in reading order and speaks it.',
      run: () => a11y.step(false),
    },
    {
      id: 'a11y-previous-atom', label: () => t('Previous Atom'), group: 'View', keys: ['Alt+Mod+['], when, enabled: open,
      description: 'Moves the keyboard focus to the previous atom in reading order and speaks it.',
      run: () => a11y.step(true),
    },
    ...PALETTE_CHOICES.map(([palette, label]): CommandDef => ({
      id: `element-palette-${palette}`, label, group: 'View', mutates: false,
      description: 'Sets the element colours used when Colour atoms by element is on, for the drawing, pictures and copies, on this device.',
      checked: () => elementPalette() === palette,
      run: () => { applyPalette(palette); },
    })),
  ];
}

export const PALETTE_COMMAND_IDS: readonly string[] = PALETTE_CHOICES.map(([p]) => `element-palette-${p}`);
