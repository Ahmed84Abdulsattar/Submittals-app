'use client';

import { ErrorScreen } from '@/shared/feedback';

/** Any page that fails to render: "Something went wrong — try again" with a reference, never the error itself. */
export default function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorScreen error={error} onRetry={retry} />;
}
