import type { ReactElement } from 'react';
import { ScopeBar } from './scope-bar';

/**
 * A page as the shell shows it: the scope bar (Project and Log, ADR-0026) above it. Page tests that pick a project or a
 * log do it there, as a user does.
 */
export function withScopeBar(page: ReactElement): ReactElement {
  return (
    <>
      <ScopeBar />
      {page}
    </>
  );
}
