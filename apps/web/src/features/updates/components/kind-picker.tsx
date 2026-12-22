import { cx } from '@innovo/ui';
import { updatesMessages as text } from '../messages';

/** The two columns of a master/detail page: the list of kinds, then the chosen kind's rows. */
export const MASTER_DETAIL = 'grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[20rem_minmax(0,1fr)]';

export interface Kind<Id extends string> {
  id: Id;
  label: string;
  count: number;
}

interface KindButtonProps {
  label: string;
  count: number;
  on: boolean;
  onClick: () => void;
}

/** One row of the list: the count at the inline start (end-aligned, tabular digits), then the kind. */
function KindButton({ label, count, on, onClick }: KindButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        'ui-focus flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md border-s-[3px] px-3 py-2 text-start text-sm text-fg transition-colors duration-(--motion-hover)',
        on ? 'border-primary bg-selected font-semibold' : 'border-transparent font-medium hover:bg-hover',
      )}
    >
      <span className={cx('w-12 shrink-0 text-end tabular-nums', count === 0 ? 'text-fg-muted' : 'font-semibold')}>{text.count(count)}</span>{' '}
      <span className="min-w-0 text-pretty">{label}</span>
    </button>
  );
}

interface KindPickerProps<Id extends string> {
  label: string;
  kinds: readonly Kind<Id>[];
  chosen: Id;
  onChoose: (id: Id) => void;
}

/**
 * Every kind with its count, as the master list of a master/detail page (as on Month-end): a vertical list beside the
 * chosen kind's rows (above them on narrow screens).
 */
export function KindPicker<Id extends string>({ label, kinds, chosen, onChoose }: KindPickerProps<Id>) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-0.5 p-0">
      {kinds.map((kind) => (
        <li key={kind.id} className="flex">
          <KindButton label={kind.label} count={kind.count} on={kind.id === chosen} onClick={() => onChoose(kind.id)} />
        </li>
      ))}
    </ul>
  );
}
