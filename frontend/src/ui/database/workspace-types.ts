import type { HitList, Info, Query } from '../../engine/database-api';

export interface DbContext {
  info(): Info | null;
  hitlist(): number | null;
  selection(): string[];
  showHitlist(id: number | null): void;
  openRecord(uid: string): void;
  runQuery(query: Query, within?: number | null, name?: string): Promise<HitList | null>;
  onChange(fn: (info: Info | null) => void): () => void;
}

export interface DbPane {
  show(): void;
  hide(): void;
  setDb(info: Info | null): void;
  setHitlist?(id: number | null): void;
  dispose?(): void;
}

export interface DbViewSpec {
  id: string;
  label: string;
  icon: string;
  order: number;
  mount(host: HTMLElement, ctx: DbContext): DbPane;
}

export interface DbSidebarSpec {
  id: string;
  label: string;
  order: number;
  mount(host: HTMLElement, ctx: DbContext): DbPane;
}

export interface DbToolbarSpec {
  id: string;
  order: number;
  mount(host: HTMLElement, ctx: DbContext): DbPane;
}

export interface DatabaseWorkspace {
  open(info: Info): void;
  close(): void;
  show(): void;
  hide(): void;
  visible(): boolean;
  showView(id: string): void;
  current(): Info | null;
  context(): DbContext;
  registerView(spec: DbViewSpec): void;
  registerSidebar(spec: DbSidebarSpec): void;
  registerToolbar(spec: DbToolbarSpec): void;
}
