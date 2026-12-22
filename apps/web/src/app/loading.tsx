import { Skeleton } from '@innovo/ui';
import { projectMessages } from '@/shared/project/messages';

/**
 * Shown at once on a page change while the server renders the next page (the root layout reads cookies, so every page
 * is rendered on request): a page header, a strip of figures and the main block, in the shape most pages have.
 */
export default function RouteLoading() {
  return (
    <div role="status" aria-label={projectMessages.loading} className="grid gap-6">
      <div aria-hidden="true" className="grid gap-2">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-4 w-40" />
      </div>
      <div aria-hidden="true" className="grid gap-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    </div>
  );
}
