import { LOG_TYPE_NAMES, type AnalysisBlockedReason } from '@innovo/contracts';
import { formatCount } from '@innovo/ui';
import { plural } from '@/shared/i18n';

/** Wording of the one-step import (D30, D31). UK English, ADR-0004. */
export const flowMessages = {
  open: 'Upload Excel',
  title: 'Upload Excel',
  description:
    'Drop a Shop Drawing, Material or As Built log. The app reads the project and the format from the file.',
  drop: {
    title: 'Drop an Excel log here',
    hint: '.xlsx only. Files uploaded here are not copied to SharePoint.',
    choose: 'Choose a file',
    over: 'Drop the file to read it',
    zoneLabel: 'Drop zone for an Excel log',
    remove: (name: string) => `Remove ${name}`,
    notXlsx: 'This is not an .xlsx file. Save the log as an Excel workbook (.xlsx) and try again.',
    size: (bytes: number) =>
      bytes < 1024 * 1024
        ? `${Math.max(1, Math.round(bytes / 1024))} KB`
        : `${(bytes / 1024 / 1024).toFixed(1)} MB`,
  },
  readFailed: 'The file could not be read. Check your connection and try again.',
  summary: {
    title: 'What the file contains',
    format: 'Format',
    formats: { UNIFIED: 'Unified template', LEGACY: 'Old format' },
    formatHint: {
      UNIFIED: 'The current Innovo template.',
      LEGACY: 'Every revision is imported, MEP is excluded and overdue days are calculated.',
    },
    logType: 'Log type',
    logTypes: LOG_TYPE_NAMES,
    project: 'Project',
    detected: 'Detected in the file',
    projectExisting: 'Existing project',
    projectCreated: (code: string) => `New project ${code} · created when you import`,
    projectNone: 'No Project Code was found in the file. Enter it below.',
    change: 'Change',
    codeFromC4:
      'Read from cell C4. To import into another project, correct C4 and upload the file again.',
    done: 'Done',
    changeLogType: 'Change the log type',
    changeProject: 'Change the project',
    code: 'Project Code',
    name: 'Project name',
    nameRequired: 'Enter the project name.',
    codeRequired: 'Enter the Project Code.',
    codeInvalid: 'Letters, digits, dot, dash and underscore only.',
    missing: (fields: readonly string[]) =>
      fields.length > 0 ? `missing ${fields.join(', ')}` : 'incomplete',
  },
  skipReasons: {
    MISSING_MANDATORY: 'missing a required value',
    FORMULA_ERROR_IN_MANDATORY: 'a mandatory field has a formula error',
    MEP_EXCLUDED: 'MEP row, excluded',
  },
  /** Shown with the server's sentence when the analysis says the project's state refuses the file (before Import). */
  blockedTitle: 'This file cannot be imported into this project now',
  blockedAdvice: {
    PROJECT_ARCHIVED:
      'An administrator can activate the project on the Projects page, then import the file again.',
    LEGACY_UPLOAD_REFUSED: 'Upload the current-template (unified) file for this log instead.',
  } satisfies Record<AnalysisBlockedReason['code'], string>,
  blocked: {
    newProject: (code: string) =>
      `Only an administrator can create the new project ${code}. Ask an administrator to upload this file.`,
    legacy: 'Only an administrator can import an old-format log.',
  },
  /** The upload was saved before the file in use (a manual upload only): said before Import, never blocked. */
  older: {
    title: 'This file is older than the one in use',
    dates: (file: string, inUse: string) => `This file was saved on ${file}. The one in use was saved on ${inUse}.`,
    advice: (name: string) => `Importing it puts the log back to the older state. Cancel to keep ${name}.`,
    use: 'Use the older file',
  },
  submit: (n: number) => `Import ${plural(n, 'submittal')}`,
  submitEmpty: 'Import',
  cancel: 'Cancel',
  failed: 'The import could not be started. Please try again.',
  expired: 'This file was read too long ago. Choose it again to continue.',
  mapping: {
    intro: 'The columns of this old-format log were not recognised. Match them below, then import.',
  },
  done: {
    title: 'Import finished',
    running: 'Importing…',
    imported: (n: number, project: string) => `${plural(n, 'row')} imported into ${project}.`,
    /** A new version of a log already in the project: what changed since the previous file, not the total. */
    updated: (project: string, c: { added: number; changed: number; removed: number }) => {
      const parts = [
        c.added > 0 ? plural(c.added, 'new row') : '',
        c.changed > 0 ? `${formatCount(c.changed)} changed` : '',
        c.removed > 0 ? `${formatCount(c.removed)} removed` : '',
      ].filter(Boolean);
      return parts.length === 0 ? `${project} is up to date: no rows changed since the previous file.` : `${project} updated: ${parts.join(', ')}.`;
    },
    unchanged: (n: number) => `${plural(n, 'row')} unchanged`,
    /** Rows of the file that were not imported (MEP rows of an old-format log, rows without a Submittal Ref. No.). */
    left: (mep: number, skipped: number) =>
      [mep > 0 ? `${plural(mep, 'MEP row')} excluded` : '', skipped > 0 ? `${plural(skipped, 'row')} skipped` : '']
        .filter(Boolean)
        .join(' · '),
    importedPlain: (project: string) => `The log was imported into ${project}.`,
    held: {
      title: 'File read, not used yet',
      /** For who cannot decide it (an engineer). */
      others: 'An administrator has to confirm it before it counts. Until then the dashboards stay as they are.',
      admin: 'It counts only after you confirm it. Until then the dashboards stay as they are.',
      open: 'Check and confirm',
    },
    failed: 'The import did not finish.',
    register: 'Open register',
    dashboard: 'Open dashboard',
    updates: 'What changed',
    another: 'Upload another file',
    members: {
      open: 'Choose who can see this project',
      legend: 'Who can see this project',
      hint: 'Administrators always see every project, so you do not need to add yourself.',
      save: 'Save access',
      saved: 'Access saved',
      failed: 'The access could not be saved. Please try again.',
      none: 'There are no other active users yet.',
      usersFailed: 'The people to choose from could not be loaded.',
      add: 'Type a name or e-mail to add a person',
      noneChosen: 'Nobody added yet',
      allChosen: 'Every user is added',
    },
    projectCreated: (code: string) => `Project ${code} was created.`,
  },
} as const;
