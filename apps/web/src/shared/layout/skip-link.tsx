import { t } from '../i18n';

/** First focusable element: lets keyboard users jump past the navigation (WCAG 2.4.1). */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:absolute focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-slate"
    >
      {t('app.skipToContent')}
    </a>
  );
}
