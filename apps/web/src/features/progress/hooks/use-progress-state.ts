'use client';

import { LogTypeSchema, type LogType } from '@innovo/contracts';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';
import { hrefOf, replaceUrl } from '@/shared/navigation';

export interface ProgressState {
  logType: LogType;
  /** The month shown in the detail, or null for the default (the current month). */
  month: string | null;
  /** The month the shown one is compared with, or null. */
  compare: string | null;
  /** A specific snapshot version of the shown month, or null for the latest. */
  version: number | null;
}

export interface ProgressUrl extends ProgressState {
  set: (patch: Partial<ProgressState>) => void;
}

const KEYS = { logType: 'logType', month: 'month', compare: 'compare', version: 'version' } as const;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function parse(params: URLSearchParams): ProgressState {
  const logType = LogTypeSchema.safeParse(params.get(KEYS.logType));
  const version = Number(params.get(KEYS.version));
  const month = params.get(KEYS.month);
  const compare = params.get(KEYS.compare);
  return {
    logType: logType.success ? logType.data : 'SD',
    month: month !== null && MONTH.test(month) ? month : null,
    compare: compare !== null && MONTH.test(compare) ? compare : null,
    version: Number.isInteger(version) && version > 0 ? version : null,
  };
}

/** Log type, shown month, comparison month and version, kept in the URL (the `project` parameter is left alone). */
export function useProgressState(): ProgressUrl {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const state = parse(new URLSearchParams(search));
  const set = useCallback(
    (patch: Partial<ProgressState>) => {
      const next = { ...parse(new URLSearchParams(search)), ...patch };
      const params = new URLSearchParams(search);
      params.set(KEYS.logType, next.logType);
      for (const key of ['month', 'compare', 'version'] as const) {
        const value = next[key];
        if (value === null) params.delete(KEYS[key]);
        else params.set(KEYS[key], String(value));
      }
      replaceUrl(hrefOf(pathname, params));
    },
    [pathname, search],
  );
  return { ...state, set };
}
