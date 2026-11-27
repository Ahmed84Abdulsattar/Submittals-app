/** Wording of the "Match the columns" step for old-format logs (ADR-0011 amendment). */
export const mappingMessages = {
  title: 'Match the columns',
  description: (file: string) =>
    `${file} has a layout the app does not know yet. Choose which column holds each field. Nothing has been imported.`,
  detected: (sheet: string, headerRow: number) => `Sheet "${sheet}", headers in row ${headerRow}`,
  required: 'Required',
  optional: 'Optional',
  notInFile: 'Not in this file',
  sheet: 'Sheet',
  missing: 'Choose the column for this field.',
  duplicate: 'This column is used for another field.',
  previewTitle: 'Preview: the first rows as mapped',
  previewCaption: 'The first rows of the sheet read with this mapping',
  previewNone: 'Choose at least one column to see a preview.',
  emptyCell: '-',
  submit: 'Save mapping and import',
  cancel: 'Start again',
  failed: 'The mapping could not be saved. Please try again.',
  expired: 'This upload has expired. Upload the file again.',
} as const;
