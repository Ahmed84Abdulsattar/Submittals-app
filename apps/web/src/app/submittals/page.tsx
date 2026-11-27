import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RegisterPage } from '@/features/register';

export const metadata: Metadata = { title: 'Register' };

/** The register keeps its filters in the URL (useSearchParams), which needs a Suspense boundary. */
export default function SubmittalsRoute() {
  return (
    <Suspense fallback={null}>
      <RegisterPage />
    </Suspense>
  );
}
