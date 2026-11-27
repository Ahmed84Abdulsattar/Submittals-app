'use client';

import { Button, linkClass } from '@innovo/ui';
import { useEffect, useState } from 'react';
import { feedbackMessages as text } from './messages';
import { referenceOf } from './reference';
import { StatusScreen } from './status-screen';

/** A plain link (not the router): after a failure a full load is the surest way back. */
function HomeLink({ label }: { label: string }) {
  return (
    <a href="/" className={linkClass}>
      {label}
    </a>
  );
}

/** 404: the address matches no page. */
export function NotFoundScreen() {
  const m = text.notFound;
  return (
    <StatusScreen logo icon="search" eyebrow={m.eyebrow} title={m.title} message={m.message} actions={<HomeLink label={m.home} />} />
  );
}

/**
 * An unexpected failure while showing a page: "Something went wrong — try again" with a reference to quote. The error's
 * message and stack never reach the page; the browser console gets them with the same reference.
 */
export function ErrorScreen({ error, onRetry, logo }: { error: unknown; onRetry: () => void; logo?: boolean }) {
  const [reference] = useState(() => referenceOf(error));
  useEffect(() => {
    console.error(`[${reference}]`, error);
  }, [reference, error]);
  const m = text.error;
  return (
    <StatusScreen
      logo={logo}
      icon="alert"
      eyebrow={m.eyebrow}
      title={m.title}
      message={m.message}
      reference={reference}
      actions={
        <>
          <Button icon="revise" onClick={onRetry}>
            {m.retry}
          </Button>
          <HomeLink label={m.home} />
        </>
      }
    />
  );
}

/** The API does not answer (network down, 502 / 503 / 504 from the web server's forwarder). */
export function ApiOfflineScreen({ onRetry }: { onRetry: () => void }) {
  const m = text.offline;
  return (
    <StatusScreen
      icon="clock"
      eyebrow={m.eyebrow}
      title={m.title}
      message={m.message}
      actions={
        <Button icon="revise" onClick={onRetry}>
          {m.retry}
        </Button>
      }
    />
  );
}
