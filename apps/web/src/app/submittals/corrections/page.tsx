import type { Metadata } from 'next';
import { ConflictsPage } from '@/features/register';

export const metadata: Metadata = { title: 'Correction conflicts' };

export default function CorrectionConflictsRoute() {
  return <ConflictsPage />;
}
