import { Fragment } from 'react';
import { cx } from '../../lib/cx';
import { shortcutLabels, shortcutText } from '../../lib/shortcuts';
import { useApplePlatform } from '../../lib/use-shortcut';

export interface KbdProps {
  /** Shortcut spec as for `useShortcut`: "mod+k", "/", "g d". Windows shows Ctrl, macOS ⌘. */
  shortcut: string;
  /** "default" on surfaces, "dark" on the slate rail and the hero. */
  tone?: 'default' | 'dark';
  className?: string;
}

/** One key cap: 20 px tall, 11 / 600, tinted fill with a hairline edge (no new colour, glass tint tokens). */
export const kbdCapClass =
  'inline-flex h-5 min-w-5 items-center justify-center rounded-md border px-1.5 font-sans text-overline font-semibold leading-none';

/**
 * Key hint (section 14.5): shown in tooltips, menus and the command palette. Sequence steps are separated by a
 * muted "then"; the accessible text is one phrase ("Ctrl+K", "G then D").
 */
export function Kbd({ shortcut, tone = 'default', className }: KbdProps) {
  const apple = useApplePlatform();
  const steps = shortcutLabels(shortcut, apple);
  const caps = tone === 'dark' ? 'border-hero-line bg-hero-tile text-hero-fg' : 'border-line bg-subtle text-fg-muted';
  return (
    <span className={cx('inline-flex items-center gap-1 whitespace-nowrap', className)}>
      <span className="sr-only">{shortcutText(shortcut, apple)}</span>
      <span aria-hidden="true" className="inline-flex items-center gap-1">
        {steps.map((step, i) => (
          <Fragment key={i}>
            {i > 0 && <span className="text-overline text-fg-muted">then</span>}
            {step.map((key, k) => (
              <kbd key={k} className={cx(kbdCapClass, caps)}>
                {key}
              </kbd>
            ))}
          </Fragment>
        ))}
      </span>
    </span>
  );
}
