import Link from 'next/link';
import { projectMessages } from './messages';

/** Link to the import wizard, styled like the primary Button (it navigates, so it is a link, not a button). */
export function ImportLink() {
  return (
    <Link
      href="/import"
      className="ui-focus inline-flex min-h-11 items-center justify-center rounded-md border border-primary bg-primary px-4 text-sm font-medium text-on-primary hover:text-primary-hover-fg"
    >
      {projectMessages.importLink}
    </Link>
  );
}
