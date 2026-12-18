import type { Correction } from '@innovo/contracts';
import { inlineLinkClass, type Column } from '@innovo/ui';
import Link from 'next/link';
import { SubmittalRef } from '@/shared/project';
import { describeField, displayField } from '../lib/fields';
import { formatDateTime } from '../lib/labels';
import { registerMessages } from '../messages';

const text = registerMessages.corrections;

type ValueKey = 'excelValue' | 'correctedValue' | 'conflictExcelValue';

/** A value of the correction as the register shows that field. */
export const correctionValue = (c: Correction, pick: ValueKey): string =>
  displayField(describeField(c.rowIdentity.logType, c.field).kind, c[pick]);

export const fieldLabel = (c: Correction): string => describeField(c.rowIdentity.logType, c.field).label;

/** The submittal opened in the register, in its own project and log. */
function submittalHref(c: Correction): string {
  const params = new URLSearchParams({ project: c.projectId, logType: c.rowIdentity.logType, open: c.submittalId });
  return `/submittals?${params.toString()}`;
}

/** The project code, only where the list spans projects. */
export function projectColumns(codeOf: ((projectId: string) => string) | null): Column<Correction>[] {
  if (codeOf === null) return [];
  return [{ id: 'project', header: text.columns.project, width: '5.5rem', cell: (c) => <span className="ui-code-tag">{codeOf(c.projectId)}</span> }];
}

/** Which submittal and which field: how every list starts. */
export const subjectColumns: Column<Correction>[] = [
  {
    id: 'row',
    header: text.columns.submittal,
    width: '12rem',
    wrap: true,
    stack: 'title',
    cell: (c) => (
      // The name starts with the reference that is seen (WCAG 2.5.3); where the link leads is said after it.
      <Link href={submittalHref(c)} className={inlineLinkClass}>
        <SubmittalRef submittalRef={c.rowIdentity.submittalRef} rev={c.rowIdentity.rev} />
        <span className="sr-only">{text.openInRegister}</span>
      </Link>
    ),
  },
  { id: 'field', header: text.columns.field, width: '8rem', wrap: true, cell: fieldLabel },
];

export const reasonColumn: Column<Correction> = { id: 'reason', header: text.columns.reason, wrap: true, cell: (c) => c.reason };

/** Who and when, and where the row sits in the Excel file in use. */
export const originColumns: Column<Correction>[] = [
  { id: 'by', header: text.columns.madeBy, width: '9.5rem', wrap: true, cell: (c) => `${c.createdBy.name}, ${formatDateTime(c.createdAt)}` },
  {
    id: 'place',
    header: text.columns.place,
    width: '7.5rem',
    wrap: true,
    cell: (c) => (c.sheet === null || c.rowNumber === null ? <span className="text-fg-muted">{text.noPlace}</span> : text.place(c.sheet, c.rowNumber)),
  },
];
