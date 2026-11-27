'use client';

import { useStatusLens, type FilterChip } from '@innovo/ui';
import { dashboardMessages as text } from '../messages';

/** Chip id of the pinned lens in the filter bar's chip row. */
export const LENS_CHIP_ID = 'lens';

export interface DashboardLens {
  /** What the page highlights now (pinned, else hovered letters); null when no lens is on. */
  lens: readonly string[] | null;
  hover: (codes: readonly string[] | null) => void;
  /** Pins the letters (pinning the same letters again releases them). */
  pin: (codes: readonly string[]) => void;
  unpin: () => void;
  /** The pinned lens as a chip for the filter bar ("Status: C · D"), empty when nothing is pinned. */
  chips: FilterChip[];
}

const none = () => undefined;

/**
 * The page's status lens (docs/design/v2-direction.md 14.3) from the design system's `StatusLensProvider`: hovering or
 * focusing letters highlights them in the ledger and every chart, a click pins them as a toolbar chip, Esc or the
 * chip's x releases. Display state only: it filters no data and recomputes nothing (pin = highlight, decided 20 Nov).
 */
export function useLens(): DashboardLens {
  const state = useStatusLens();
  const pinned = state?.pinned ?? null;
  const chips = pinned === null ? [] : [{ id: LENS_CHIP_ID, label: text.lensChip, value: pinned.join(' · ') }];
  return {
    lens: state?.lens ?? null,
    hover: state?.hover ?? none,
    pin: state?.pin ?? none,
    unpin: state?.unpin ?? none,
    chips,
  };
}
