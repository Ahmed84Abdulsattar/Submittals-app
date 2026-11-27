'use client';

import { useState } from 'react';
import type { AnalysisMappingRequired, AnalysisReady } from '@innovo/contracts';
import { Button, Icon, Input, Select } from '@innovo/ui';
import { flowMessages } from '../flow-messages';
import {
  checkDraft,
  codeChanged,
  logTypeChoices,
  projectEditable,
  projectExists,
  toLogType,
  type Draft,
} from '../lib/analysis';
import type { FixTarget } from '../lib/refusal';
import { ManifestStrip, type StripCell } from './manifest-strip';

const m = flowMessages.summary;

type Analysed = AnalysisReady | AnalysisMappingRequired;

interface DetectedFieldsProps {
  analysis: Analysed;
  draft: Draft;
  onChange: (draft: Draft) => void;
  /** Show the field errors (after a failed attempt to import). */
  showErrors: boolean;
  /** Open this editor at once (after "Change and try again"). */
  openEditor?: FixTarget | null;
}

/** The cell's tertiary "Change" pill; "Done" while its editor is open. */
function ChangePill({ label, expanded, onClick }: { label: string; expanded: boolean; onClick: () => void }) {
  return (
    <Button
      variant="tertiary"
      size="sm"
      aria-label={label}
      aria-expanded={expanded}
      trailingIcon={expanded ? 'chevron-up' : 'chevron-down'}
      onClick={onClick}
    >
      {expanded ? m.done : m.change}
    </Button>
  );
}

/** The project's value and what happens to it: existing (check), created on import, or none found. */
function projectCell(analysis: Analysed, draft: Draft): Pick<StripCell, 'value' | 'note'> {
  const code = draft.code.trim();
  if (code === '') return { value: m.projectNone };
  if (projectExists(analysis, draft)) {
    const label = `${code} ${analysis.project?.name ?? ''}`.trim();
    return {
      value: label,
      note: (
        <span className="inline-flex items-center gap-1">
          <Icon name="check" size={16} />
          {m.projectExisting}
        </span>
      ),
    };
  }
  return { value: `${code} ${draft.name.trim()}`.trim(), note: m.projectCreated(code) };
}

function useEditors(analysis: Analysed, openEditor: FixTarget | null) {
  const noCode = analysis.project?.code == null;
  const editable = projectEditable(analysis);
  const [log, setLog] = useState(openEditor === 'logType');
  const [project, setProject] = useState(noCode || (editable && openEditor === 'project'));
  return { noCode, editable, log, setLog, project, setProject };
}

function cellsOf(analysis: Analysed, draft: Draft, e: ReturnType<typeof useEditors>): StripCell[] {
  return [
    { id: 'format', label: m.format, value: m.formats[analysis.format], note: m.formatHint[analysis.format] },
    {
      id: 'log',
      label: m.logType,
      value: m.logTypes[draft.logType],
      action: <ChangePill label={m.changeLogType} expanded={e.log} onClick={() => e.setLog((v) => !v)} />,
    },
    {
      id: 'project',
      label: m.project,
      ...projectCell(analysis, draft),
      ...(e.editable && !e.noCode
        ? { action: <ChangePill label={m.changeProject} expanded={e.project} onClick={() => e.setProject((v) => !v)} /> }
        : {}),
    },
  ];
}

/** Format · Log · Project as a title-block strip; "Change" opens the select or inputs under it (editing is the exception). */
export function DetectedFields({ analysis, draft, onChange, showErrors, openEditor = null }: DetectedFieldsProps) {
  const e = useEditors(analysis, openEditor);
  const errors = checkDraft(analysis, draft);
  const mustEdit = e.noCode || (codeChanged(analysis, draft) && errors.name !== undefined);
  return (
    <div className="space-y-3">
      <ManifestStrip label={m.detected} cells={cellsOf(analysis, draft, e)} />
      {!e.editable && <p className="text-xs text-fg-muted">{m.codeFromC4}</p>}
      {e.log && (
        <Select
          label={m.changeLogType}
          value={draft.logType}
          options={logTypeChoices(analysis).map((value) => ({ value, label: m.logTypes[value] }))}
          onChange={(ev) => onChange({ ...draft, logType: toLogType(analysis, ev.target.value, draft.logType) })}
        />
      )}
      {(e.project || mustEdit) && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={m.code} value={draft.code} error={showErrors ? errors.code : undefined} onChange={(ev) => onChange({ ...draft, code: ev.target.value })} />
          {!projectExists(analysis, draft) && (
            <Input label={m.name} value={draft.name} error={showErrors ? errors.name : undefined} onChange={(ev) => onChange({ ...draft, name: ev.target.value })} />
          )}
        </div>
      )}
    </div>
  );
}
