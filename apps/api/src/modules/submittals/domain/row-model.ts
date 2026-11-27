import type {
  Correction,
  EffectiveRow,
  EvaluatedRow,
  LogType,
  SubmittalRowData,
} from '@innovo/domain';

/** The computed read model kept on the row (ADR-0009): rebuilt from the effective values on every sync and correction. */
export interface ReadModel {
  readonly revisionState: 'L' | 'S' | 'X';
  readonly status: string | null;
  readonly discipline: string | null;
  readonly groupName: string | null;
}

/**
 * A stored log row as read from the database: the values AS READ FROM EXCEL (ADR-0012: corrections are a separate
 * layer), plus where it sits in its file and its lifecycle. Timestamps are ISO strings (no framework types here).
 */
export interface StoredRow {
  readonly id: string;
  readonly projectId: string;
  /** `rowKeyOf` at import time: the idempotent upsert key (ADR-0007 section 7). */
  readonly rowKey: string;
  readonly data: SubmittalRowData;
  readonly sourceFile: { readonly id: string; readonly name: string };
  readonly sheet: string;
  /** Row warning codes of the last sync. */
  readonly warnings: readonly string[];
  /** D33: accepted from the review list although mandatory values are missing. */
  readonly acceptedWithMissingData?: boolean;
  /** What the row currently stores as its computed columns (compared to the fresh ones to skip needless writes). */
  readonly readModel: ReadModel;
  readonly removedAt: string | null;
  readonly retiredAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** A stored row with its effective values (corrections applied) and every calculated column. */
export interface RowView {
  readonly stored: StoredRow;
  readonly effective: EffectiveRow;
  readonly ev: EvaluatedRow;
  /** Corrections in effect for this row (ACTIVE or CONFLICT). */
  readonly inEffect: readonly Correction[];
}

/** Stable identity of a row that corrections, comments and attachments hang off. */
export interface RowIdentity {
  readonly logType: LogType;
  readonly submittalRef: string;
  readonly rev: number;
}
