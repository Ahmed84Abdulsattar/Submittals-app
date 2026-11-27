import type { Metadata } from 'next';
import { ProjectDashboardPage } from '@/features/dashboard';

export const metadata: Metadata = { title: 'Project dashboard' };

export default async function Page({ params }: { params: Promise<{ projectCode: string }> }) {
  const { projectCode } = await params;
  return <ProjectDashboardPage projectCode={decodeURIComponent(projectCode)} />;
}
