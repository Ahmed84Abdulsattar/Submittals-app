import { IDEA_STATUSES, IDEA_STATUS_LABELS } from '@innovo/contracts';
import { SegmentedControl, Select } from '@innovo/ui';
import { DEFAULT_LOG_TYPE, ReportFilterBar, SearchField } from '@/shared/filters';
import type { useIdeaSearch } from '../hooks/use-idea-search';
import { ideasMessages } from '../messages';

const m = ideasMessages.filters;
const STATUS_OPTIONS = IDEA_STATUSES.map((value) => ({ value, label: IDEA_STATUS_LABELS[value] }));
const ORDER_OPTIONS = [
  { value: 'votes', label: m.mostVotes },
  { value: 'createdAt', label: m.newest },
];

type IdeasToolbarProps = Pick<ReturnType<typeof useIdeaSearch>, 'filters' | 'order' | 'change' | 'clear' | 'reorder'>;

/** The shared filter bar with the title search, the order and, behind "Filters", the status. No project or log (ADR-0021). */
export function IdeasToolbar({ filters, order, change, clear, reorder }: IdeasToolbarProps) {
  const { status } = filters;
  const q = filters.q.trim();
  const chips = [
    ...(status === null ? [] : [{ id: 'status', label: m.status, value: IDEA_STATUS_LABELS[status] }]),
    ...(q === '' ? [] : [{ id: 'q', label: m.searchChip, value: q }]),
  ];
  return (
    <ReportFilterBar
      // The bar's filters always carry a log (D40); ideas have none and no shared field is asked for.
      filters={{ logType: DEFAULT_LOG_TYPE }}
      options={undefined}
      fields={[]}
      onChange={() => undefined}
      onClear={clear}
      search={<SearchField value={q} label={m.search} placeholder={m.searchPlaceholder} onSearch={(text) => change({ q: text ?? '' })} />}
      primaryExtra={
        <SegmentedControl
          label={m.order}
          showLabel
          fit="content"
          options={ORDER_OPTIONS}
          value={order}
          onValueChange={(value) => reorder(value === 'createdAt' ? 'createdAt' : 'votes')}
        />
      }
      extraCount={status === null ? 0 : 1}
      extraChips={chips}
      onRemoveExtra={(id) => change(id === 'status' ? { status: null } : { q: '' })}
    >
      <Select
        label={m.status}
        placeholder={m.allStatuses}
        options={STATUS_OPTIONS}
        value={status ?? ''}
        onChange={(e) => change({ status: IDEA_STATUSES.find((s) => s === e.target.value) ?? null })}
      />
    </ReportFilterBar>
  );
}
