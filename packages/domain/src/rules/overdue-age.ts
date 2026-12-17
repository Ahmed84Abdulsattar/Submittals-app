/** How long the consultant is late, in Overdue Days; `to: null` = and more. Together the ages hold every overdue row. */
export interface OverdueAge {
  readonly from: number;
  readonly to: number | null;
}

export const OVERDUE_AGES: readonly OverdueAge[] = [
  { from: 1, to: 7 },
  { from: 8, to: 14 },
  { from: 15, to: 30 },
  { from: 31, to: null },
];

interface OverdueFields {
  readonly overdueDays: number;
  readonly withConsultant: boolean;
}

/**
 * What the Overdue tile counts: Overdue Days above zero on a row that is with the consultant. A value left on a returned
 * row never counts. With an age, only the rows that are that late.
 */
export function isOverdueWithin(row: OverdueFields, { from, to }: OverdueAge = { from: 1, to: null }): boolean {
  return row.withConsultant && row.overdueDays > 0 && row.overdueDays >= from && (to === null || row.overdueDays <= to);
}
