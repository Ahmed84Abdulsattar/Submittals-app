import Link from 'next/link';
import type { ImportAttention, SharePointStatus } from '@innovo/contracts';
import { formatDateTime, inlineLinkClass } from '@innovo/ui';
import { fileHref } from '@/shared/navigation';
import { hubLogNames } from '../hub-messages';
import { sharePointMessages } from '../sharepoint-messages';

const m = sharePointMessages.notices;

/** Whether the sync needs somebody: the sign-in ended, or it has not looked for longer than it should. */
export const syncNeedsAttention = (status: SharePointStatus | undefined): boolean =>
  status?.enabled === true && status.health !== null && status.health !== 'OK';

function titleOf({ health, lastPollAt }: SharePointStatus): string {
  if (health === 'SIGN_IN') return m.signIn;
  return lastPollAt === null ? m.never : m.late(formatDateTime(lastPollAt));
}

/** The logs get no new figures while SharePoint is not read: said first, because every other notice depends on it. */
export function SyncHealthNotice({ status }: { status: SharePointStatus | undefined }) {
  if (status === undefined || !syncNeedsAttention(status)) return null;
  const title = titleOf(status);
  const signIn = status.health === 'SIGN_IN';
  return (
    <section aria-label={title} className="space-y-1 rounded-md border border-rejected bg-rejected-tint p-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {signIn && status.lastPollAt !== null && <p className="text-sm">{m.late(formatDateTime(status.lastPollAt))}</p>}
      <p className="text-sm">{signIn ? m.signInHint : m.lateHint}</p>
    </section>
  );
}

/** Logs whose file was deleted from, or moved out of, its watched folder (longest gone first). */
export function MissingLogs({ count, files }: { count: number; files: ImportAttention['missingFiles'] }) {
  if (count === 0) return null;
  return (
    <section aria-label={m.missingTitle(count)} className="space-y-2">
      <h3 className="text-sm font-semibold">{m.missingTitle(count)}</h3>
      <p className="text-sm text-fg-muted">{m.missingHint}</p>
      <ul className="space-y-2">
        {files.map((f) => (
          <li key={f.id} className="space-y-1 rounded-md border border-review bg-review-tint p-3 text-sm">
            <p className="font-medium">{m.missing(f.project.code, hubLogNames[f.logType])}</p>
            <p>
              <Link href={fileHref(f.id)} className={inlineLinkClass}>
                {f.fileName}
              </Link>{' '}
              · {m.missingSince(formatDateTime(f.missingSince))}
            </p>
          </li>
        ))}
      </ul>
      {count > files.length && <p className="text-sm text-fg-muted">{m.missingMore(count - files.length)}</p>}
    </section>
  );
}
