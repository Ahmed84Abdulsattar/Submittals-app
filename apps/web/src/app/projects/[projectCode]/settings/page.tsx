import type { Metadata } from 'next';
import { SettingsView } from './settings-view';

export const metadata: Metadata = { title: 'Project settings' };

export default async function Page({ params }: { params: Promise<{ projectCode: string }> }) {
  const { projectCode } = await params;
  return <SettingsView projectCode={decodeURIComponent(projectCode)} />;
}
