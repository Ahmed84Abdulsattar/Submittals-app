import type { AnalysisRefused, SyncRun } from '@innovo/contracts';
import { ApiError } from '@/shared/api';
import { refusalMessages } from '../refusal-messages';
import { fileRejectLabels } from './code-labels';

/** What the admin can change in the panel to get past the refusal; null = only another file helps. */
export type FixTarget = 'project' | 'logType';

/** A refusal as the panel shows it: the server's own reason (never a bare "Refused") and what to do. */
export interface Refusal {
  /** The reason as the server wrote it, one entry per problem (row numbers included). */
  reasons: readonly string[];
  advice: string;
  fix: FixTarget | null;
}

const PROJECT_FIXES = new Set(['PROJECT_CODE_MISMATCH', 'PROJECT_CODE_TAKEN', 'PROJECT_ARCHIVED', 'PROJECT_CODE_PLACEHOLDER']);
const LOG_TYPE_FIXES = new Set(['LEGACY_UPLOAD_REFUSED', 'LOG_TYPE_MISMATCH', 'LEGACY_AS_BUILT']);
const PROJECT_FIELDS = new Set(['projectCode', 'projectName']);

const adviceOf = (code: string): string => {
  const table: Record<string, string> = refusalMessages.advice;
  return table[code] ?? refusalMessages.advice.default;
};

function fixOf(code: string, path: string | undefined): FixTarget | null {
  if (PROJECT_FIXES.has(code) || (path !== undefined && PROJECT_FIELDS.has(path))) return 'project';
  if (LOG_TYPE_FIXES.has(code) || path === 'logType') return 'logType';
  return null;
}

/** The analysis refused the file: nothing was stored, so only another (corrected) file helps. */
export function refusalOfAnalysis(refused: AnalysisRefused): Refusal {
  const label = refused.code === 'PROJECT_CODE_PLACEHOLDER' ? null : fileRejectLabels[refused.code];
  const reason = refused.message.trim() || label || refusalMessages.noReason;
  return { reasons: [reason], advice: adviceOf(refused.code), fix: null };
}

/** The import itself answered with a problem (archived project, placeholder code typed, duplicate Ref + Rev...). */
export function refusalOfError(error: unknown): Refusal | null {
  if (!(error instanceof ApiError) || error.problem === null) return null;
  const { code, message } = error.reason;
  const errors = error.problem.errors ?? [];
  // The server's sentence first, then any further problems it listed (each with its row), without repeating one.
  const extra = errors.map((e) => e.message.trim()).filter((text) => text !== '' && text !== message);
  // The placeholder at commit time is the code the admin typed: it can be fixed in the panel.
  const advice = code === 'PROJECT_CODE_PLACEHOLDER' ? refusalMessages.advice.PROJECT_CODE_PLACEHOLDER_TYPED : adviceOf(code);
  return { reasons: [message, ...extra], advice, fix: fixOf(code, errors[0]?.path) };
}

/** The import ran and the file was rejected (REJECTED / FAILED run). */
export function refusalOfRun(run: SyncRun): Refusal | null {
  if (run.status !== 'REJECTED' && run.status !== 'FAILED') return null;
  const r = run.rejectReason;
  if (r === null) return { reasons: [refusalMessages.noReason], advice: refusalMessages.advice.default, fix: null };
  const reason = r.message.trim() || fileRejectLabels[r.code];
  return { reasons: [reason], advice: adviceOf(r.code), fix: fixOf(r.code, undefined) };
}

/**
 * A current-template file is read with the Project Code of its cell C4 (a different typed code is refused), so the
 * project cannot be changed in the panel: only the log type can.
 */
export const reachable = (refusal: Refusal, projectEditable: boolean): Refusal =>
  refusal.fix === 'project' && !projectEditable ? { ...refusal, fix: null } : refusal;
