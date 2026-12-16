import { createContext, useContext } from 'react';
import type { Column } from './types';

/** True inside a DataTable with `stacked`: its rows become stacked blocks below 640 px (data-table.css). */
export const StackContext = createContext(false);

type TableRole = 'table' | 'rowgroup' | 'row' | 'columnheader' | 'rowheader' | 'cell';

/**
 * The stacked layout changes the CSS display of the table's elements, which makes some browsers drop the table
 * semantics; naming the roles keeps them. Undefined for a table that never stacks (its elements have them already).
 */
export function useStackRole(role: TableRole): TableRole | undefined {
  return useContext(StackContext) ? role : undefined;
}

/** The column that heads a stacked row: the one marked `stack: 'title'`, else the first. */
export function stackTitleId<Row>(columns: readonly Column<Row>[]): string | undefined {
  return (columns.find((c) => c.stack === 'title') ?? columns.find((c) => c.stack !== 'hide'))?.id;
}

/** What a body cell carries for the stacked layout: its column name as the line's label, and its part in the block. */
export function stackCellProps<Row>(column: Column<Row>, titleId: string | undefined, stacked: boolean) {
  if (!stacked) return {};
  return { 'data-label': column.header, 'data-stack': column.id === titleId ? 'title' : column.stack };
}
