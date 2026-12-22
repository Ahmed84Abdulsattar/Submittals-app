'use client';

import Link from 'next/link';
import { LOG_TYPES, MAX_ISSUE_SUBMITTALS, type IssueSubmittal, type LogType } from '@innovo/contracts';
import { submittalKeyOf, titleOfRow } from '@innovo/domain';
import { Button, IconButton, Input, Select, Spinner } from '@innovo/ui';
import { useId, useState } from 'react';
import { logTypeLabel, useProjectOptions } from '@/shared/filters';
import { registerHref } from '@/shared/navigation';
import { useProjectSubmittalSearch } from '../hooks/use-submittal-search';
import { issuesMessages as m } from '../messages';

const text = m.form.submittals;
const hrefOf = (s: IssueSubmittal, id: string) => registerHref({ projectId: s.projectId, logType: s.logType, openId: id });

interface LinkedProps {
  submittal: IssueSubmittal;
  projectCode: string;
  onRemove: (() => void) | null;
}

function Linked({ submittal: s, projectCode, onRemove }: LinkedProps) {
  return (
    <li className="flex items-center gap-2 rounded-md border border-line px-3 py-1.5 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block break-words font-medium">
          {s.submittalId === null ? (
            s.submittalRef
          ) : (
            <Link className="underline underline-offset-2" href={hrefOf(s, s.submittalId)} aria-label={text.open(s.submittalRef)}>
              {s.submittalRef}
            </Link>
          )}
        </span>
        <span className="block text-pretty text-fg-muted">
          {[projectCode, logTypeLabel(s.logType), s.submittalId === null ? text.gone : s.title].filter(Boolean).join(' · ')}
        </span>
      </span>
      {onRemove && <IconButton icon="x" label={text.remove(s.submittalRef)} onClick={onRemove} />}
    </li>
  );
}

interface FinderProps {
  startProject: string;
  linked: readonly IssueSubmittal[];
  onAdd: (submittal: IssueSubmittal) => void;
}

type Found = ReturnType<typeof useProjectSubmittalSearch>;

function Results({ found, linked, onAdd }: { found: Found } & Pick<FinderProps, 'linked' | 'onAdd'>) {
  if (!found.enabled) return null;
  if (found.isPending) return <Spinner label={text.searching} size={16} />;
  if (found.isError) return <p role="alert" className="text-sm">{text.loadFailed}</p>;
  const taken = new Set(linked.map(submittalKeyOf));
  const items = found.data.items.filter((s) => !taken.has(submittalKeyOf(s)));
  if (items.length === 0) return <p role="status" className="text-sm text-fg-muted">{text.noMatch}</p>;
  return (
    <ul aria-label={text.results} className="flex flex-col divide-y divide-line rounded-md border border-line">
      {items.map((s) => {
        const { id: submittalId, projectId, logType, submittalRef } = s;
        const title = titleOfRow(s);
        return (
          <li key={submittalId} className="flex items-center gap-2 px-3 py-1.5 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">{submittalRef}</span>
              <span className="block text-pretty text-fg-muted">{title}</span>
            </span>
            <IconButton icon="plus" label={text.add(submittalRef)} onClick={() => onAdd({ projectId, logType, submittalRef, submittalId, title })} />
          </li>
        );
      })}
    </ul>
  );
}

/** Project, log, then the reference or title: the matches below, each with its Add button. */
function Finder({ startProject, linked, onAdd }: FinderProps) {
  const { projects } = useProjectOptions(false);
  const [chosen, setChosen] = useState('');
  const [logType, setLogType] = useState<LogType>('SD');
  const [q, setQ] = useState('');
  const projectId = chosen || startProject;
  const found = useProjectSubmittalSearch(projectId, logType, q);
  return (
    <div className="flex flex-col gap-3 rounded-md bg-tint p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label={text.project} placeholder={text.chooseProject} value={projectId} onValueChange={setChosen} options={projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))} />
        <Select label={text.log} value={logType} onValueChange={(v) => setLogType(v as LogType)} options={LOG_TYPES.map((value) => ({ value, label: logTypeLabel(value) }))} />
      </div>
      <Input
        type="search"
        icon="search"
        label={text.find}
        placeholder={text.findPlaceholder}
        value={q}
        disabled={projectId === ''}
        onChange={(e) => setQ(e.target.value)}
        // Enter looks for submittals here; it must not save the issue.
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
      />
      <Results found={found} linked={linked} onAdd={onAdd} />
    </div>
  );
}

interface SubmittalsFieldProps {
  label: string;
  value: readonly IssueSubmittal[];
  /** The projects the issue already names: the search starts with the first. */
  projectIds: readonly string[];
  error: string | undefined;
  disabled: boolean;
  onAdd: (submittal: IssueSubmittal) => void;
  onRemove: (submittal: IssueSubmittal) => void;
}

/** The submittals an issue affects (ADR-0017 A2): the linked ones, each opening in the register, and a search to add more. */
export function SubmittalsField({ label, value, projectIds, error, disabled, onAdd, onRemove }: SubmittalsFieldProps) {
  const { projects } = useProjectOptions(false);
  const [adding, setAdding] = useState(false);
  const hintId = useId();
  const full = value.length >= MAX_ISSUE_SUBMITTALS;
  return (
    <fieldset aria-describedby={hintId} className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <p id={hintId} className="text-sm text-fg-muted">{full ? text.full(MAX_ISSUE_SUBMITTALS) : text.hint}</p>
      {value.length === 0 && <p className="text-sm">{text.none}</p>}
      {value.length > 0 && (
        <ul className="flex flex-col gap-2">
          {value.map((s) => (
            <Linked key={submittalKeyOf(s)} submittal={s} projectCode={projects.find((p) => p.id === s.projectId)?.code ?? ''} onRemove={disabled ? null : () => onRemove(s)} />
          ))}
        </ul>
      )}
      {error !== undefined && <p role="alert" className="text-sm font-medium">{error}</p>}
      {!disabled && !full && !adding && (
        <Button variant="secondary" icon="plus" className="self-start" onClick={() => setAdding(true)}>
          {text.find}
        </Button>
      )}
      {!disabled && !full && adding && <Finder startProject={projectIds[0] ?? ''} linked={value} onAdd={onAdd} />}
    </fieldset>
  );
}
