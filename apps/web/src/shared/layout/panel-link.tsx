'use client';

import Link, { useLinkStatus } from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, type AnchorHTMLAttributes } from 'react';
import { pathOf, usePendingTarget } from './route-transition';

type PanelLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

/**
 * A link of the side panel. The panel's links carry the project and log in view (ADR-0026), so every one of them gets a
 * new address when the project is switched; a plain `Link` then asked the server for each new address at once (7 to 12
 * requests per switch, D55 expects none). This one never prefetches by itself: it does so when the person shows they
 * are about to use it (pointer over it, keyboard focus, finger down), once per address.
 */
/** Marks the link while Next's own navigation of it runs (the browser has no View Transitions). */
function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? <span hidden data-link-pending="" /> : null;
}

/** This link's page is the one a navigation is on its way to (the click is taken over for the View Transition). */
function useClicked(href: string): boolean {
  const target = usePendingTarget();
  return target !== null && pathOf(target) === pathOf(href);
}

export function PanelLink({ href, onPointerEnter, onFocus, onTouchStart, children, ...rest }: PanelLinkProps) {
  const router = useRouter();
  const clicked = useClicked(href);
  const warmed = useRef<string | null>(null);
  const warm = () => {
    if (warmed.current === href) return;
    warmed.current = href;
    router.prefetch(href);
  };
  return (
    <Link
      {...rest}
      href={href}
      prefetch={false}
      // The clicked item lights at once (globals.css), before the next page has answered.
      data-route-pending={clicked ? '' : undefined}
      aria-busy={clicked || undefined}
      onPointerEnter={(e) => {
        warm();
        onPointerEnter?.(e);
      }}
      onFocus={(e) => {
        warm();
        onFocus?.(e);
      }}
      onTouchStart={(e) => {
        warm();
        onTouchStart?.(e);
      }}
    >
      {children}
      <LinkPending />
    </Link>
  );
}
