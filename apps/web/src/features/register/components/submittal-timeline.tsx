import type { HolderStage, Submittal, SubmittalChange } from '@innovo/contracts';
import { ErrorState, Tag, formatDate, formatDateTime } from '@innovo/ui';
import { useId, type ReactNode } from 'react';
import { busyMessageOf } from '@/shared/api';
import { useSubmittalHistory } from '../hooks/use-submittals';
import { describeField, displayField } from '../lib/fields';
import { registerMessages } from '../messages';
import { PanelSkeleton } from './panel-skeleton';

const text = registerMessages.timeline;

function Stage({ stage: s, longest }: { stage: HolderStage; longest: number }) {
  const open = s.to === null;
  return (
    <li className="flex flex-col gap-1.5 rounded-md border border-line p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold">{text.holders[s.holder]}</span>
        {open && (
          <Tag tone="information" icon="clock">
            {text.hasItNow}
          </Tag>
        )}
        <span className="ms-auto font-medium tabular-nums">{text.days(s.days)}</span>
      </div>
      <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-tint">
        <span className="block h-full rounded-full bg-fg/70" style={{ inlineSize: `${(s.days / longest) * 100}%` }} />
      </span>
      <p className="m-0 text-xs text-fg-muted">
        {text.revision(s.rev)}
        {' · '}
        {s.to === null ? text.since(formatDate(s.from)) : text.period(formatDate(s.from), formatDate(s.to))}
      </p>
    </li>
  );
}

function Change({ change: c, logType }: { change: SubmittalChange; logType: Submittal['logType'] }) {
  const field = describeField(logType, c.field);
  return (
    <li className="flex flex-col gap-1 rounded-md border border-line p-3 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-semibold">{field.label}</span>
        <span className="text-xs text-fg-muted">{text.revision(c.rev)}</span>
      </div>
      <p className="m-0 break-words">
        <span className="text-fg-muted">{text.from}: </span>
        {displayField(field.kind, c.oldValue)}
        <span className="text-fg-muted"> · {text.to}: </span>
        <span className="font-medium">{displayField(field.kind, c.newValue)}</span>
      </p>
      <p className="m-0 break-words text-xs text-fg-muted">{text.readFrom(formatDateTime(c.changedAt), c.fileName)}</p>
    </li>
  );
}

interface SectionProps {
  heading: string;
  hint: string;
  empty: string;
  items: ReactNode[];
}

function TimelineSection({ heading, hint, empty, items }: SectionProps) {
  const id = useId();
  return (
    <section className="flex flex-col gap-2">
      <h3 id={id} className="m-0 text-base font-semibold">
        {heading}
      </h3>
      <p className="m-0 text-sm text-fg-muted">{hint}</p>
      {items.length === 0 ? (
        <p className="m-0 text-sm">{empty}</p>
      ) : (
        <ol aria-labelledby={id} className="m-0 flex list-none flex-col gap-2 p-0">
          {items}
        </ol>
      )}
    </section>
  );
}

/** The submittal's history over every revision of its Ref.: who had it and for how long, then what later files changed. */
export function SubmittalTimeline({ submittal }: { submittal: Submittal }) {
  const { data, isPending, isError, error, refetch } = useSubmittalHistory(submittal.projectId, submittal.id);
  if (isPending) return <PanelSkeleton label={text.loading} />;
  if (isError) {
    return <ErrorState title={text.loadFailedTitle} message={busyMessageOf(error) ?? text.loadFailedMessage} onRetry={() => void refetch()} />;
  }
  const longest = Math.max(1, ...data.stages.map((s) => s.days));
  return (
    <div className="flex flex-col gap-6">
      <TimelineSection
        heading={text.stagesHeading}
        hint={text.stagesHint}
        empty={text.noStages}
        items={data.stages.map((s) => <Stage key={`${s.rev}-${s.holder}-${s.from}`} stage={s} longest={longest} />)}
      />
      <TimelineSection
        heading={text.changesHeading}
        hint={text.changesHint}
        empty={text.noChanges}
        items={data.changes.map((c) => <Change key={c.id} change={c} logType={submittal.logType} />)}
      />
    </div>
  );
}
