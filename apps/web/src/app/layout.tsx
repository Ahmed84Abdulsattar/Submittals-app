import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
// Self-hosted brand font (ADR-0002: no CDN). Brand weights only: 300, 400, 500, 600.
import '@fontsource/poppins/300.css';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import './globals.css';
import { AppShell } from '@/shared/layout';
import { AuraBackdrop } from '@/shared/layout/aura-backdrop';
import { NAV_COOKIE, parseNavPreference, parseTheme, THEME_COOKIE } from '@/shared/layout/preferences';
import { AppProviders } from '@/shared/providers';

export const metadata: Metadata = {
  title: { template: '%s | Innovo Submittals', default: 'Innovo Submittals' },
  description: 'Shop drawing and material submittals: register, review and report.',
};

export const viewport: Viewport = { themeColor: '#122023' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The panel width and theme are cookies so the first paint is already right (no layout jump).
  const jar = await cookies();
  const nav = parseNavPreference(jar.get(NAV_COOKIE)?.value);
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  return (
    <html lang="en" data-theme={theme === 'dark' ? 'dark' : undefined}>
      <body className="bg-page text-fg antialiased">
        <AuraBackdrop />
        <AppProviders>
          <AppShell initialNav={nav} initialTheme={theme}>
            {children}
          </AppShell>
        </AppProviders>
      </body>
    </html>
  );
}
