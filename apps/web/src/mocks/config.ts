import { devToolsEnabled } from '@/shared/api/config';

/**
 * ALLOW_LOG_EDITS in the mock: the deployment kill switch for Technical Manager corrections (ADR-0012).
 * Default `true`; `NEXT_PUBLIC_ALLOW_LOG_EDITS=false` switches corrections off. Next.js inlines NEXT_PUBLIC_*
 * only when referenced literally like this.
 */
export function parseAllowLogEdits(raw: string | undefined): boolean {
  return raw === undefined || raw === '' ? true : raw.trim().toLowerCase() !== 'false';
}

export const allowLogEditsFromEnv: boolean = parseAllowLogEdits(
  process.env.NEXT_PUBLIC_ALLOW_LOG_EDITS,
);

export { devToolsEnabled };

/** A fraction 0..1 from an environment value; the default when unset or invalid. */
export function parseFraction(raw: string | undefined, fallback: number): number {
  const value = raw === undefined || raw.trim() === '' ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : fallback;
}

/**
 * Safety holds of a sync (ADR-0008 A1): configuration, not a rule. A file that drops more than `manyRemoved` of the live
 * rows, or skips more than `tooManySkipped` of the rows it reads, waits for a user decision.
 */
export const holdThresholds = {
  manyRemoved: parseFraction(process.env.NEXT_PUBLIC_SYNC_MANY_REMOVED, 0.2),
  tooManySkipped: parseFraction(process.env.NEXT_PUBLIC_SYNC_TOO_MANY_SKIPPED, 0.25),
} as const;
