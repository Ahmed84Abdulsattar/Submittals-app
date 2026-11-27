import { cx } from '@innovo/ui';
import type { ReactNode } from 'react';

/**
 * D55: what is on screen while a project or filter switch loads (v4 14.4.5): the previous answer stays at 60 % and is
 * marked busy for assistive tech until the new one replaces it; never a skeleton.
 */
export function Refreshing({ busy, className, children }: { busy: boolean; className?: string; children: ReactNode }) {
  return (
    <div aria-busy={busy || undefined} className={cx('transition-opacity duration-(--motion-base)', busy && 'opacity-60', className)}>
      {children}
    </div>
  );
}
