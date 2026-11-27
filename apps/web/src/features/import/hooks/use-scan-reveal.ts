'use client';

import { useEffect, useState } from 'react';
import { canAnimate } from '@innovo/ui';
import { SCAN_STEP_MS, STAGE_IDS } from '../lib/scan';

const isLowPerf = (): boolean =>
  typeof document !== 'undefined' && document.documentElement.dataset.perf === 'low';

/**
 * How many scan stages are resolved. 0 until the analysis has answered (`answered`); then the first at once and one
 * more every `SCAN_STEP_MS`; one last step lets the final value land before the manifest replaces the scan (five steps,
 * 400 ms in all). Reduced motion, a low-performance device or tests: all at once.
 * `key` restarts the sequence for another file.
 */
export function useScanReveal(answered: boolean, key: unknown): { revealed: number; complete: boolean } {
  const total = STAGE_IDS.length;
  const steps = total + 1;
  const [state, setState] = useState({ key, revealed: 0 });
  // The workbook stage is the one the answer itself completes: it is done the moment the answer arrives.
  const revealed = Math.max(1, state.key === key ? state.revealed : 0);
  const instant = answered && (!canAnimate() || isLowPerf());

  useEffect(() => {
    if (!answered || instant || revealed >= steps) return;
    const timer = window.setTimeout(() => setState({ key, revealed: revealed + 1 }), SCAN_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [answered, instant, key, revealed, steps]);

  const shown = !answered ? 0 : instant ? steps : revealed;
  return { revealed: Math.min(total, shown), complete: shown >= steps };
}
