'use client';

import { Button, ConcentricCircles, Icon, type IconName } from '@innovo/ui';
import { useState, type ReactNode } from 'react';
import { feedbackMessages as text } from './messages';

export interface StatusScreenProps {
  /** Small line above the title ("Error 404"). */
  eyebrow: string;
  title: string;
  message: string;
  icon: IconName;
  /** The next steps (one primary button, at most one more). */
  actions: ReactNode;
  /** Id to quote to support (error digest); shown with a copy button. */
  reference?: string;
  /** Pages without the side panel (404, root failure) carry the Innovo logo themselves. */
  logo?: boolean;
}

/** The slate logo on light, the white one on dark (the files of public/, no CDN). */
function Logo() {
  return (
    <div className="mb-6">
      <img src="/innovo-slate.svg" alt="Innovo" width={120} height={26} className="h-auto [[data-theme=dark]_&]:hidden" />
      <img src="/innovo-white.svg" alt="" width={120} height={26} className="hidden h-auto [[data-theme=dark]_&]:block" />
    </div>
  );
}

function Reference({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard?.writeText(value).then(() => setCopied(true), () => undefined);
  return (
    <p className="m-0 flex flex-wrap items-center gap-2 text-caption text-fg-muted">
      <span>{text.reference}:</span>
      <code data-testid="error-reference" className="rounded-sm bg-tint px-1.5 py-0.5 font-mono text-fg select-all">
        {value}
      </code>
      <Button variant="ghost" size="sm" icon={copied ? 'check' : undefined} onClick={copy}>
        {copied ? text.copied : text.copy}
      </Button>
    </p>
  );
}

/**
 * The app's full-page status (404, unexpected error, server unavailable) in the Option A look: content glass on the
 * page canvas, the brand rings cropped at the top-end corner, a start-aligned sentence and the next step. Works at
 * 360 px; the title is the page's h1 and focus can reach every action.
 */
export function StatusScreen({ eyebrow, title, message, icon, actions, reference, logo = false }: StatusScreenProps) {
  return (
    <section aria-labelledby="status-title" className="relative isolate mx-auto mt-[8vh] w-full max-w-[40rem] overflow-hidden rounded-2xl border border-edge bg-card/95 p-6 shadow-[var(--glass-highlight)] sm:p-10">
      <ConcentricCircles size={260} className="pointer-events-none absolute -end-24 -top-24 -z-[1] text-fg/10" />
      {logo && <Logo />}
      <span className="inline-flex size-12 items-center justify-center rounded-full border border-edge-tint bg-tint">
        <Icon name={icon} size={24} />
      </span>
      <p className="m-0 mt-5 text-overline font-semibold uppercase tracking-[0.08em] text-fg-muted">{eyebrow}</p>
      <h1 id="status-title" className="m-0 mt-1 text-3xl font-semibold tracking-[-0.02em] text-balance">
        {title}
      </h1>
      <p className="m-0 mt-3 max-w-prose text-sm text-fg-muted text-pretty">{message}</p>
      <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div>
      {reference && (
        <div className="mt-6 border-t border-edge pt-4">
          <Reference value={reference} />
        </div>
      )}
    </section>
  );
}
