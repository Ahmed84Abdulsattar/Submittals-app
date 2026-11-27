/** Wording of a refused analysis or import: the server's reason, then what to do (D30, D32). UK English, ADR-0004. */
export const refusalMessages = {
  title: 'This file cannot be imported',
  importTitle: 'The import was refused',
  reasonLabel: 'Reason',
  adviceLabel: 'What to do',
  another: 'Choose another file',
  change: 'Change and try again',
  noReason: 'The server did not say why.',
  /** What to do, by the code the server answered with (file rejection, problem code or rule id). */
  advice: {
    PROJECT_CODE_PLACEHOLDER: 'Set the Project Code in cell C4 and upload again.',
    PROJECT_CODE_PLACEHOLDER_TYPED: 'Enter the real Project Code below, or set it in cell C4 and upload again.',
    PROJECT_CODE_MISSING: 'Set the Project Code in cell C4 and upload again.',
    PROJECT_CODE_MISMATCH: 'Correct the Project Code in cell C4 so it names this project, save the file and upload it again.',
    PROJECT_CODE_TAKEN: 'Choose another Project Code, or pick the existing project.',
    PROJECT_ARCHIVED: 'Activate the project on its Projects page first, then upload the file again.',
    LEGACY_UPLOAD_REFUSED:
      'This project and log already use the current template. Choose the other log type or another project, or upload the current-template file.',
    LEGACY_AS_BUILT:
      'Old-format files can be Shop Drawings or Materials only. Choose one of them, or upload the As Built log in the current template.',
    NOT_XLSX: 'Save the log as an Excel workbook (.xlsx) and upload it again.',
    TOO_LARGE: 'Remove unused sheets or images from the workbook, save it and upload it again.',
    FILE_UNREADABLE: 'Open the file in Excel, remove any password and save it again.',
    SHEET_NOT_FOUND: 'Check that the workbook still has the log sheet of the Innovo template, then upload it again.',
    HEADER_ROW_EMPTY: 'Restore the header row of the log sheet, save the file and upload it again.',
    PROFILE_NOT_RECOGNISED: 'Use the current Innovo Shop Drawing, Material or As Built template, then upload again.',
    REQUIRED_COLUMN_MISSING: 'Add the missing column back with its template header, save the file and upload it again.',
    REVIEW_DAYS_INVALID: 'Enter the review days in cells I4 and I5, save the file and upload it again.',
    LEGACY_PROFILE_REQUIRED: 'Upload the file again and match its columns when asked.',
    LEGACY_PROFILE_NOT_RECOGNISED: 'Upload the file again and match its columns when asked.',
    LEGACY_MAPPING_INVALID: 'Upload the file again and match every required column to a header of the header row.',
    FORBIDDEN: 'Ask an administrator to import this file.',
    default: 'Check that this is a Shop Drawing, Material or As Built log from the Innovo template, correct it and upload it again.',
  },
} as const;
