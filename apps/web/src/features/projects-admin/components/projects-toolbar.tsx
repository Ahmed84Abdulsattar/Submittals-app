'use client';

import type { LogType } from '@innovo/contracts';
import { SegmentedControl } from '@innovo/ui';
import { LogSwitch, SearchField } from '@/shared/filters';
import { useNarrowScreen } from '@/shared/lists';
import { STATUS_FILTERS, type StatusFilter } from '../lib/project-filter';
import { projectStatusNames, projectsMessages as m } from '../messages';

interface StatusSwitchProps {
  value: StatusFilter;
  counts: Record<StatusFilter, number>;
  onChange: (status: StatusFilter) => void;
  narrow: boolean;
}

/** "All 100 · Active 93 · Archived 7"; on phones across the whole row, in small type. */
function StatusSwitch({ value, counts, onChange, narrow }: StatusSwitchProps) {
  return (
    <div className="max-md:w-full">
      <SegmentedControl
        label={m.columns.status}
        showLabel
        fit="content"
        fullWidth={narrow}
        density={narrow ? 'compact' : 'default'}
        options={STATUS_FILTERS.map((s) => ({ value: s, label: `${s === 'ALL' ? m.all : projectStatusNames[s]} ${counts[s]}` }))}
        value={value}
        onValueChange={(v) => onChange(STATUS_FILTERS.find((s) => s === v) ?? 'ALL')}
      />
    </div>
  );
}

interface ToolbarProps {
  search: string;
  onSearch: (search: string) => void;
  status: StatusFilter;
  counts: Record<StatusFilter, number>;
  onStatus: (status: StatusFilter) => void;
  log: LogType;
  onLog: (log: LogType) => void;
}

/**
 * The one row above the table: search, status, then the log whose file and submittals the table shows (D40). Below
 * 768 px the log switch is a dropdown, so 360 px never scrolls.
 */
export function ProjectsToolbar({ search, onSearch, status, counts, onStatus, log, onLog }: ToolbarProps) {
  const narrow = useNarrowScreen();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <SearchField value={search} onSearch={(q) => onSearch(q ?? '')} label={m.search} placeholder={m.searchPlaceholder} />
      <StatusSwitch value={status} counts={counts} onChange={onStatus} narrow={narrow} />
      <LogSwitch narrow={narrow} value={log} onChange={onLog} />
    </div>
  );
}
