import { planSync, type SyncPlan as ImporterPlan } from '@innovo/importer';
import { holdThresholds } from '../config';
import type { StoredRow } from '../stored';
import type { ParsedFile } from './parsed-file';

/** What applying a parsed file would do to the stored rows (the importer's plan over the mock's stored rows). */
export type SyncPlan = ImporterPlan<StoredRow>;

/**
 * Diffs a parsed file against the rows it replaces (`existing`) and finds the holds that need a user decision.
 * The rules live in `@innovo/importer`; the thresholds come from configuration. `legacyLive` = live legacy rows of the
 * same project and log type (they trigger LEGACY_SWITCH for a unified file).
 */
export const planFile = (
  parsed: ParsedFile,
  existing: readonly StoredRow[],
  legacyLive: number,
): SyncPlan => planSync(existing, parsed, { thresholds: holdThresholds, legacyLive });
