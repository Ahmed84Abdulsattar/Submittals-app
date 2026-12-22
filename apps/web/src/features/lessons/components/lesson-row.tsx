import { useId } from 'react';
import { cx, formatShortDate } from '@innovo/ui';
import type { Lesson } from '@innovo/contracts';
import type { LessonControls } from '../lib/controls';
import { highlight } from '../lib/highlight';
import { lessonsMessages as m } from '../messages';
import { LessonDetail } from './lesson-detail';
import { ChangePendingTag, LessonStatusTag } from './lesson-status-tag';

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

/** Title 16 / 600, then the takeaway ("Next time", the recommendation) in 14 / 400. No project tag (D46). */
function LessonSummary({ lesson, open, query }: Pick<LessonRowProps, 'lesson' | 'open' | 'query'>) {
  return (
    <>
      <span className="text-base font-semibold">
        {highlight(lesson.title, query)}
      </span>{' '}
      <span className="block">
        <span className="me-2 text-xs font-medium text-fg-muted">
          {m.list.nextTime}
        </span>{' '}
        <span className={cx('text-sm', !open && 'line-clamp-2')}>
          {highlight(lesson.recommendation, query)}
        </span>
      </span>
    </>
  );
}

/**
 * The full lesson inside the row, inert and hidden while closed. It opens at once (nothing slides) and keeps a reading
 * measure of 45rem while the row itself uses the page width.
 */
function ReadInPlace({ id, ...props }: LessonRowProps & { id: string }) {
  const { lesson, open } = props;
  return (
    <div
      id={id}
      role="region"
      aria-label={lesson.title}
      aria-hidden={!open}
      inert={!open}
      className={cx('col-[2/-1] grid', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}
    >
      <div className="min-h-0 max-w-[45rem] overflow-hidden" style={{ contain: 'layout paint' }}>
        <LessonDetail lesson={lesson} query={props.query} controls={props.controls} />
      </div>
    </div>
  );
}

/**
 * One lesson of the list: date · title (with its takeaway) · author and state, across the page width; the summary is the
 * button that reads the lesson in place. On phones the author and state go under the title.
 */
export function LessonRow(props: LessonRowProps) {
  const { lesson, year, open, dimmed, query } = props;
  const regionId = useId();
  return (
    <li className={cx('transition-opacity duration-(--motion-hover)', dimmed && 'opacity-72')}>
      {year && <h2 className="mb-1 mt-6 text-sm font-semibold text-fg-muted">{year}</h2>}
      <article className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 border-b border-hair py-3 sm:grid-cols-[4rem_minmax(0,1fr)_minmax(10rem,auto)] sm:gap-x-4">
        <time dateTime={lesson.date} className="pt-0.5 text-xs font-medium text-fg-muted">
          {formatShortDate(lesson.date)}
        </time>
        <div className="min-w-0">
          {/* Named by its visible text, title first (WCAG 2.5.3: no "Open lesson …" label hiding it). */}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={regionId}
            data-lesson-toggle={lesson.id}
            onClick={props.onToggle}
            className="ui-focus -m-2 flex w-[calc(100%+1rem)] cursor-pointer flex-col items-start gap-1 rounded-md p-2 text-start transition-colors duration-(--motion-hover) hover:bg-hover"
          >
            <LessonSummary {...{ lesson, open, query }} />
          </button>
        </div>
        {/* The date is said once, in the gutter (the year heading above gives the year). */}
        <div className="col-start-2 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-start-3 sm:mt-0 sm:justify-end sm:self-start sm:pt-0.5">
          <p className="text-xs text-fg-muted">{m.list.by(lesson.author.name)}</p>
          <LessonStatusTag status={lesson.status} />
          {lesson.changePending && <ChangePendingTag />}
        </div>
        <ReadInPlace {...props} id={regionId} />
      </article>
    </li>
  );
}
