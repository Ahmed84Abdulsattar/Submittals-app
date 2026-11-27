'use client';

import { apiMode, useHealth } from '../api';
import { t } from '../i18n';

/**
 * Which API the app is using, and whether it answers: an 11 px line at the foot of the side panel and the phone
 * drawer, under the user block (v4 §14.2 page foot, audit A12), so no page ends in a floating note. In the collapsed
 * rail only a short "Demo" / "Live" tag shows; the full sentence stays in its tooltip and for screen readers.
 */
export function ApiStatus() {
  const health = useHealth();
  if (health.isPending) return null;
  const full = health.isError ? t('api.unavailable') : apiMode === 'mock' ? t('api.mock') : t('api.live');
  const short = health.isError ? t('api.unavailableShort') : apiMode === 'mock' ? t('api.mockShort') : t('api.liveShort');
  return (
    <p data-testid="api-status" title={full} className="m-0 px-2 pt-2 text-overline leading-4 text-hero-muted text-pretty">
      <span className="[[data-collapsed=true]_&]:sr-only">{full}</span>
      <span aria-hidden="true" className="hidden text-center [[data-collapsed=true]_&]:block">
        {short}
      </span>
    </p>
  );
}
