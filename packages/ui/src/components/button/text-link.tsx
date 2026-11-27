import type { AnchorHTMLAttributes } from 'react';
import { cx } from '../../lib/cx';

/**
 * Action link (D36, the default): a tertiary pill, 36 px tall, tinted fill with a 1 px tint edge, label 14 / 600 and a
 * trailing chevron drawn by `ui-action` (so a router Link with only `className={linkClass}` gets it too). Hover lifts
 * 1 px with the glow and nudges the chevron 2 px; press scales to 0.97 (interaction.css). Use it for "Show all",
 * "All files", "Details", "Review rows", "Change" and every other link or button that is an action.
 */
export const linkClass =
  'ui-focus ui-press ui-raise ui-action inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-edge-tint bg-tint px-3 text-sm font-semibold text-fg no-underline hover:bg-tint-hover active:bg-tint-press aria-disabled:cursor-not-allowed aria-disabled:opacity-(--opacity-disabled)';

/**
 * Inline link, ONLY for a link inside running text or a name that is the link (a file name in a sentence): slate,
 * underlined at rest (1 px), hover thickens to 2 px with an aqua tint behind (the fade comes from ui-tint).
 */
export const inlineLinkClass =
  'ui-focus ui-tint cursor-pointer rounded-sm text-fg underline decoration-(--underline) decoration-1 underline-offset-4 hover:bg-selected hover:decoration-fg hover:decoration-2 active:bg-selected';

export interface TextLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  /** A link inside a sentence: underlined text instead of the action pill. */
  inline?: boolean;
}

/** An action link that looks like a button (default) or, with `inline`, an underlined link in running text. */
export function TextLink({ inline, className, children, ...rest }: TextLinkProps) {
  return (
    <a className={cx(inline ? inlineLinkClass : linkClass, className)} {...rest}>
      {children}
    </a>
  );
}
