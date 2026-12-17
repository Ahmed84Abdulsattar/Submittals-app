import { KpiHero, KpiTile, Reveal, cx, type IconName, type KpiCode, type KpiMeterColor, type KpiHeroColumn } from '@innovo/ui';
import type { CountWithRate, KpiSummary } from '@innovo/contracts';
import { categoryLabel, formatCount } from '../project';
import { kpiMessages as text } from './messages';
import { formatSavedAt } from './format';

/** What a figure opens in the register: its status letters, a flag, or the value of a bar. Total opens the page's own filters. */
export interface TileTarget {
  discipline?: string[];
  group?: string[];
  category?: string[];
  location2?: string[];
  status?: readonly string[];
  overdue?: boolean;
  lateVsPlan?: boolean;
}

export interface SummaryTilesProps {
  kpis?: KpiSummary;
  loading?: boolean;
  /** hero = glass plates on the dark dashboard panel; default = plain tiles on a light page (tab strips). */
  variant?: 'default' | 'hero';
  /** Makes the tiles that map to a register filter clickable (arrow, lift, press). Omit when no register can be opened. */
  onOpen?: (target: TileTarget) => void;
}

interface RateSpec {
  /** Stable hook for e2e tests. The number itself is `<id>-value`. */
  id: string;
  label: string;
  /** Letters this tile counts; their meaning comes from the API's status list. */
  codes?: readonly string[];
  /** Register filter behind the tile. */
  open?: TileTarget;
  caption?: (k: KpiSummary | undefined) => string | undefined;
  captionIcon?: IconName;
  meter: KpiMeterColor;
  figure: (k: KpiSummary) => CountWithRate;
  base: (k: KpiSummary) => number;
}

const overdueCaption = (k: KpiSummary | undefined): string =>
  k?.fileLastSavedAt ? text.overdueSaved(formatSavedAt(k.fileLastSavedAt)) : text.overdueCaption;

/** Summary tiles: the API's rate first, its count and base as secondary text (docs/05 section 10.9). */
const RATE_TILES: readonly RateSpec[] = [
  { id: 'kpi-approved', label: categoryLabel('APPROVED'), codes: ['A', 'B'], open: { status: ['A', 'B'] }, meter: 'A', figure: (k) => k.tiles.approved, base: (k) => k.bases.total },
  { id: 'kpi-under-review', label: text.underReviewLabel, codes: ['UR'], open: { status: ['UR'] }, meter: 'UR', figure: (k) => k.tiles.underReview, base: (k) => k.bases.total },
  { id: 'kpi-revise-rejected', label: categoryLabel('REJECTED'), codes: ['C', 'D'], open: { status: ['C', 'D'] }, meter: 'C', figure: (k) => k.tiles.reviseOrRejected, base: (k) => k.bases.total },
  { id: 'kpi-overdue', label: text.overdue, caption: overdueCaption, captionIcon: 'clock', open: { overdue: true }, meter: 'aqua', figure: (k) => k.tiles.overdue, base: (k) => k.bases.withConsultant },
  { id: 'kpi-late-vs-plan', label: text.lateVsPlan, caption: () => text.lateVsPlanCaption, open: { lateVsPlan: true }, meter: 'aqua', figure: (k) => k.tiles.lateVsPlan, base: (k) => k.bases.notSubmitted },
];

/** Letter chips with the description the API sent for that status (never hard-coded here). */
function codesOf(kpis: KpiSummary | undefined, letters: readonly string[] | undefined): KpiCode[] | undefined {
  if (!letters) return undefined;
  const described = new Map<string, string>((kpis?.statusDistribution ?? []).map((s) => [s.status, s.description]));
  return letters.map((code) => ({ code, description: described.get(code) }));
}

function totalProps({ kpis, loading, onOpen }: SummaryTilesProps): KpiHeroColumn {
  const total = kpis?.tiles.total;
  return {
    testId: 'kpi-total',
    label: text.total,
    caption: text.totalCaption,
    value: total === undefined ? '' : formatCount(total),
    valueTestId: 'kpi-total-value',
    countUp: total === undefined || loading ? undefined : { to: total, format: formatCount },
    onClick: onOpen && !loading ? () => onOpen({}) : undefined,
    loading,
  };
}

function rateProps(spec: RateSpec, { kpis, loading, onOpen }: SummaryTilesProps, hero: boolean): KpiHeroColumn {
  const { id, figure, base, caption, codes, open, ...tile } = spec;
  return {
    ...tile,
    testId: id,
    codes: codesOf(kpis, codes),
    // In the hero the "Excel saved" caption appears once under the strip, not in the Overdue column.
    caption: hero && id === 'kpi-overdue' ? text.overdueCaption : caption?.(kpis),
    rate: kpis ? figure(kpis).rate : null,
    count: kpis ? figure(kpis).count : undefined,
    base: kpis ? base(kpis) : undefined,
    valueTestId: `${id}-value`,
    loading,
    onClick: onOpen && open && !loading ? () => onOpen(open) : undefined,
  };
}

/** The flat dashboard strip: six divided columns and one "Excel saved" caption (docs/design/v2-direction.md 11 #4). */
function HeroStrip(props: SummaryTilesProps) {
  const { kpis, loading } = props;
  const columns = [totalProps(props), ...RATE_TILES.map((spec) => rateProps(spec, props, true))];
  const saved = kpis?.fileLastSavedAt ? text.overdueSaved(formatSavedAt(kpis.fileLastSavedAt)) : undefined;
  return (
    <div data-testid="kpi-hero">
      <KpiHero label={text.label} columns={columns} caption={saved} loading={loading} />
    </div>
  );
}

/**
 * The summary tile strip of a dashboard or the top of a tab (docs/05 section 10.9, rule R7): Total as a number, every other
 * figure as the API's percentage with its count as secondary text, "–" for a rate with no base. Overdue shows when the
 * Excel file was last saved, because Overdue Days is read from the file as it was then.
 */
export function SummaryTiles(props: SummaryTilesProps) {
  if (props.variant === 'hero') return <HeroStrip {...props} />;
  const grid = 'grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6';
  const tiles = [
    { id: 'kpi-total', tile: totalProps(props) },
    ...RATE_TILES.map((spec) => ({ id: spec.id, tile: rateProps(spec, props, false) })),
  ];
  return (
    <section aria-label={text.label} className={grid}>
      {tiles.map(({ id, tile }, index) => (
        // On a 2-column phone grid Total and the odd last tile span both columns.
        <Reveal key={id} index={index} step={60} className={cx('h-full min-w-0', (index === 0 || index === 5) && 'col-span-2 sm:col-span-1')}>
          <div data-testid={id} className="h-full">
            <KpiTile {...tile} variant="default" />
          </div>
        </Reveal>
      ))}
    </section>
  );
}
