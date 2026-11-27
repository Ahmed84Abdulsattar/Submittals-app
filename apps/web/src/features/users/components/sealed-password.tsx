'use client';

import { useEffect, useState } from 'react';
import { canAnimate, cx } from '@innovo/ui';

/** Each glyph resolves 24 ms after the previous one; the whole reveal never takes longer than 400 ms (14.3 Users). */
const STEP_MS = 24;
const MAX_MS = 400;

/** How many glyphs are resolved: all at once with reduced motion (or no matchMedia), else left to right. */
function useResolved(length: number): number {
  const [animated] = useState(canAnimate);
  const [resolved, setResolved] = useState(animated ? 0 : length);
  useEffect(() => {
    if (resolved >= length) return undefined;
    const step = Math.min(STEP_MS, MAX_MS / Math.max(1, length));
    const timer = setTimeout(() => setResolved((n) => n + 1), step);
    return () => clearTimeout(timer);
  }, [resolved, length]);
  return resolved;
}

/**
 * The one-time password in a sealed field: glyphs resolve left to right from muted placeholders to the final
 * characters. The DOM text is always exactly the password (select-all and copy work at any moment); unresolved glyphs
 * are drawn transparent with a placeholder dot over them.
 */
export function SealedPassword({ password }: { password: string }) {
  const resolved = useResolved(password.length);
  const chars = Array.from(password);
  return (
    <code
      data-testid="temporary-password"
      className="block min-w-0 flex-1 select-all break-all rounded-control border border-field-edge bg-field px-3 py-2 font-mono text-base tracking-[0.06em] shadow-[var(--field-inset)]"
    >
      {chars.map((char, index) => (
        <span
          // The password never changes while the dialog is open, so its position is a stable key.
          key={index}
          className={cx(
            'relative transition-colors duration-(--dur-state)',
            index >= resolved && "text-transparent before:absolute before:inset-0 before:text-center before:text-fg-muted before:content-['·']",
          )}
        >
          {char}
        </span>
      ))}
    </code>
  );
}
