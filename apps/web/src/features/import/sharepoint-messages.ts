import { LOG_TYPE_NAMES } from '@innovo/contracts';
import { formatCount } from '@innovo/ui';
import { plural } from '@/shared/i18n';

/** Wording of the admin "SharePoint connection" panel (UK English, ADR-0004). */
export const sharePointMessages = {
  title: 'SharePoint connection',
  description: 'How the app reads the log files from SharePoint. A log with a new Project Code adds its project by itself, active at once. Only administrators see this.',
  loading: 'Loading the SharePoint connection',
  loadError: 'The SharePoint connection could not be loaded.',
  off: 'SharePoint sync is off. Manual upload is the fallback.',
  enabled: 'Sync on',
  disabled: 'Sync off',
  never: 'Never',
  mode: { delegated: 'Signed-in account (delegated)', app: 'Application (no sign-in)' },
  fields: { sync: 'Sync', mode: 'Access', signIn: 'Sign-in', account: 'Account', lastPoll: 'Last checked' },
  states: {
    NOT_REQUIRED: 'Not needed',
    SIGNED_OUT: 'Not signed in',
    PENDING: 'Waiting for you to enter the code',
    SIGNED_IN: 'Signed in',
    EXPIRED: 'Sign-in expired',
    FAILED: 'Sign-in failed',
  },
  folders: {
    title: 'Watched folders',
    caption: 'Folders the app watches in SharePoint',
    columns: { log: 'Log', folder: 'Folder', file: 'Current file', eTag: 'eTag' },
    logTypes: LOG_TYPE_NAMES,
    none: 'None yet',
  },
  signIn: 'Sign in to SharePoint',
  signInAgain: 'Sign in again',
  signInFailed: 'Sign-in could not be started. Please try again.',
  checkNow: 'Check now',
  checking: 'Checking SharePoint…',
  checkFailed: 'SharePoint could not be checked. Sign in again or try later.',
  /** In "Needs your attention": what stops the logs from arriving. */
  notices: {
    late: (when: string) => `SharePoint not checked since ${when}`,
    never: 'SharePoint has not been checked yet',
    lateHint: 'The figures may be behind the Excel files. Use Check now in the SharePoint connection card; if it does not help, the server needs a look.',
    signIn: 'The sign-in to SharePoint is not valid',
    signInHint: 'No log is read until somebody signs in. Use the sign-in button in the SharePoint connection card.',
    missingTitle: (n: number) =>
      `${plural(n, 'log is', 'logs are')} no longer in ${n === 1 ? 'its SharePoint folder' : 'their SharePoint folders'}`,
    missingHint: 'The last figures stay on the dashboards. Put the file back in its folder, or upload the log by hand.',
    missing: (code: string, log: string) => `The log of ${code} ${log} is no longer in its folder`,
    missingSince: (when: string) => `noticed ${when}`,
    missingMore: (n: number) => `and ${formatCount(n)} more`,
  },
  device: {
    title: 'Enter this code to sign in',
    instruction: (uri: string) => `Open ${uri} and enter the code below.`,
    code: 'Code',
    open: 'Open sign-in page',
    copy: 'Copy code',
    copied: 'Code copied',
    copyFailed: 'The code could not be copied. Select it and copy it by hand.',
    expiresIn: (time: string) => `Expires in ${time}`,
    expired: 'The code has expired. Start the sign-in again.',
  },
} as const;
