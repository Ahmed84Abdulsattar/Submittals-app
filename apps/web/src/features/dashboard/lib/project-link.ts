import type { LogType } from '@innovo/contracts';
import { buildReportParams } from '@/shared/filters';

/** A project's dashboard on the log in view (D40: the log travels in the URL; Shop Drawings, the default, is left out). */
export function projectHref(code: string, logType: LogType): string {
  const params = buildReportParams(new URLSearchParams(), { logType }).toString();
  const path = `/projects/${encodeURIComponent(code)}`;
  return params ? `${path}?${params}` : path;
}

/**
 * The project code of a dashboard path `/projects/<code>` (null for any other path). D55: a project switch on the
 * dashboard writes the new path in the browser (no server round trip), so the page reads the code from the pathname,
 * not from the route params of the first render.
 */
export function projectCodeOf(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)\/?$/.exec(pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}
