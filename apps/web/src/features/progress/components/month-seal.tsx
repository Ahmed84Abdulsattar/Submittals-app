'use client';

import { useEffect, useRef } from 'react';
import { canAnimateRich } from '@innovo/ui';

/** `--ease-out-expo` as a literal: the Web Animations API does not read custom properties. */
const EASE_OUT_EXPO = 'cubic-bezier(0.16, 1, 0.3, 1)';

/** The 3-ring seal glyph (an icon, 1 px rings; slate on light, aqua on dark through the focus colour). */
function SealGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width={20}
      height={20}
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1" />
      <circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" strokeWidth="1" />
      <circle cx="10" cy="10" r="3" fill="currentColor" />
    </svg>
  );
}

/**
 * The stamp (v4 14.3 month seal): the newest seal lands from scale 1.6 to 1 in 360 ms expo, then one ring ripples
 * outward and fades (600 ms, once). Reduced motion or a low-power device: the seal is simply there.
 */
function useStamp(stamp: boolean, version: number) {
  const seal = useRef<HTMLSpanElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = seal.current;
    if (!stamp || !el || !canAnimateRich() || typeof el.animate !== 'function') return;
    el.animate(
      [
        { transform: 'scale(1.6)', opacity: 0 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 360, easing: EASE_OUT_EXPO },
    );
    ring.current?.animate(
      [
        { transform: 'scale(1)', opacity: 0.6 },
        { transform: 'scale(2.4)', opacity: 0 },
      ],
      { duration: 600, delay: 360, easing: 'ease-out', fill: 'both' },
    );
  }, [stamp, version]);
  return { seal, ring };
}

interface MonthSealProps {
  /** The closed month's latest version: a re-close stacks a second seal 3 px offset ("v2"). */
  version: number;
  /** True right after an admin closed or re-closed this month: the newest seal is stamped. */
  stamp?: boolean;
}

export function MonthSeal({ version, stamp = false }: MonthSealProps) {
  const { seal, ring } = useStamp(stamp, version);
  const stacked = version > 1;
  return (
    <span
      data-seal={version}
      data-stamp={stamp || undefined}
      className="relative inline-block size-5 text-(--focus)"
    >
      {stacked && <SealGlyph className="absolute -top-0.75 start-0.75 opacity-45" />}
      {/* The key remounts the newest seal on a re-close, so the stamp plays for the new version only. */}
      <span key={version} ref={seal} className="absolute inset-0 inline-block">
        <SealGlyph />
        <span
          ref={ring}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full border border-current opacity-0"
        />
      </span>
    </span>
  );
}

/** The live month's mark: a static dot (it is still moving, so nothing about it animates). */
export function LiveDot() {
  return <span aria-hidden="true" className="inline-block size-2 rounded-full bg-(--focus)" />;
}
