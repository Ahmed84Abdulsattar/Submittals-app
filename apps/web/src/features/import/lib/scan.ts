import type { AnalysisMappingRequired, AnalysisReady, UploadAnalysis } from '@innovo/contracts';
import { flowMessages } from '../flow-messages';
import { scanMessages as m } from '../scan-messages';

/**
 * The live scan of the upload panel (v4 §14.3 "Import hub + upload panel"): the importer's stages, in order. The
 * analysis answers in one response, so every stage after the first resolves from that answer, one step at a time,
 * and the whole sequence adds at most `SCAN_BUDGET_MS` to the parse (never artificial waiting before the answer).
 */
export type StageId = 'workbook' | 'format' | 'logType' | 'project' | 'counts';
export type StageState = 'waiting' | 'active' | 'done';

export interface ScanStage {
  id: StageId;
  label: string;
  state: StageState;
  /** What the stage found; null until it is done. */
  value: string | null;
}

export const STAGE_IDS: readonly StageId[] = ['workbook', 'format', 'logType', 'project', 'counts'];
export const SCAN_BUDGET_MS = 400;
export const SCAN_STEP_MS = SCAN_BUDGET_MS / STAGE_IDS.length;

type Analysed = AnalysisReady | AnalysisMappingRequired;

/** Every row the importer looked at: imported, held for review, skipped and MEP-excluded. */
export const rowsRead = (a: AnalysisReady): number =>
  a.counts.rows + a.counts.toReview + a.counts.skipped + a.counts.mepExcluded;

function projectValue(a: Analysed): string {
  const p = a.project;
  if (p === null || p.code === null) return m.noCode;
  const label = `${p.code} ${p.name ?? ''}`.trim();
  return p.exists ? label : m.newProject(label);
}

function valueOf(id: StageId, a: Analysed): string {
  switch (id) {
    case 'workbook':
      return a.outcome === 'READY' ? m.rowsRead(rowsRead(a)) : m.sheets(a.sheets.length, a.sheet);
    case 'format':
      return flowMessages.summary.formats[a.format];
    case 'logType':
      return flowMessages.summary.logTypes[a.logType];
    case 'project':
      return projectValue(a);
    case 'counts':
      return a.outcome === 'READY' ? m.toImport(a.counts.rows) : m.mapColumns;
  }
}

const stateAt = (index: number, revealed: number): StageState =>
  index < revealed ? 'done' : index === revealed ? 'active' : 'waiting';

/**
 * The stages as the panel shows them. Before the answer (`analysis` undefined) the first stage is active. After it,
 * `revealed` stages are done with their values. A refused file is not scanned (the refusal says what was wrong).
 */
export function scanStages(analysis: UploadAnalysis | undefined, revealed: number): ScanStage[] {
  const a = analysis === undefined || analysis.outcome === 'REFUSED' ? null : analysis;
  return STAGE_IDS.map((id, index) => {
    const state = a === null ? stateAt(index, 0) : stateAt(index, revealed);
    return { id, label: m.stages[id], state, value: a !== null && state === 'done' ? valueOf(id, a) : null };
  });
}
