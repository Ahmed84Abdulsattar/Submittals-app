'use client';

import { defaultTimeZone, setDefaultTimeZone } from '@innovo/ui';
import { useAppConfig } from './use-app-config';

/**
 * Every date and time of the app is shown in the business time zone of GET /app-config (Asia/Dubai). The zone is set
 * as the formatters' default before a data screen renders, so nothing paints in UTC first. Returns the zone in use, or
 * null while the answer is on its way, retries included. Only when every try has failed do the screens show, in the
 * zone they had, which the "Times in …" line then names.
 */
export function useBusinessTimeZone(enabled: boolean): string | null {
  const config = useAppConfig(enabled);
  const zone = config.data?.businessTimeZone;
  // Idempotent: the formatters read it during this same render.
  if (zone !== undefined) setDefaultTimeZone(zone);
  const settled = !enabled || zone !== undefined || config.isError;
  return settled ? defaultTimeZone() : null;
}
