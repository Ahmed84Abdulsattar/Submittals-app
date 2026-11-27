'use client';

// The root layout failed, so this page brings its own document, styles and font (bundled, no CDN: ADR-0002).
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/600.css';
import './globals.css';
import { ErrorScreen } from '@/shared/feedback';

/** Last resort when the root layout itself fails: the same branded error screen, in its own document. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="bg-page text-fg antialiased">
        <title>Something went wrong | Innovo Submittals</title>
        <main className="px-4 py-6 sm:px-6">
          <ErrorScreen logo error={error} onRetry={retry} />
        </main>
      </body>
    </html>
  );
}
