import { Card, ConcentricCircles, cx } from '@innovo/ui';
import type { ReactNode } from 'react';

interface AuthFrameProps {
  title: string;
  description: string;
  children: ReactNode;
  /** split = the sign-in composition of v4 §14.3 (brand field + form); centred = change password. */
  layout?: 'centred' | 'split';
  /** The one plain line of the brand field (split only, hidden when stacked). */
  tagline?: string;
  /** Signing in: the rings pulse outward once per second (opacity only). */
  busy?: boolean;
}

function Logo({ className, width = 120 }: { className?: string; width?: number }) {
  const size = { width, height: Math.round((width * 26) / 120) };
  return (
    <div className={className}>
      <img src="/innovo-slate.svg" alt="Innovo" {...size} style={{ inlineSize: width }} className="h-auto [[data-theme=dark]_&]:hidden" />
      <img src="/innovo-white.svg" alt="" {...size} style={{ inlineSize: width }} className="hidden h-auto [[data-theme=dark]_&]:block" />
    </div>
  );
}

/**
 * Sign in, split composition (v4 §14.3): from 1024 px a brand field over 7 columns (rings anchored off-canvas at the
 * bottom start, the page's one graphic; the logo; one plain 28 / 300 line) and the form on content glass over 5
 * columns, its top at 28 vh. Stacked below: logo, then form, no line.
 */
function SplitFrame({ title, description, tagline, busy, children }: Omit<AuthFrameProps, 'layout'>) {
  return (
    // Audit 2026-11-23 (P1): the brand field hugged the window edge (logo and line at x = 24) with 500 px of void before
    // the form. The composition now sits in a 72rem frame, the brand column is inset and the line is balanced.
    <div className="relative isolate mx-auto grid min-h-[calc(100dvh-9rem)] w-full max-w-[72rem] grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-5">
      <ConcentricCircles
        size={1400}
        className={cx(
          'pointer-events-none fixed -bottom-[700px] -start-[700px] -z-[1] max-w-none text-fg/14 [&_circle]:stroke-[1px] [&_circle]:[vector-effect:non-scaling-stroke]',
          busy && 'motion-safe:animate-[ui-ring-pulse_1s_ease-out_infinite]',
        )}
      />
      <div className="flex flex-col gap-6 lg:col-span-7 lg:ps-8 lg:pt-[28vh] xl:ps-12">
        <Logo width={144} />
        {tagline && (
          <p className="hidden max-w-[16ch] text-balance text-3xl font-light tracking-[-0.015em] lg:block">{tagline}</p>
        )}
      </div>
      <div className="w-full max-w-[440px] lg:col-span-5 lg:pt-[28vh] [--color-field:var(--color-card)]">
        <Card className="bg-card/95!">
          <h1 className="text-3xl font-semibold tracking-[-0.02em]">{title}</h1>
          <p className="mb-6 mt-1 text-sm text-fg-muted">{description}</p>
          {children}
        </Card>
      </div>
    </div>
  );
}

/**
 * Sign-in and change-password frame (docs/design/v2-direction.md §9.10): the aura canvas (rendered at the
 * root) with the concentric circles large behind, and one centred content-glass card (400 px, full width
 * minus 32 px at 360) under the Innovo logo. The circles are the page's only graphic and decorative.
 */
export function AuthFrame({ title, description, children, layout = 'centred', tagline, busy = false }: AuthFrameProps) {
  if (layout === 'split') return <SplitFrame {...{ title, description, tagline, busy }}>{children}</SplitFrame>;
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-9rem)] items-center justify-center">
      {/* Fixed, so the rings bleed off the viewport instead of being clipped. 1 px keylines that fade out under the card. */}
      <ConcentricCircles
        size={1400}
        className="pointer-events-none fixed start-1/2 top-1/2 -z-[1] max-w-none -translate-x-1/2 -translate-y-1/2 text-fg/14 [mask-image:radial-gradient(circle_at_center,transparent_0,transparent_300px,#000_560px)] [&_circle]:stroke-[1px] [&_circle]:[vector-effect:non-scaling-stroke]"
      />
      <div className="w-full max-w-[420px] [--color-field:var(--color-card)]">
        <div className="mb-6 flex justify-center">
          <img src="/innovo-slate.svg" alt="Innovo" width={120} height={26} className="h-auto w-[120px] [[data-theme=dark]_&]:hidden" />
          <img src="/innovo-white.svg" alt="" width={120} height={26} className="hidden h-auto w-[120px] [[data-theme=dark]_&]:block" />
        </div>
        <Card className="bg-card/95!">
          <h1 className="text-3xl font-semibold tracking-[-0.02em]">{title}</h1>
          <p className="mb-6 mt-1 text-sm text-fg-muted">{description}</p>
          {children}
        </Card>
      </div>
    </div>
  );
}
