import type { OlderThanInUse } from '@innovo/contracts';
import { Icon, formatDate, formatDateTime } from '@innovo/ui';
import { flowMessages } from '../flow-messages';

const m = flowMessages.older;

/** The upload was saved in Excel before the file in use: both times, said before anything is imported. */
export function OlderFileNotice({ older }: { older: OlderThanInUse }) {
  // Two saves on one day differ only by their time.
  const sameDay = formatDate(older.fileSavedAt) === formatDate(older.inUseSavedAt);
  const when = (iso: string) => (sameDay ? `${formatDateTime(iso)} UTC` : formatDate(iso));
  return (
    <section role="alert" aria-label={m.title} className="space-y-1 rounded-lg border border-review bg-review-tint p-3 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <Icon name="alert" size={16} />
        {m.title}
      </p>
      <p>{m.dates(when(older.fileSavedAt), when(older.inUseSavedAt))}</p>
      <p className="[overflow-wrap:anywhere]">{m.advice(older.inUseFileName)}</p>
    </section>
  );
}
