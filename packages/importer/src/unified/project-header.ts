import { isPlaceholderProjectCode, sameProjectCode } from '@innovo/domain';
import { cellText } from '../cells';
import type { Cell, Grid } from '../sheet-reader';
import type { MappingProfile } from './profile';
import { parseInteger } from './values';
import type { FileRejection, FileWarning, ProjectHeader, ReviewDays } from './types';

/** "C4" -> cell of the grid. */
function cellAt(grid: Grid, ref: string): Cell {
  const match = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!match) return null;
  const column = [...(match[1] ?? '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  return grid.rows[Number(match[2]) - 1]?.[column] ?? null;
}

const text = (grid: Grid, ref: string): string | null => cellText(cellAt(grid, ref));

function reviewDays(grid: Grid, ref: string): number | null {
  const parsed = parseInteger(cellAt(grid, ref));
  return parsed.kind === 'value' && parsed.value >= 1 ? parsed.value : null;
}

export function readProjectHeader(grid: Grid, profile: MappingProfile): ProjectHeader {
  const cells = profile.projectCells;
  const rev0 = reviewDays(grid, cells.reviewDaysRev0);
  const resubmission = reviewDays(grid, cells.reviewDaysResubmission);
  return {
    name: text(grid, cells.name),
    code: text(grid, cells.code),
    client: text(grid, cells.client),
    consultant: text(grid, cells.consultant),
    mainContractor: text(grid, cells.mainContractor),
    reviewDays: rev0 !== null && resubmission !== null ? { rev0, resubmission } : null,
  };
}


/** File-level checks on the header cells: rejections (code / review days) and warnings (placeholder code, shifted layout). */
export function checkProjectHeader(
  grid: Grid,
  profile: MappingProfile,
  header: ProjectHeader,
  expectedProjectCode: string | undefined,
): { rejection: FileRejection } | { rejection: null; warnings: FileWarning[]; reviewDays: ReviewDays } {
  const warnings: FileWarning[] = [];
  const cells = profile.projectCells;
  if (header.code === null) {
    return { rejection: { code: 'PROJECT_CODE_MISSING', message: `Project Code (${cells.code}) is empty` } };
  }
  if (expectedProjectCode !== undefined && !sameProjectCode(header.code, expectedProjectCode)) {
    return {
      rejection: { code: 'PROJECT_CODE_MISMATCH', message: `This file belongs to project ${header.code} (cell ${cells.code}). Upload it to that project or correct cell ${cells.code}.` },
    };
  }
  if (header.reviewDays === null) {
    const message = `Review days (${cells.reviewDaysRev0} Rev 0, ${cells.reviewDaysResubmission} Resubmission) must be whole numbers of 1 or more`;
    return { rejection: { code: 'REVIEW_DAYS_INVALID', message } };
  }
  if (isPlaceholderProjectCode(header.code)) {
    warnings.push({ code: 'PROJECT_CODE_PLACEHOLDER', message: `Project Code "${header.code}" looks like the template placeholder` });
  }
  const rev0Label = text(grid, cells.reviewDaysRev0Label) ?? '';
  const resubmissionLabel = text(grid, cells.reviewDaysResubmissionLabel) ?? '';
  if (!/rev\s*0/i.test(rev0Label) || !/resubmission/i.test(resubmissionLabel)) {
    warnings.push({ code: 'HEADER_CELL_LABEL_MISMATCH', message: 'Labels next to the review-day cells are not as in the template; the layout may have shifted' });
  }
  return { rejection: null, warnings, reviewDays: header.reviewDays };
}
