import { DEFAULT_LOG_TYPE, ReportFilterBar, SearchField } from '@/shared/filters';
import { lessonsMessages as m } from '../messages';

/** Lessons are company-wide (D46): no project filter, only the search and the date range. */
export interface LessonFilters {
  q: string;
  dateFrom: string;
  dateTo: string;
}

export const noFilters: LessonFilters = { q: '', dateFrom: '', dateTo: '' };

export const hasFilters = (f: LessonFilters): boolean => Object.values(f).some((v) => v !== '');

/** Date range is only usable when it is ordered; the API answers 400 otherwise. */
export const rangeIsValid = (f: LessonFilters): boolean => f.dateFrom === '' || f.dateTo === '' || f.dateFrom <= f.dateTo;

interface LessonsToolbarProps {
  filters: LessonFilters;
  onChange: (patch: Partial<LessonFilters>) => void;
  onClear: () => void;
}

const SEARCH_CHIP = 'q';

/**
 * The shared filter bar (one row: date range, search; active filters as removable chips). Lessons have no project
 * (D46), log type or dimension filters, so only the date range is asked for; the inline search (flex 1, `/` focuses it)
 * takes the rest of the row.
 */
export function LessonsToolbar({ filters, onChange, onClear }: LessonsToolbarProps) {
  return (
    <ReportFilterBar
      // The bar's filters always carry a log (D40); Lessons have none and the Log field is not asked for, so it is unused.
      filters={{ logType: DEFAULT_LOG_TYPE, from: filters.dateFrom || undefined, to: filters.dateTo || undefined }}
      options={undefined}
      fields={['dateRange']}
      onChange={(patch) => {
        if ('from' in patch) onChange({ dateFrom: patch.from ?? '' });
        if ('to' in patch) onChange({ dateTo: patch.to ?? '' });
      }}
      onClear={onClear}
      search={<SearchField value={filters.q.trim()} label={m.filters.search} placeholder={m.filters.searchPlaceholder} onSearch={(q) => onChange({ q: q ?? '' })} />}
      extraChips={filters.q.trim() === '' ? [] : [{ id: SEARCH_CHIP, label: m.filters.searchChip, value: filters.q.trim() }]}
      onRemoveExtra={() => onChange({ q: '' })}
    />
  );
}
