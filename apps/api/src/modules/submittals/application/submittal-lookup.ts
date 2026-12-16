import type { SubmittalRefOf } from '@innovo/domain';

export interface FoundSubmittal extends SubmittalRefOf {
  /** The latest revision. */
  readonly submittalId: string;
  readonly title: string | null;
}

/**
 * Public read port of `submittals` (exported from index.ts): a submittal by its Ref., for modules that point to one
 * (`issues`, ADR-0017 A2). Only rows the signed-in user may read and that are still in their log.
 */
export abstract class SubmittalLookup {
  /** One entry per Ref. found, spelled as in the log. */
  abstract byRef(refs: readonly SubmittalRefOf[]): Promise<readonly FoundSubmittal[]>;
  /** The Ref. of one row, whatever its revision; null when there is no such row. */
  abstract refOf(submittalId: string): Promise<SubmittalRefOf | null>;
}
