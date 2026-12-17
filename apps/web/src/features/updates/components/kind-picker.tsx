import { cx } from '@innovo/ui';
import { updatesMessages as text } from '../messages';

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

function KindButton({ label, count, on, onClick }: KindButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        'ui-focus ui-press flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2 text-start text-sm text-fg',
        on ? 'border-primary bg-selected font-semibold shadow-[inset_0_0_0_1px_var(--color-primary)]' : 'border-edge-tint bg-tint font-medium hover:bg-tint-hover active:bg-tint-press',
      )}
    >
      <span className="min-w-0 text-pretty">{label}</span>{' '}
      <span className="shrink-0 text-base font-semibold tabular-nums">{text.count(count)}</span>
    </button>
  );
}

interface KindPickerProps<Id extends string> {
  label: string;
  kinds: readonly Kind<Id>[];
  chosen: Id;
  onChoose: (id: Id) => void;
}

/** Every kind with its count at a glance; one is chosen and its list stands below. */
export function KindPicker<Id extends string>({ label, kinds, chosen, onChoose }: KindPickerProps<Id>) {
  return (
    <ul aria-label={label} className="m-0 grid list-none gap-2 p-0 sm:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]">
      {kinds.map((kind) => (
        <li key={kind.id} className="flex">
          <KindButton label={kind.label} count={kind.count} on={kind.id === chosen} onClick={() => onChoose(kind.id)} />
        </li>
      ))}
    </ul>
  );
}
