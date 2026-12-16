import type { SubcontractorPerformance } from '@innovo/contracts';
import { Card, Icon, NO_RATE, formatRate, type IconName } from '@innovo/ui';
import { CountHelp } from '@/shared/kpi';
import { formatCount, formatPercent } from '@/shared/project';
import { profileMessages } from '../../messages-profile';

const text = profileMessages.performance;

interface Stat {
  id: string;
  label: string;
  help: string;
  value: string;
  /** What the value is based on. */
  base: string;
  /** Beside the base when the figure has a verdict: never the colour alone. */
  icon?: IconName;
  /** The line that compares it with the whole log. */
  wholeLog: string;
}

/** One decimal for the rounds: "1.4". */
const rounds = (value: number | null): string => (value === null ? NO_RATE : value.toFixed(1));

function placeOf({ ranking, wholeLog }: SubcontractorPerformance): Stat {
  const { rank, ranked, sample, minimum } = ranking;
  const t = text.place;
  return {
    id: 'place',
    label: t.label,
    help: t.help(minimum),
    value: rank === null ? t.unranked : t.value(rank, ranked),
    base: rank === null ? t.tooFew(formatCount(sample), sample, minimum) : t.sample(formatCount(sample), sample),
    wholeLog: t.wholeLog(formatRate(wholeLog.approvalRate)),
  };
}

function firstTimeOf({ firstTimeApproval: f, wholeLog }: SubcontractorPerformance): Stat {
  const t = text.firstTime;
  return {
    id: 'first-time',
    label: t.label,
    help: t.help,
    value: formatRate(f.rate),
    base: f.reviewed === 0 ? t.noBase : t.base(formatCount(f.count), formatCount(f.reviewed)),
    wholeLog: text.wholeLog(formatRate(wholeLog.firstTimeApprovalRate)),
  };
}

function rejectionOf({ rejection, wholeLog }: SubcontractorPerformance): Stat {
  const t = text.rejection;
  const { rate, target, met } = rejection;
  const verdict = (): Pick<Stat, 'base' | 'icon'> => {
    if (target === null) return { base: t.noTarget };
    if (met === null) return { base: t.noRate };
    return met
      ? { base: t.met(formatPercent(target)), icon: 'check-circle' }
      : { base: t.missed(formatPercent(target)), icon: 'alert' };
  };
  return { id: 'rejection', label: t.label, help: t.help, value: formatRate(rate), ...verdict(), wholeLog: text.wholeLog(formatRate(wholeLog.rejectionRate)) };
}

function roundsOf({ reviewRounds: r, wholeLog }: SubcontractorPerformance): Stat {
  const t = text.rounds;
  return {
    id: 'rounds',
    label: t.label,
    help: t.help,
    value: rounds(r.average),
    base: r.submitted === 0 ? t.noBase : t.base(formatCount(r.submitted), r.submitted),
    wholeLog: text.wholeLog(rounds(wholeLog.averageReviewRounds)),
  };
}

function StatCell({ stat }: { stat: Stat }) {
  return (
    <div data-testid={`performance-${stat.id}`} className="flex min-w-0 flex-col gap-1">
      <dt className="flex min-h-7 items-center gap-1.5 text-caption font-medium text-fg-muted">
        {stat.label}
        <CountHelp label={stat.label} help={stat.help} />
      </dt>
      <dd className="m-0 text-2xl font-semibold tracking-[-0.02em]">{stat.value}</dd>
      <dd className="m-0 flex items-start gap-1.5 text-caption text-fg">
        {stat.icon && <Icon name={stat.icon} size={16} aria-hidden="true" className="mt-0.5 shrink-0" />}
        {stat.base}
      </dd>
      <dd className="m-0 text-caption text-fg-muted">{stat.wholeLog}</dd>
    </div>
  );
}

/**
 * How they perform in the log in view (docs/05 §15): their place with the sample it rests on, first-time approval,
 * rejection against the target and review rounds, each next to the whole log. The API computes every figure.
 */
export function PerformancePanel({ performance, scope }: { performance: SubcontractorPerformance; scope: string }) {
  const stats = [placeOf(performance), firstTimeOf(performance), rejectionOf(performance), roundsOf(performance)];
  return (
    <Card title={text.title} description={text.description(scope)}>
      <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <StatCell key={stat.id} stat={stat} />
        ))}
      </dl>
    </Card>
  );
}
