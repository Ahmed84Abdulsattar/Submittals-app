'use client';

import { useEffect, useRef } from 'react';
import { LOG_TYPES, type LogType } from '@innovo/contracts';
import { logTypeFor } from './report-filters';
import { useProjectOptions } from './use-project-options';

/**
 * The logs the Log switch offers: with ONE project chosen, only the logs that project has (`logTypes` of the project
 * list); with all projects (null), or while the list loads, all three. When the current log is not one of the project's,
 * `onSwitch` is called once with the project's first log (SD → MS → AB); the caller replaces the URL state with it.
 * An automatic switch never sticks: when the next project has Shop Drawings, the switch goes back to it (D45); a log the
 * user picked is kept whenever the project has it.
 */
export function useProjectLogTypes(
  projectId: string | null,
  logType: LogType,
  onSwitch: (logType: LogType) => void,
): readonly LogType[] {
  const { projects } = useProjectOptions(false);
  const have = projectId ? projects.find((p) => p.id === projectId)?.logTypes : undefined;
  const available = have && have.length > 0 ? LOG_TYPES.filter((t) => have.includes(t)) : LOG_TYPES;
  const forced = useRef<LogType | null>(null);
  const switchTo = useRef(onSwitch);
  const key = available.join(',');
  useEffect(() => {
    switchTo.current = onSwitch;
  });
  useEffect(() => {
    const offered = key.split(',') as LogType[];
    const back = forced.current === logType && logType !== 'SD' && offered.includes('SD');
    const target = back ? 'SD' : logTypeFor(offered, logType);
    if (target === logType) {
      if (forced.current !== null && forced.current !== logType) forced.current = null;
      return;
    }
    forced.current = target === 'SD' ? null : target;
    switchTo.current(target);
  }, [key, logType]);
  return available;
}
