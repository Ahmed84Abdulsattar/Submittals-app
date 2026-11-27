import { Skeleton } from '@innovo/ui';

/** Placeholder for the chart grid (same rows as the real one); the tiles show their own loading state in the hero. */
export function DashboardSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-1 gap-6 md:grid-cols-6 xl:grid-cols-12">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-72 w-full md:col-span-3 xl:col-span-4" />
      ))}
      <Skeleton className="h-72 w-full md:col-span-6 xl:col-span-12" />
    </div>
  );
}
