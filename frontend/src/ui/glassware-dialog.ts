import { commands, type CommandDef } from '../commands/registry';
import { session } from '../engine/session';
import { t } from '../i18n';
import { get } from '../io/api';
import { Dialog } from './dialogs';
import { el, qa, setClass, setHidden, setText } from './dom';
import { fillThumb, placeTemplateOps, templateCard, type TemplateHooks, type TemplateInsert, type TemplateItem } from './template-dialog';
import { toast } from './toast';

interface GlasswareLibrary { templates: TemplateItem[] }

const LIST_URL = '/api/glassware?objects=1';
const ITEM_URL = (id: string): string => `/api/glassware/${encodeURIComponent(id)}`;

let library: Promise<TemplateItem[]> | null = null;

export function loadGlassware(force = false): Promise<TemplateItem[]> {
  if (!library || force) {
    library = get<Partial<GlasswareLibrary>>(LIST_URL).then((raw) => (Array.isArray(raw.templates) ? raw.templates.filter((x) => x && typeof x.id === 'string' && !x.error) : []));
    library.catch(() => { library = null; });
  }
  return library;
}

export async function insertGlassware(id: string, hooks: TemplateHooks = {}, fromAgent = false): Promise<string | undefined> {
  const refuse = (text: string): undefined => {
    toast(text, 'error');
    if (fromAgent) throw new Error(text);
    return undefined;
  };
  let found: TemplateInsert;
  try {
    found = await get<TemplateInsert>(ITEM_URL(id));
  } catch (e) {
    return refuse(`${t('Could not load the glassware drawing')}: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!Array.isArray(found.objects) || !found.objects.length || !Array.isArray(found.order)) return refuse(t('The glassware drawing is empty.'));
  let created = '';
  const c = session.active ?? await session.create(hooks.createOptions?.() ?? {}).catch((e: unknown) => { created = e instanceof Error ? e.message : String(e); return null; });
  if (!c) return refuse(`${t('Could not create a drawing')}: ${created}`);
  const placed = placeTemplateOps(c, found, hooks.placement?.(c) ?? null);
  if (!placed) return refuse(t('The drawing has no page to insert into.'));
  let errors: string[] = [];
  const off = c.on((e) => { if (e.type === 'rejected') errors = e.errors; });
  const tx = c.commit(`${t('Insert Glassware')}: ${found.name}`, placed.ops);
  off();
  if (!tx) return refuse(`${t('Could not insert the glassware drawing')}: ${errors[0] ?? ''}`);
  return `Inserted glassware ${found.name} (${found.order.join(', ')}) into "${c.title || 'Untitled'}" (${c.id}) as one undo step`;
}

class GlasswareDialog extends Dialog {
  private readonly grid = el('<div class="fc-tl-grid" role="list"></div>');
  private readonly status = el('<p class="fc-tl-status" aria-live="polite"></p>');
  private readonly items = new Map<string, TemplateItem>();
  private built = false;
  private busy = false;
  hooks: TemplateHooks = {};

  constructor() {
    super(t('Insert Glassware'), 620);
    setClass(this.frame, 'fc-tl-dialog', true);
    const scroll = el('<div class="fc-tl-scroll"></div>');
    scroll.append(this.grid, this.status);
    this.body.append(scroll);
    setText(this.status, t('Loading glassware...'));
    this.grid.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-tl-id]');
      if (card?.dataset.tlId) void this.pick(card.dataset.tlId);
    });
  }

  show(hooks: TemplateHooks): void {
    this.hooks = hooks;
    this.open();
    if (!this.built) void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.build(await loadGlassware());
    } catch (e) {
      setText(this.status, `${t('Could not load the glassware')}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private build(list: TemplateItem[]): void {
    this.built = true;
    const frag = document.createDocumentFragment();
    for (const item of list) {
      this.items.set(item.id, item);
      const card = templateCard(item);
      fillThumb(card, item);
      frag.appendChild(card);
    }
    this.grid.appendChild(frag);
    setText(this.status, list.length ? '' : t('No glassware drawings were found.'));
    setHidden(this.status, list.length > 0);
    const first = qa<HTMLElement>(this.grid, '.fc-tl-card')[0];
    first?.focus();
  }

  private async pick(id: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    setClass(this.grid, 'is-busy', true);
    try {
      const done = await insertGlassware(id, this.hooks);
      if (done) this.close();
    } finally {
      this.busy = false;
      setClass(this.grid, 'is-busy', false);
    }
  }
}

let dialog: GlasswareDialog | null = null;

export function openGlasswareDialog(hooks: TemplateHooks = {}): void {
  dialog ??= new GlasswareDialog();
  dialog.show(hooks);
}

export interface GlasswareCommandDeps {
  hooks: TemplateHooks;
  homeOpen(): boolean;
  leaveHome(): void;
}

export function glasswareCommandDefs(d: GlasswareCommandDeps): CommandDef[] {
  return [{
    id: 'insert-glassware', label: () => t('Glassware...'), group: 'Insert', icon: 'flask', mutates: true,
    description: 'Opens the glassware gallery (flasks, beakers, funnels, condenser and other apparatus drawn as editable vector groups); with id it inserts that drawing centred in the view of the active drawing, or a new one, as one undo step. GET /api/glassware lists the ids.',
    params: { id: { type: 'string', description: 'Glassware id from GET /api/glassware, such as round-bottom-flask or beaker; leave it out to open the gallery', example: 'round-bottom-flask' } },
    run: (params) => {
      const id = typeof params?.id === 'string' ? params.id : undefined;
      if (d.homeOpen() && (id || session.active)) d.leaveHome();
      return id ? insertGlassware(id, d.hooks, true) : openGlasswareDialog(d.hooks);
    },
  }];
}

export function registerGlasswareCommands(d: GlasswareCommandDeps): () => void {
  return commands.register(...glasswareCommandDefs(d));
}
