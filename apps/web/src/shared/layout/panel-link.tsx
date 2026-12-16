'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, type AnchorHTMLAttributes } from 'react';

type PanelLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

/**
 * A link of the side panel. The panel's links carry the project and log in view (ADR-0026), so every one of them gets a
 * new address when the project is switched; a plain `Link` then asked the server for each new address at once (7 to 12
 * requests per switch, D55 expects none). This one never prefetches by itself: it does so when the person shows they
 * are about to use it (pointer over it, keyboard focus, finger down), once per address.
 */
export function PanelLink({ href, onPointerEnter, onFocus, onTouchStart, ...rest }: PanelLinkProps) {
  const router = useRouter();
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
    />
  );
}
