import { useId } from 'react';
import { cx } from '@innovo/ui';
import type { Lesson } from '@innovo/contracts';
import { formatDate } from '@/shared/kpi';
import type { LessonControls } from '../lib/controls';
import { highlight } from '../lib/highlight';
import { lessonsMessages as m } from '../messages';
import { LessonDetail } from './lesson-detail';
import { ChangePendingTag, LessonStatusTag } from './lesson-status-tag';

const dayMonth = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const shortDate = (iso: string): string =>
  dayMonth.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

export interface LessonRowProps {
  lesson: Lesson;
  /** The year heading, on the first lesson of each year. */
  year?: string;
  open: boolean;
  /** Another lesson is open: this one dims to 72 %. */
  dimmed: boolean;
  query: string;
  controls: LessonControls;
  onToggle: () => void;
}

/** Title 17 / 600, then the takeaway ("Next time", the recommendation) in 15 / 400. No project tag (D46). */
function Summary({ lesson, open, query }: Pick<LessonRowProps, 'lesson' | 'open' | 'query'>) {
  return (
    <>
      <span className="text-[1.0625rem] font-semibold leading-6 tracking-[-0.01em]">
        {highlight(lesson.title, query)}
      </span>{' '}
      <span className="block">
        <span className="me-2 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-fg-muted">
          {m.list.nextTime}
        </span>{' '}
        <span className={cx('text-[0.9375rem] leading-6', !open && 'line-clamp-2')}>
          {highlight(lesson.recommendation, query)}
        </span>
      </span>
    </>
  );
}

/** The full lesson inside the row: grid rows 0fr to 1fr (360 ms `--ease-move`), inert and hidden while closed. */
function ReadInPlace({ id, ...props }: LessonRowProps & { id: string }) {
  const { lesson, open } = props;
  return (
    <div
      id={id}
      role="region"
      aria-label={lesson.title}
      aria-hidden={!open}
      inert={!open}
      className={cx(
        'grid transition-[grid-template-rows] duration-[360ms] ease-(--ease-move) motion-reduce:transition-none',
        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
      )}
    >
      <div className="min-h-0 overflow-hidden" style={{ contain: 'layout paint' }}>
        <LessonDetail lesson={lesson} query={props.query} controls={props.controls} />
      </div>
    </div>
  );
}

/**
 * One lesson of the editorial list (v4 14.3): a date column, then the summary as the button that reads it in place.
 * The full lesson opens inside the row; reduced motion opens it at once.
 */
export function LessonRow(props: LessonRowProps) {
  const { lesson, year, open, dimmed, query } = props;
  const regionId = useId();
  return (
    <li className={cx('transition-opacity duration-(--motion-hover)', dimmed && 'opacity-72')}>
      {year && <h2 className="mb-1 mt-6 text-[0.8125rem] font-semibold uppercase tracking-[0.08em] text-fg-muted">{year}</h2>}
      <article className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 border-b border-hair py-4 sm:grid-cols-[4rem_minmax(0,1fr)] sm:gap-x-4">
        <time dateTime={lesson.date} title={formatDate(lesson.date)} className="pt-0.5 text-[0.8125rem] font-medium text-fg-muted">
          {shortDate(lesson.date)}
        </time>
        <div className="min-w-0">
          {/* Named by its visible text, title first (WCAG 2.5.3: no "Open lesson …" label hiding it). */}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={regionId}
            data-lesson-toggle={lesson.id}
            onClick={props.onToggle}
            className="ui-focus -m-2 flex w-[calc(100%+1rem)] cursor-pointer flex-col items-start gap-1.5 rounded-xl p-2 text-start transition-colors duration-(--motion-hover) hover:bg-hover"
          >
            <Summary {...{ lesson, open, query }} />
          </button>
          {/* The date is said once, in the gutter (the year heading above gives the year; audit 2026-11-23). */}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-caption text-fg-muted">{m.list.by(lesson.author.name)}</p>
            <LessonStatusTag status={lesson.status} />
            {lesson.changePending && <ChangePendingTag />}
          </div>
          <ReadInPlace {...props} id={regionId} />
        </div>
      </article>
    </li>
  );
}
