import type { ReactNode } from 'react';
import { Card, ErrorState, Skeleton } from '@innovo/ui';
import { busyMessageOf } from '../api';
import { projectMessages } from './messages';

interface ReportBoundaryProps {
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  /** Shown while loading; defaults to a generic block. */
  skeleton?: ReactNode;
  children: ReactNode;
}

function DefaultSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-4">
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}

/** The loading and error states every report screen shares; the screen supplies only the loaded content. */
export function ReportBoundary({ isLoading, error, onRetry, skeleton, children }: ReportBoundaryProps) {
  if (error) {
    return (
      <Card>
        <ErrorState
          title={projectMessages.loadFailedTitle}
          message={busyMessageOf(error) ?? projectMessages.loadFailedMessage}
          details={error.message}
          onRetry={onRetry}
        />
      </Card>
    );
  }
  if (isLoading) {
    return (
      <div role="status" aria-label={projectMessages.loading}>
        {skeleton ?? <DefaultSkeleton />}
      </div>
    );
  }
  return <>{children}</>;
}
