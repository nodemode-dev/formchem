import type { FieldValue, Info, Row } from '../../engine/database-api';
import { t } from '../../i18n';
import type { RecordSource } from './record-source';
import type { DbSelection } from './selection';
import type { DbContext, DbPane } from './workspace-types';

export interface DbInternal extends DbContext {
  readonly source: RecordSource;
  readonly sel: DbSelection;
  current(): Info | null;
  readonly(): boolean;
  editValue(uid: string, field: string, value: FieldValue): Promise<boolean>;
  selectAll(): Promise<void>;
  deleteSelected(): Promise<void>;
  rowFor(uid: string): Row | undefined;
  refreshInfo(): Promise<void>;
}

export interface BuiltinPane extends DbPane {
  key?(e: KeyboardEvent): boolean;
  reveal?(uid: string): void;
}

export const errText = (e: unknown): string => t(e instanceof Error ? e.message : String(e));
