import { Button } from '../button/button';
import { Select } from '../select/select';
import type { PaginationState } from './types';

const DEFAULT_SIZES = [25, 50, 100] as const;
const number = new Intl.NumberFormat('en-GB');

export interface PaginationProps extends PaginationState {
  /** Show "Showing 1 to N of N" (default true). Hidden, the page controls move to the inline end. */
  showSummary?: boolean;
  className?: string;
}

function PageSizeSelect({ pageSize, sizes, onChange }: PageSizeProps) {
  return (
    <Select
      label="Rows per page"
      hideLabel
      value={String(pageSize)}
      onChange={(e) => onChange(Number(e.currentTarget.value))}
      options={sizes.map((s) => ({ value: String(s), label: `${s} per page` }))}
    />
  );
}

interface PageSizeProps {
  pageSize: number;
  sizes: readonly number[];
  onChange: (size: number) => void;
}

interface PageNavProps {
  page: number;
  pages: number;
  onPageChange: (page: number) => void;
}

function PageNav({ page, pages, onPageChange }: PageNavProps) {
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        icon="chevron-left"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Previous
      </Button>
      <span className="px-1 text-fg-muted">
        Page {number.format(page)} of {number.format(pages)}
      </span>
      <Button
        variant="secondary"
        size="sm"
        trailingIcon="chevron-right"
        disabled={page >= pages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </Button>
    </>
  );
}

/** "Showing 1 to 50 of 1,695", previous / next, and an optional page-size select. */
export function Pagination(props: PaginationProps) {
  const { page, pageSize, total, pageSizeOptions, onPageChange, onPageSizeChange } = props;
  const { showSummary = true } = props;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-row px-4 py-3 text-sm"
    >
      {showSummary && (
        <p aria-live="polite" className="text-fg-muted">
          Showing {number.format(from)} to {number.format(to)} of {number.format(total)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 ms-auto">
        {onPageSizeChange && (
          <PageSizeSelect
            pageSize={pageSize}
            sizes={pageSizeOptions ?? DEFAULT_SIZES}
            onChange={onPageSizeChange}
          />
        )}
        <PageNav page={page} pages={pages} onPageChange={onPageChange} />
      </div>
    </nav>
  );
}
