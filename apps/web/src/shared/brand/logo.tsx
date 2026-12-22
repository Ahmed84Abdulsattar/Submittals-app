import { cx } from '@innovo/ui';

interface LogoProps {
  /** Width in px; the height follows the logo's 120 x 26 proportions. */
  width?: number;
  className?: string;
}

/**
 * The Innovo logo: the slate file on light, the white file on dark (both served from public/, no CDN). Only the light
 * one carries the name, so a screen reader reads "Innovo" once.
 */
export function Logo({ width = 120, className }: LogoProps) {
  const size = { width, height: Math.round((width * 26) / 120) };
  return (
    <div className={cx('flex', className)}>
      <img src="/innovo-slate.svg" alt="Innovo" {...size} style={{ inlineSize: width }} className="h-auto [[data-theme=dark]_&]:hidden" />
      <img src="/innovo-white.svg" alt="" {...size} style={{ inlineSize: width }} className="hidden h-auto [[data-theme=dark]_&]:block" />
    </div>
  );
}
