import { currentSearch, navigationMock as sharedNavigationMock, resetUrl as sharedResetUrl } from '@/shared/test/navigation';

/** The register's tests use the shared next/navigation stand-in on the register's path. */
export const navigationMock = sharedNavigationMock('/submittals');

export { currentSearch };

export function resetUrl(initial = ''): void {
  sharedResetUrl(initial, '/submittals');
}
