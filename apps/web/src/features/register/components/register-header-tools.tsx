import { COUNT_ONLY_PAGE_SIZE } from '@/shared/lists';
import { Icon, Tag, buttonClass, formatCount } from '@innovo/ui';
import Link from 'next/link';
import { correctionsHref } from '@/shared/navigation';
import { useRegisterAccess } from '../hooks/use-access';
import { useCorrectionList } from '../hooks/use-corrections';
import type { RegisterScope } from '../hooks/use-register-scope';
import type { RegisterState } from '../hooks/use-register-state';
import { useRegisterRows } from '../hooks/use-submittals';
import { registerMessages } from '../messages';

interface RegisterHeaderToolsProps {
  scope: RegisterScope;
}

/** Filtered row count as text (also a stable hook for e2e tests). Shares the table's query, so no extra request. */
export function RegisterTotal({ projectId, query }: { projectId: string | null; query: RegisterState['query'] }) {
  const { data } = useRegisterRows(projectId, query);
  return (
    <p data-testid="register-total" className="text-sm text-fg-muted" aria-live="polite">
      {data ? registerMessages.submittalCount(data.total) : ''}
    </p>
  );
}

/** Only the count is needed: the smallest page. */
const CONFLICT_COUNT = { status: ['CONFLICT' as const], pageSize: COUNT_ONLY_PAGE_SIZE };

/** A secondary button's look for a link that opens a page (it navigates, so it stays a link). */
const BUTTON_LINK = buttonClass('secondary');

/**
 * "Corrections", a header button to the Corrections page of the project in view or of all; for the Technical Manager,
 * who decides them, the conflicts are counted on a tag beside the word.
 */
function CorrectionsLink({ projectId }: { projectId: string | null }) {
  const access = useRegisterAccess();
  const decides = access.has('submittal:correct');
  const { data } = useCorrectionList(projectId, CONFLICT_COUNT, decides);
  if (!access.ready) return null;
  const conflicts = decides ? (data?.total ?? 0) : null;
  return (
    <Link href={correctionsHref(projectId)} className={BUTTON_LINK}>
      <Icon name="pencil" size={16} />
      {registerMessages.correctionsLink}
      {conflicts !== null && (
        <>
          <span aria-hidden="true">
            <Tag tone={conflicts > 0 ? 'underReview' : 'neutral'} icon={conflicts > 0 ? 'alert' : undefined}>
              {formatCount(conflicts)}
            </Tag>
          </span>
          <span className="sr-only">, {registerMessages.conflictsLink(conflicts)}</span>
        </>
      )}
    </Link>
  );
}

/** The link to the corrections of the project in view, or of all: the title row end (the row count is under the table). */
export function RegisterHeaderTools({ scope }: RegisterHeaderToolsProps) {
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:w-auto sm:justify-end">
      <CorrectionsLink projectId={scope.projectId} />
    </div>
  );
}
