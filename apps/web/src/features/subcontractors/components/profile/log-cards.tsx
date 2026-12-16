import type { LogType, SubcontractorLog } from '@innovo/contracts';
import { Icon, cx, formatRate } from '@innovo/ui';
import { logTypeLabel } from '@/shared/filters';
import { formatCount } from '@/shared/project';
import { profileMessages } from '../../messages-profile';

const text = profileMessages.logs;

const FRAME = 'glass-card flex min-w-0 flex-col gap-1 rounded-card p-4 text-start text-fg';

/** The figures of one log: the approval rate first, its base beside it, then first-time approval and overdue. */
function LogFigures({ log }: { log: SubcontractorLog }) {
  const { approved, overdue, total } = log.tiles;
  return (
    <>
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span data-testid={`log-${log.logType}-approval`} className="text-2xl font-semibold tracking-[-0.02em]">
          {formatRate(approved.rate)}
        </span>
        <span className="text-caption text-fg-muted">
          {text.approved} {text.ofLatest(formatCount(total))} {text.onProjects(log.projectCount)}
        </span>
      </span>
      <span className="text-caption text-fg-muted">
        {text.firstTime(formatRate(log.performance?.firstTimeApproval.rate ?? null))} · {text.overdue(formatRate(overdue.rate))}
      </span>
    </>
  );
}

interface LogCardProps {
  log: SubcontractorLog;
  shown: boolean;
  onChoose: (logType: LogType) => void;
}

function LogCard({ log, shown, onChoose }: LogCardProps) {
  const name = <span className="text-sm font-semibold">{logTypeLabel(log.logType)}</span>;
  if (log.tiles.total === 0) {
    return (
      <div className={FRAME}>
        {name}
        <span className="text-caption text-fg-muted">{text.none}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={shown}
      onClick={() => onChoose(log.logType)}
      className={cx(FRAME, 'ui-focus ui-press cursor-pointer hover:bg-hover', shown && 'outline-2 -outline-offset-2 outline-fg')}
    >
      <span className="flex w-full items-center justify-between gap-2">
        {name}
        {shown && (
          <span className="inline-flex items-center gap-1 text-caption font-medium">
            <Icon name="check" size={14} aria-hidden="true" />
            {text.shown}
          </span>
        )}
      </span>
      <LogFigures log={log} />
    </button>
  );
}

interface LogCardsProps {
  logs: readonly SubcontractorLog[];
  current: LogType;
  onChoose: (logType: LogType) => void;
}

/**
 * Every log of the subcontractor on one page: three cards side by side, each with its own figures and never a total over
 * them (D40). A card shows that log on the rest of the page; a log without their submittals says so and is not a button.
 */
export function LogCards({ logs, current, onChoose }: LogCardsProps) {
  return (
    <section aria-label={text.title} className="flex flex-col gap-2">
      <h2 className="text-base font-semibold text-fg">{text.title}</h2>
      <p className="text-caption text-fg-muted">{text.hint}</p>
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-3">
        {logs.map((log) => (
          <li key={log.logType} className="grid min-w-0">
            <LogCard log={log} shown={log.logType === current} onChoose={onChoose} />
          </li>
        ))}
      </ul>
    </section>
  );
}
