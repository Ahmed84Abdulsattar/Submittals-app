import {
  ImportProjectCodeSchema,
  LEGACY_LOG_TYPES,
  LOG_TYPES,
  type AnalysisBlockedReason,
  type AnalysisMappingRequired,
  type AnalysisReady,
  type CommitImport,
  type ImportMapping,
  type LogType,
  type OlderThanInUse,
} from '@innovo/contracts';
import { flowMessages } from '../flow-messages';

const s = flowMessages.summary;

/** What the user may still edit before importing; detected values are the starting point. */
export interface Draft {
  logType: LogType;
  code: string;
  name: string;
}

type Analysed = AnalysisReady | AnalysisMappingRequired;

export function draftOf(a: Analysed): Draft {
  const project = a.project;
  return { logType: a.logType, code: project?.code ?? '', name: project?.name ?? '' };
}

/** The log types a file may be imported as: As Built has no old-format importer (D41), so old-format files get SD and MS. */
export const logTypeChoices = (a: Analysed): readonly LogType[] =>
  a.format === 'LEGACY' ? LEGACY_LOG_TYPES : LOG_TYPES;

/** The chosen select value as a log type this file may take; anything else keeps the current one. */
export const toLogType = (a: Analysed, value: string, current: LogType): LogType =>
  logTypeChoices(a).find((t) => t === value) ?? current;

/** Old-format files and files without a code take the typed Project Code; a current-template file keeps its cell C4. */
export const projectEditable = (a: Analysed): boolean =>
  a.format === 'LEGACY' || a.project?.code == null;

/** The Project Code was typed or changed, so "existing" no longer describes it. */
export const codeChanged = (a: Analysed, draft: Draft): boolean =>
  a.project === null || a.project.code !== draft.code.trim();

export const projectExists = (a: Analysed, draft: Draft): boolean =>
  a.project !== null && a.project.exists && !codeChanged(a, draft);

export interface DraftErrors {
  code?: string;
  name?: string;
}

/** Field errors of the editable project values (the commit uses the same code rule as the API). */
export function checkDraft(a: Analysed, draft: Draft): DraftErrors {
  const errors: DraftErrors = {};
  if (draft.code.trim() === '') errors.code = s.codeRequired;
  else if (!ImportProjectCodeSchema.safeParse(draft.code).success) errors.code = s.codeInvalid;
  return errors;
}

export function commitInput(a: Analysed, draft: Draft, mapping?: ImportMapping): CommitImport {
  // A new project always gets a name: the detected one, else the Project Code (the backend requires it).
  const name = draft.name.trim() || draft.code.trim();
  return {
    logType: draft.logType,
    projectCode: draft.code.trim(),
    ...(name !== '' && !projectExists(a, draft) ? { projectName: name } : {}),
    ...(mapping ? { mapping } : {}),
  };
}

/**
 * The server's block of a READY analysis (archived project, log switched to the unified file). It names the project of
 * the file: for an old-format file a different typed Project Code lifts it (the commit judges that project).
 */
export function serverBlock(a: Analysed, draft: Draft): AnalysisBlockedReason | null {
  if (a.outcome !== 'READY' || a.blockedReason === undefined) return null;
  return codeChanged(a, draft) ? null : a.blockedReason;
}

/** The file in use that this upload is older than; a changed Project Code or log type makes it another log. */
export const olderFile = (a: AnalysisReady, draft: Draft): OlderThanInUse | null =>
  codeChanged(a, draft) || draft.logType !== a.logType ? null : (a.olderThanInUse ?? null);

const sentence = (text: string): string =>
  /[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;

/** Why the caller cannot commit this analysis, in words; null when they can. */
export function blockedReason(a: Analysed, draft: Draft): string | null {
  const block = serverBlock(a, draft);
  if (block !== null) return `${sentence(block.message)} ${flowMessages.blockedAdvice[block.code]}`;
  // A lifted block: canCommit=false was the block's, the commit decides for the typed project.
  if (a.outcome === 'READY' && a.blockedReason !== undefined) return null;
  if (a.canCommit) return null;
  if (a.format === 'LEGACY') return flowMessages.blocked.legacy;
  return flowMessages.blocked.newProject(draft.code.trim() || '');
}

export const importLabel = (rows: number): string =>
  rows > 0 ? flowMessages.submit(rows) : flowMessages.submitEmpty;
