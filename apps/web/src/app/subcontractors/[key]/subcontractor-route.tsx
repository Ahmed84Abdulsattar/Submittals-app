'use client';

import { SubmittalRecords } from '@/features/register';
import { SubcontractorProfilePage } from '@/features/subcontractors';

/**
 * Composes the subcontractor page with the register's cross-project records table: features never import each other,
 * so the route hands one to the other (a client component, because the slot is a function).
 */
export function SubcontractorRoute({ subcontractorKey }: { subcontractorKey: string }) {
  return (
    <SubcontractorProfilePage
      subcontractorKey={subcontractorKey}
      renderRecords={(query, caption) => <SubmittalRecords query={query} caption={caption} />}
    />
  );
}
