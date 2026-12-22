import { Card, ConcentricCircles } from '@innovo/ui';
import type { ReactNode } from 'react';
import { Logo } from '@/shared/brand';

/** The standard card, lifted a little more than the page's cards (--shadow-2; important, as .glass-card is unlayered CSS). */
const FORM_CARD = 'shadow-[var(--shadow-2)]!';

interface AuthFrameProps {
  title: string;
  description: string;
  children: ReactNode;
  /** split = the sign-in composition of v4 §14.3 (brand field + form); centred = change password. */
  layout?: 'centred' | 'split';
  /** The one plain line of the brand field (split only, hidden when stacked). */
  tagline?: string;
}

/**
 * Sign in, split composition (v4 §14.3): from 1024 px a brand field over 7 columns (rings anchored off-canvas at the
 * bottom start, the page's one graphic; the logo; one plain 24 / 300 line) and the form on a solid bordered card over 5
 * columns, its top at 28 vh. Stacked below: logo, then form, no line.
 */
function SplitFrame({ title, description, tagline, children }: Omit<AuthFrameProps, 'layout'>) {
  return (
    // Audit 2026-11-23 (P1): the brand field hugged the window edge (logo and line at x = 24) with 500 px of void before
    // the form. The composition now sits in a 72rem frame, the brand column is inset and the line is balanced.
    <div className="relative isolate mx-auto grid min-h-[calc(100dvh-9rem)] w-full max-w-[72rem] grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-5">
      <ConcentricCircles
        size={1400}
        className="pointer-events-none fixed -bottom-[700px] -start-[700px] -z-[1] max-w-none text-fg/14 [&_circle]:stroke-[1px] [&_circle]:[vector-effect:non-scaling-stroke]"
      />
      <div className="flex flex-col gap-6 lg:col-span-7 lg:ps-8 lg:pt-[28vh] xl:ps-12">
        <Logo width={144} />
        {tagline && (
          <p className="hidden max-w-[16ch] text-balance text-2xl font-light lg:block">{tagline}</p>
        )}
      </div>
      <div className="w-full max-w-[440px] lg:col-span-5 lg:pt-[28vh] [--color-field:var(--color-card)]">
        <Card className={FORM_CARD}>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="mb-6 mt-1 text-sm text-fg-muted">{description}</p>
          {children}
        </Card>
      </div>
    </div>
  );
}

/**
 * Sign-in and change-password frame (docs/design/v2-direction.md §9.10): the page canvas with the concentric circles
 * large behind, and one centred solid card (400 px, full width
 * minus 32 px at 360) under the Innovo logo. The circles are the page's only graphic and decorative.
 */
export function AuthFrame({ title, description, children, layout = 'centred', tagline }: AuthFrameProps) {
  if (layout === 'split') return <SplitFrame {...{ title, description, tagline }}>{children}</SplitFrame>;
  return (
    <div className="relative isolate flex min-h-[calc(100dvh-9rem)] items-center justify-center">
      {/* Fixed, so the rings bleed off the viewport instead of being clipped. 1 px keylines that fade out under the card. */}
      <ConcentricCircles
        size={1400}
        className="pointer-events-none fixed start-1/2 top-1/2 -z-[1] max-w-none -translate-x-1/2 -translate-y-1/2 text-fg/14 [mask-image:radial-gradient(circle_at_center,transparent_0,transparent_300px,#000_560px)] [&_circle]:stroke-[1px] [&_circle]:[vector-effect:non-scaling-stroke]"
      />
      <div className="w-full max-w-[420px] [--color-field:var(--color-card)]">
        <Logo className="mb-6 justify-center" />
        <Card className={FORM_CARD}>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="mb-6 mt-1 text-sm text-fg-muted">{description}</p>
          {children}
        </Card>
      </div>
    </div>
  );
}
