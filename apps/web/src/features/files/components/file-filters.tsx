'use client';

import { LOG_TYPES, type FileListQuery, type FileStatus, type LogType } from '@innovo/contracts';
import { Button, DatePicker, FilterBar, SegmentedControl, Select, formatDate, type FilterChip } from '@innovo/ui';
import { useProjectOptions } from '@/shared/filters';
import { useUploaders } from '../hooks/use-files';
import { filesMessages, statusNames } from '../messages';

const m = filesMessages.filters;

export type FileFilters = Omit<FileListQuery, 'page' | 'pageSize'>;
export type FileView = 'grouped' | 'list';

/** Shop Drawings, Material, As Built: one entry per log type, in the contract's order. */
const logOptions = LOG_TYPES.map((value) => ({ value, label: filesMessages.logs[value] }));
const statusOptions = (Object.keys(statusNames) as FileStatus[]).map((s) => ({ value: s, label: statusNames[s] }));
const viewOptions = [
  { value: 'grouped', label: m.grouped },
  { value: 'list', label: m.list },
];

interface Props {
  filters: FileFilters;
  onChange: (next: FileFilters) => void;
  /** Hide the Project filter when the table is already about one project. */
  fixedProject: boolean;
  view: FileView;
  onViewChange: (view: FileView) => void;
}

function Primary({ filters, onChange, fixedProject }: Props) {
  const projects = useProjectOptions(false);
  return (
    <>
      {!fixedProject && (
        <Select
          label={m.project}
          placeholder={m.allProjects}
          options={projects.options}
          value={filters.projectId ?? ''}
          onChange={(e) => onChange({ ...filters, projectId: e.target.value || undefined })}
          wrapperClassName="w-44"
        />
      )}
      <Select
        label={m.log}
        placeholder={m.allLogs}
        options={logOptions}
        value={filters.logType ?? ''}
        onChange={(e) => onChange({ ...filters, logType: (e.target.value || undefined) as LogType | undefined })}
        wrapperClassName="w-40"
      />
      <Select
        label={m.status}
        placeholder={m.allStatuses}
        options={statusOptions}
        value={filters.status?.[0] ?? ''}
        onChange={(e) => onChange({ ...filters, status: e.target.value ? [e.target.value as FileStatus] : undefined })}
        wrapperClassName="w-44"
      />
    </>
  );
}

/** Uploaded by and the upload dates: behind "Filters (n)". */
function Panel({ filters, onChange }: Pick<Props, 'filters' | 'onChange'>) {
  const uploaders = useUploaders();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Select
        label={m.uploadedBy}
        placeholder={m.anyone}
        options={uploaders.data ?? []}
        value={filters.uploadedBy ?? ''}
        onChange={(e) => onChange({ ...filters, uploadedBy: e.target.value || undefined })}
        wrapperClassName="w-44"
      />
      <DatePicker label={m.from} value={filters.from ?? ''} max={filters.to} onChange={(v) => onChange({ ...filters, from: v || undefined })} />
      <DatePicker label={m.to} value={filters.to ?? ''} min={filters.from} onChange={(v) => onChange({ ...filters, to: v || undefined })} />
    </div>
  );
}

export const isActive = (f: FileFilters) => Object.values(f).some((v) => v !== undefined);

type PanelKey = 'uploadedBy' | 'from' | 'to';

function chipsOf(filters: FileFilters, uploader: (id: string) => string): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filters.uploadedBy) chips.push({ id: 'uploadedBy', label: m.uploadedBy, value: uploader(filters.uploadedBy) });
  if (filters.from) chips.push({ id: 'from', label: m.from, value: formatDate(filters.from) });
  if (filters.to) chips.push({ id: 'to', label: m.to, value: formatDate(filters.to) });
  return chips;
}

/** Files toolbar (v4 §14.3): Project, Log, Status, "Filters" for Uploaded by and dates, and Grouped | List at the end. */
export function FileFiltersBar(props: Props) {
  const { filters, onChange, view, onViewChange } = props;
  const uploaders = useUploaders();
  const uploader = (id: string) => uploaders.data?.find((u) => u.value === id)?.label ?? id;
  const chips = chipsOf(filters, uploader);
  const remove = (id: string) => onChange({ ...filters, [id as PanelKey]: undefined });
  return (
    <FilterBar
      label={m.label}
      sticky={false}
      className="px-4"
      primary={<Primary {...props} />}
      trailing={
        <>
          {isActive(filters) && (
            <Button variant="tertiary" icon="x" onClick={() => onChange({})}>
              {m.clear}
            </Button>
          )}
          <SegmentedControl label={m.view} options={viewOptions} value={view} onValueChange={(v) => onViewChange(v === 'list' ? 'list' : 'grouped')} />
        </>
      }
      panel={<Panel filters={filters} onChange={onChange} />}
      count={chips.length}
      chips={chips}
      onRemoveChip={remove}
      onClearAll={() => onChange({ ...filters, uploadedBy: undefined, from: undefined, to: undefined })}
    />
  );
}
