import { Skeleton } from '@innovo/ui';

const WIDTHS = ['w-3/4', 'w-full', 'w-2/3'] as const;

/**
 * A drawer panel that is loading: lines in the place of the content (three by default, one for an inline strip), so
 * the drawer does not jump when each tab arrives. `label` is what a screen reader hears ("Loading comments").
 */
export function PanelSkeleton({ label, lines = 3 }: { label: string; lines?: 1 | 3 }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-3">
      {WIDTHS.slice(0, lines).map((width) => (
        <Skeleton key={width} className={`h-4 ${lines === 1 ? 'w-full' : width}`} />
      ))}
    </div>
  );
}
