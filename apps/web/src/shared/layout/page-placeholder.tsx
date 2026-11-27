import { t, type MessageKey } from '../i18n';

/** Temporary body for screens that are not built yet (F3 replaces each one). */
export function PagePlaceholder({ titleKey }: { titleKey: MessageKey }) {
  return (
    <>
      <h1 className="text-2xl font-semibold">{t(titleKey)}</h1>
      <section className="mt-6 rounded-lg border border-grey/40 bg-white p-6">
        <p className="text-ink-muted">{t('placeholder.body')}</p>
      </section>
    </>
  );
}
