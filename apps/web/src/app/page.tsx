import type { Metadata } from 'next';
import { DashboardPage } from '@/features/dashboard';

// The layout's title template does not apply to the page of its own segment (Next.js), so the home page writes it out.
export const metadata: Metadata = { title: { absolute: 'Dashboard | Innovo Submittals' } };

export default DashboardPage;
