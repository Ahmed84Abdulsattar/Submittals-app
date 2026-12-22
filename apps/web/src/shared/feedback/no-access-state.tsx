'use client';

import Link from 'next/link';
import { EmptyState, linkClass } from '@innovo/ui';
import { feedbackMessages as text } from './messages';

interface NoAccessStateProps {
  /** What the person cannot do here ("Only administrators manage users"). */
  title: string;
  /** One line: who can, or where the same information is. */
  description: string;
}

/**
 * The one "not for your role" state of every page opened by its address by somebody without the permission: a title,
 * one line and the way back to the dashboard. No rings (they belong to first-run empty pages).
 */
export function NoAccessState({ title, description }: NoAccessStateProps) {
  return (
    <div role="alert" data-testid="no-access">
      <EmptyState
        graphic={false}
        className="px-0! sm:px-0!"
        title={title}
        description={description}
        action={
          <Link href="/" className={linkClass}>
            {text.noAccess.home}
          </Link>
        }
      />
    </div>
  );
}
