'use client';

import type { SharePointDeviceCode } from '@innovo/contracts';
import { Button, linkClass, useToast } from '@innovo/ui';
import { useEffect, useState } from 'react';
import { sharePointMessages } from '../sharepoint-messages';

const m = sharePointMessages.device;

/** Seconds left until the code expires. The card is keyed by the code, so a new code restarts the countdown. */
function useSecondsLeft(expiresInSeconds: number): number {
  const [deadline] = useState(() => Date.now() + expiresInSeconds * 1000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** The device-code challenge: code, link to the Microsoft page, copy button and an expiry countdown. */
export function SharePointDeviceCodeCard({ challenge }: { challenge: SharePointDeviceCode }) {
  const toast = useToast();
  const left = useSecondsLeft(challenge.expiresInSeconds);
  const copy = () =>
    navigator.clipboard.writeText(challenge.userCode).then(
      () => toast.show({ tone: 'success', title: m.copied }),
      () => toast.show({ tone: 'error', title: m.copyFailed }),
    );
  return (
    <section aria-label={m.title} className="rounded-xl border border-hair bg-tint p-4">
      <h3 className="text-base font-semibold">{m.title}</h3>
      <p className="mt-1 text-sm text-fg-muted">{m.instruction(challenge.verificationUri)}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p className="text-sm text-fg-muted">
          {m.code}{' '}
          <span className="select-all text-2xl font-semibold tracking-widest text-fg">{challenge.userCode}</span>
        </p>
        <Button variant="secondary" size="sm" icon="check" onClick={() => void copy()}>
          {m.copy}
        </Button>
        <a
          href={challenge.verificationUri}
          target="_blank"
          rel="noreferrer noopener"
          className={linkClass}
        >
          {m.open}
        </a>
      </div>
      <p role="timer" aria-live="off" className="mt-3 text-sm text-fg-muted">
        {left > 0 ? m.expiresIn(clock(left)) : m.expired}
      </p>
    </section>
  );
}
