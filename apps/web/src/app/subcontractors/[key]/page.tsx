import type { Metadata } from 'next';
import { SubcontractorRoute } from './subcontractor-route';

export const metadata: Metadata = { title: 'Subcontractor' };

/** `/subcontractors/[key]`: one subcontractor across every project (D42); the key is the normalised name (ADR-0015 C). */
export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return <SubcontractorRoute subcontractorKey={decodeURIComponent(key)} />;
}
