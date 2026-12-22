import type { AnchorHTMLAttributes, ComponentType } from 'react';
import { Icon } from '../../icons/icon';

/** Anything that renders an anchor: "a" (default) or the router's Link. */
export type LinkComponent = ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

/**
 * One step of the trail. A last step without `href` is the current page. When the trail lists only the parents (the
 * H1 names the page), every step is a link and none is current; set `current` to mark a linked step as the page.
 */
export interface Crumb {
  label: string;
  href?: string;
  current?: boolean;
}

export interface BreadcrumbsProps {
  items: readonly Crumb[];
  /** Renders the links (the router's Link in the app). Default a plain anchor. */
  linkComponent?: LinkComponent;
  /** Accessible name of the trail. Default "Breadcrumb". */
  label?: string;
}

const Anchor: LinkComponent = ({ children, ...rest }) => <a {...rest}>{children}</a>;

const LINK =
  'ui-focus rounded-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline focus-visible:text-fg';

/**
 * The trail above a child page's title: "Import and sync > Files > i128 SD log.xlsx". A nav landmark named
 * "Breadcrumb" with an ordered list; the separators are drawn, not read; the current page (if it is in the trail)
 * carries aria-current="page". 14 px, muted, sentence case; long names wrap instead of being cut.
 */
export function Breadcrumbs({ items, linkComponent: Link = Anchor, label = 'Breadcrumb' }: BreadcrumbsProps) {
  if (items.length === 0) return null;
  const last = items.length - 1;
  return (
    <nav aria-label={label} className="mb-1 text-sm">
      <ol className="m-0 flex list-none flex-wrap items-center gap-x-1.5 gap-y-1 p-0">
        {items.map((crumb, i) => (
          <li key={`${i}-${crumb.label}`} className="inline-flex min-w-0 items-center gap-1.5">
            {i > 0 && <Icon name="chevron-right" size={16} className="shrink-0 text-fg-muted" />}
            {(crumb.current ?? (i === last && crumb.href === undefined)) ? (
              <CurrentCrumb crumb={crumb} Link={Link} />
            ) : crumb.href === undefined ? (
              <span className="text-fg-muted wrap-anywhere">{crumb.label}</span>
            ) : (
              <Link href={crumb.href} className={`${LINK} wrap-anywhere`}>
                {crumb.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function CurrentCrumb({ crumb, Link }: { crumb: Crumb; Link: LinkComponent }) {
  if (crumb.href === undefined) {
    return (
      <span aria-current="page" className="font-medium text-fg wrap-anywhere">
        {crumb.label}
      </span>
    );
  }
  return (
    <Link href={crumb.href} aria-current="page" className={`${LINK} font-medium text-fg wrap-anywhere`}>
      {crumb.label}
    </Link>
  );
}
