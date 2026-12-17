import { projectMessages } from './messages';

/**
 * A reference in a table cell, its revision on a line of its own. References run to 50 characters without a space: they
 * break inside the code, so they never run into the next column. The column needs `wrap: true`.
 */
export function SubmittalRef({ submittalRef, rev }: { submittalRef: string; rev: number }) {
  return (
    <span className="block min-w-0">
      <span className="block font-semibold wrap-anywhere">{submittalRef}</span>
      <span className="block text-caption font-normal text-fg-muted">{projectMessages.rev(rev)}</span>
    </span>
  );
}
