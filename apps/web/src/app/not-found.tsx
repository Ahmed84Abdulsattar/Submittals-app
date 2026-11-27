import type { Metadata } from 'next';
import { NotFoundScreen } from '@/shared/feedback';

export const metadata: Metadata = { title: 'Page not found' };

/** Branded 404 inside the app frame (signed-out visitors are sent to sign in first by the AuthGate). */
export default function NotFound() {
  return <NotFoundScreen />;
}
