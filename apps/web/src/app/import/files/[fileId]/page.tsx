import type { Metadata } from 'next';
import { FileDetailPage } from '@/features/files';

export const metadata: Metadata = { title: 'File' };

export default async function Page({ params }: { params: Promise<{ fileId: string }> }) {
  const { fileId } = await params;
  return <FileDetailPage fileId={decodeURIComponent(fileId)} />;
}
