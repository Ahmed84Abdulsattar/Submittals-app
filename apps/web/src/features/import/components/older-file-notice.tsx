import type { OlderThanInUse } from '@innovo/contracts';
import { Notice, formatDate, formatDateTime } from '@innovo/ui';
import { flowMessages } from '../flow-messages';

const m = flowMessages.older;

/** The upload was saved in Excel before the file in use: both times, said before anything is imported. */
export function OlderFileNotice({ older }: { older: OlderThanInUse }) {
  // Two saves on one day differ only by their time.
  const sameDay = formatDate(older.fileSavedAt) === formatDate(older.inUseSavedAt);
  const when = (iso: string) => (sameDay ? formatDateTime(iso) : formatDate(iso));
  return (
    <Notice tone="warning" role="alert" title={m.title}>
      <p className="m-0">{m.dates(when(older.fileSavedAt), when(older.inUseSavedAt))}</p>
      <p className="m-0 [overflow-wrap:anywhere]">{m.advice(older.inUseFileName)}</p>
    </Notice>
  );
}
