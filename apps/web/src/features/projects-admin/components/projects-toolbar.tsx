'use client';

import { LOG_TYPES, type LogType } from '@innovo/contracts';
import { SegmentedControl, Select } from '@innovo/ui';
import { SearchField, logTypeLabel } from '@/shared/filters';
import { useNarrowScreen } from '../hooks/use-narrow-screen';
import { STATUS_FILTERS, type StatusFilter } from '../lib/project-filter';
import { projectStatusNames, projectsMessages as m } from '../messages';

/** The log switch: Shop Drawings (default), Materials, As Built. Below 768 px a dropdown, so 360 px never scrolls. */
function LogSwitch({ value, onChange, narrow }: { value: LogType; onChange: (log: LogType) => void; narrow: boolean }) {
  const options = LOG_TYPES.map((t) => ({ value: t, label: logTypeLabel(t) }));
  const pick = (v: string) => {
    const log = LOG_TYPES.find((t) => t === v);
    if (log) onChange(log);
  };
  return narrow ? (
    <Select label={m.log} wrapperClassName="w-full" options={options} value={value} onValueChange={pick} />
  ) : (
    <SegmentedControl label={m.log} showLabel fit="content" options={options} value={value} onValueChange={pick} />
  );
}

interface StatusSwitchProps {
  value: StatusFilter;
  counts: Record<StatusFilter, number>;
  onChange: (status: StatusFilter) => void;
  narrow: boolean;
}

/** "All 100 · Active 90 · Pending 3 · Archived 7"; on phones across the whole row, in small type. */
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

/** The one row above the cards: search, status, then the log whose file and submittals the cards show (D40). */
export function ProjectsToolbar({ search, onSearch, status, counts, onStatus, log, onLog }: ToolbarProps) {
  const narrow = useNarrowScreen();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <SearchField value={search} onSearch={(q) => onSearch(q ?? '')} label={m.search} placeholder={m.searchPlaceholder} />
      <StatusSwitch value={status} counts={counts} onChange={onStatus} narrow={narrow} />
      <LogSwitch value={log} onChange={onLog} narrow={narrow} />
    </div>
  );
}
