import type { CorrectionStatus } from '@innovo/contracts';
import { forbidden, type RequestAuth } from '../../../common';

/** The conflict review list (`?status=CONFLICT`) is the Technical Manager's; every other list is read by who reads the register. */
export function assertMayReview(auth: RequestAuth, status: readonly CorrectionStatus[] | undefined): void {
  if (status?.includes('CONFLICT') === true && !auth.permissions.includes('submittal:correct'))
    throw forbidden('The conflict review list is for the Technical Manager.');
}
