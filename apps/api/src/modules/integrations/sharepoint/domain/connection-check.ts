import { GraphRequestError, SharePointSignInRequiredError, TokenDecryptionError, WatchedFolderNotFoundError } from './errors';

/** One step of the go-live connection check (D58): token -> site -> library -> each watched folder. */
export type CheckStepName = 'token' | 'site' | 'library' | 'folder';
export type CheckStatus = 'ok' | 'failed' | 'skipped';

export interface CheckStep {
  readonly step: CheckStepName;
  /** Log type of a folder step (SD, MS, AB). */
  readonly logType?: string;
  readonly status: CheckStatus;
  /** What was found, or what to fix. Never a token, secret or raw Graph answer. */
  readonly detail: string;
  /** Folder steps: files directly in the folder, and how many of them are .xlsx workbooks. */
  readonly files?: number;
  readonly workbooks?: number;
}

const STATUS_HINTS: Readonly<Record<CheckStepName, Readonly<Record<number, string>>>> = {
  token: {
    400: 'Entra ID refused the request: check SHAREPOINT_TENANT_ID and SHAREPOINT_CLIENT_ID.',
    401: 'Entra ID rejected the app credentials: check SHAREPOINT_CLIENT_ID and SHAREPOINT_CLIENT_SECRET (expired?).',
  },
  site: {
    401: 'Microsoft Graph rejected the token: the app registration needs the Sites.Selected application permission with admin consent.',
    403: 'The app has no access to this site: IT must grant it (Sites.Selected, read) on the site.',
    404: 'The site was not found: check SHAREPOINT_SITE_URL.',
  },
  library: {
    403: 'The app may not read the site’s document library: IT must grant read access on the site.',
    404: 'The site has no default document library.',
  },
  folder: {
    403: 'The app may not read this folder.',
    404: 'The folder was not found in the site’s default document library: check the folder path.',
  },
};

/** The reason a step failed, as an admin can act on it; unknown failures name the step only (the cause is logged). */
export function explainFailure(step: CheckStepName, error: unknown): string {
  if (error instanceof WatchedFolderNotFoundError) return STATUS_HINTS.folder[404] ?? error.message;
  if (error instanceof SharePointSignInRequiredError || error instanceof TokenDecryptionError) return error.message;
  if (error instanceof GraphRequestError) {
    const hint = STATUS_HINTS[step][error.status];
    if (hint !== undefined) return hint;
    if (error.status === 0) return `Microsoft could not be reached or answered unexpectedly (${error.what}).`;
    return `Microsoft answered HTTP ${error.status}.`;
  }
  return 'The request failed (no answer from Microsoft: check outbound HTTPS to login.microsoftonline.com and graph.microsoft.com).';
}
