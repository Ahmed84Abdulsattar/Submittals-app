'use client';

import { Icon } from '@innovo/ui';
import { MockApiUnavailableError, useHealth } from '../api';
import { mockUnavailableMessages as text } from './messages';

/** Explains why the demo API is not running (insecure page, no service worker...) instead of leaving empty screens. */
export function MockUnavailableBanner() {
  const { error } = useHealth();
  if (!(error instanceof MockApiUnavailableError)) return null;
  return (
    <div role="alert" className="mx-auto mt-4 w-full max-w-7xl px-4 sm:px-6">
      <p className="flex items-start gap-2 rounded-md border border-rejected bg-rejected-tint p-3 text-sm">
        <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
        <span>
          <strong className="font-semibold">{text.title}.</strong> {text[error.reason]}
        </span>
      </p>
    </div>
  );
}
