import type { FileDetail } from '@innovo/contracts';
import { Figure, Icon } from '@innovo/ui';
import { detailMessages } from '../messages';

const m = detailMessages.summary;

/** Section heading of the file surface: 16 / 600, sentence case. */
const sectionTitle = 'text-base font-semibold';

/** What the file did, as the upload manifest shows it: the counts lead at 24 / 600 (zeros muted), labels after. */
export function FileSummarySection({ file }: { file: FileDetail }) {
  const items: [string, number][] = [
    [m.added, file.counts.added],
    [m.changed, file.counts.changed],
    [m.removed, file.counts.removed],
    [m.skipped, file.skippedRows],
  ];
  return (
    <section aria-labelledby="file-did" className="space-y-3">
      <h2 id="file-did" className={sectionTitle}>
        {detailMessages.summaryTitle}
      </h2>
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {items.map(([label, n]) => (
          <div key={label} className="flex min-w-0 flex-col-reverse gap-0.5">
            <dt className="text-xs text-fg-muted">{label}</dt>
            <dd className="text-2xl font-semibold leading-none">
              <Figure value={n} format="count" mutedZero />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** File warnings as short items, each with an info icon (de-duplicated). */
export function FileNotesSection({ file }: { file: FileDetail }) {
  const notes = [...new Map(file.fileWarnings.map((w) => [`${w.code}-${w.message}`, w.message])).entries()];
  if (notes.length === 0) return null;
  return (
    <section aria-labelledby="file-notes" className="space-y-2">
      <h2 id="file-notes" className={sectionTitle}>
        {detailMessages.warningsTitle}
      </h2>
      <ul className="space-y-1 text-sm">
        {notes.map(([key, message]) => (
          <li key={key} className="flex items-start gap-2">
            <Icon name="info" size={16} className="mt-0.5 shrink-0 text-fg-muted" />
            <span className="[overflow-wrap:anywhere]">{message}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
