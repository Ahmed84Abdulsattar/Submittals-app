import type { Submittal } from '@innovo/contracts';
import type { CSSProperties } from 'react';
import { formatDate } from '../lib/labels';
import { registerMessages } from '../messages';

const text = registerMessages.track;

type NodeKey = 'planned' | 'submitted' | 'due' | 'returned';

function nodesOf(s: Submittal): { key: NodeKey; date: string | null }[] {
  return [
    { key: 'planned', date: s.plannedSubmissionDate },
    { key: 'submitted', date: s.dateSubmitted },
    { key: 'due', date: s.dueDate },
    { key: 'returned', date: s.dateReturned },
  ];
}

/** Four nodes on one line: filled when the date is set, an outline when it is not. */
function Nodes({ submittal }: { submittal: Submittal }) {
  return (
    <ol className="relative m-0 grid list-none grid-cols-4 p-0">
      <span aria-hidden="true" className="absolute inset-x-[12.5%] top-[5px] h-px bg-line" />
      {nodesOf(submittal).map(({ key, date }) => (
        <li key={key} className="relative flex flex-col items-center gap-1.5 text-center">
          <span
            aria-hidden="true"
            className={`size-[11px] rounded-full border-2 ${date ? 'border-fg bg-fg' : 'border-line bg-card'}`}
          />
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-muted">{text.nodes[key]}</span>
          <span className={date ? 'text-sm font-medium' : 'text-sm text-fg-muted'}>{date ? formatDate(date) : text.notSet}</span>
        </li>
      ))}
    </ol>
  );
}

export interface SpanGeometry {
  /** Share of the bar the days taken fill, 0–1. */
  fill: number;
  /** Where the allowed review days tick sits, 0–1. */
  tick: number;
  /** Days past the allowed period (0 when within). */
  over: number;
}

/** Lays the days taken against the allowed review days: the longer of the two is the full bar. Values from the API. */
export function spanGeometry(days: number, allowed: number): SpanGeometry {
  const full = Math.max(days, allowed, 1);
  return { fill: days / full, tick: allowed / full, over: Math.max(0, days - allowed) };
}

/** The Submitted → Returned span as a bar sized to the days taken, a tick at the allowed days, days over it in C red. */
function ReviewSpan({ days, allowed, open }: { days: number; allowed: number; open: boolean }) {
  const g = spanGeometry(days, allowed);
  const within: CSSProperties = { inlineSize: `${Math.min(g.fill, g.tick) * 100}%` };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative h-2 rounded-full bg-tint" aria-hidden="true">
        <span className="absolute inset-y-0 start-0 rounded-full bg-fg/70" style={within} />
        {g.over > 0 && (
          <span
            className="absolute inset-y-0 rounded-e-full bg-rejected"
            style={{ insetInlineStart: `${g.tick * 100}%`, inlineSize: `${(g.fill - g.tick) * 100}%` }}
          />
        )}
        <span className="absolute -inset-y-1 w-px bg-fg" style={{ insetInlineStart: `${g.tick * 100}%` }} />
      </div>
      <p className="m-0 text-xs text-fg-muted">
        <span className={g.over > 0 ? 'font-semibold text-rejected' : 'font-medium text-fg'}>{text.daysTaken(days, open)}</span>
        {' · '}
        {text.allowed(allowed)}
        {g.over > 0 && <span className="text-rejected">{` · ${text.over(g.over)}`}</span>}
      </p>
    </div>
  );
}

/**
 * Why there is no review time to show, or null when there is one. A date can be missing or the wrong way round in the
 * Excel itself: an answered submittal is then never called "not submitted", nor still counted "so far".
 */
export function missingTime(s: Submittal): string | null {
  const answered = s.consultantCode !== null || s.dateReturned !== null;
  if (s.dateSubmitted === null) return answered ? text.noDateSubmitted : text.notSubmitted(s.reviewPeriodDays);
  if (s.dateReturned === null && answered) return text.noDateReturned;
  if (s.daysUnderReview !== null) return null;
  return s.dateReturned === null ? text.submittedLater : text.wrongOrder;
}

/**
 * Review track (v2-direction 14.3): Planned → Submitted → Due → Returned, then the review span against the project's
 * review days (Rev 0 or resubmission, `reviewPeriodDays`). Days come from the API (packages/domain), never computed here.
 */
export function ReviewTrack({ submittal: s }: { submittal: Submittal }) {
  const missing = missingTime(s);
  return (
    <section aria-label={text.label} className="flex flex-col gap-4">
      <Nodes submittal={s} />
      {missing === null && s.daysUnderReview !== null ? (
        <ReviewSpan days={s.daysUnderReview} allowed={s.reviewPeriodDays} open={s.dateReturned === null} />
      ) : (
        <p className="m-0 text-xs text-fg-muted">{missing}</p>
      )}
    </section>
  );
}
