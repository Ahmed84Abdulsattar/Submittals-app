import type { Metadata } from 'next';
import { ConflictsPage } from '@/features/register';

export const metadata: Metadata = { title: 'Corrections' };

export default function CorrectionConflictsRoute() {
  return <ConflictsPage />;
}
