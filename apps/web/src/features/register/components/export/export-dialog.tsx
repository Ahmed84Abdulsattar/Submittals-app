'use client';

import type { IsoMonth } from '@innovo/domain';
import { Button, Modal } from '@innovo/ui';
import { useState } from 'react';
import { busyMessageOf } from '@/shared/api';
import { ProjectSelect, type ProjectOption } from '@/shared/filters';
import { useExportPeriod } from '../../hooks/use-export-period';
import type { PeriodChoice } from '../../lib/export-period';
import { exportMessages as m } from '../../messages-export';
import { PeriodFields } from './period-fields';

/** The project of the export: the one in view (shown, not editable), or one to choose (All projects). */
export type ExportProject =
  | { kind: 'fixed'; id: string; label: string }
  | { kind: 'choose'; options: readonly ProjectOption[]; initial: string | null; isLoading?: boolean };

export interface ExportDialogProps {
  title: string;
  project: ExportProject;
  /** Facts of the file besides the project, e.g. "Log: Shop Drawings". */
  facts?: readonly string[];
  /** The filters of the screen that apply, as "Label: value"; none gives "No filters". */
  filters: readonly string[];
  /** The project's first month when known (the month pickers start there), else the last 36 months. */
  firstMonth?: IsoMonth | null;
  pending: boolean;
  error: Error | null;
  onExport: (projectId: string, period: PeriodChoice) => void;
  onClose: () => void;
}

const FORM_ID = 'export-form';

function ProjectPart({ project, value, onChange }: { project: ExportProject; value: string; onChange: (id: string) => void }) {
  if (project.kind === 'fixed') {
    return (
      <p className="m-0 text-sm">
        <span className="text-fg-muted">{m.project}: </span>
        <span className="font-medium">{project.label}</span>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <ProjectSelect options={project.options} value={value} onChange={onChange} isLoading={project.isLoading} />
      {value === '' && <p className="m-0 text-xs text-fg-muted">{m.chooseProject}</p>}
    </div>
  );
}

function Footer({ onClose, ready, pending }: { onClose: () => void; ready: boolean; pending: boolean }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {/* Not while the file is being built: the download would still arrive after the dialog had gone. */}
      <Button variant="secondary" disabled={pending} onClick={onClose}>
        {m.cancel}
      </Button>
      <Button type="submit" form={FORM_ID} icon="download" disabled={!ready} loading={pending}>
        {m.submit}
      </Button>
    </div>
  );
}

/**
 * Export of ONE project (product owner, 18 Dec 2026): the project (fixed, or chosen on All projects), the period (whole
 * project or From–To months), the screen's filters that still apply, then Export. A failure stays in the dialog, with
 * the busy sentence when the server is busy; the parent closes it once the file is downloaded.
 */
export function ExportDialog(props: ExportDialogProps) {
  const { project, filters, error } = props;
  const [chosen, setChosen] = useState(project.kind === 'fixed' ? project.id : (project.initial ?? ''));
  const period = useExportPeriod(props.firstMonth);
  const ready = chosen !== '' && !props.pending;
  const footer = <Footer onClose={props.onClose} ready={ready} pending={props.pending} />;
  return (
    <Modal open busy={props.pending} onClose={props.onClose} title={props.title} description={m.description} footer={footer}>
      <form
        id={FORM_ID}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) props.onExport(chosen, period.period);
        }}
      >
        <ProjectPart project={project} value={chosen} onChange={setChosen} />
        {props.facts?.map((fact) => (
          <p key={fact} className="m-0 text-sm text-fg-muted">
            {fact}
          </p>
        ))}
        <PeriodFields state={period} />
        <p className="m-0 text-sm text-fg-muted">{filters.length > 0 ? m.filtersApply(filters.join('; ')) : m.noFilters}</p>
        {error && (
          <p role="alert" className="m-0 text-sm font-medium">
            {m.failedTitle}. {busyMessageOf(error) ?? m.failedDescription}
          </p>
        )}
      </form>
    </Modal>
  );
}
