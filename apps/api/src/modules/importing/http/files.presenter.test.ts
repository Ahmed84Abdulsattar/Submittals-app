import { describe, expect, it } from 'vitest';
import type { FileActionPreview } from '../application/preview-file-action.use-case';
import { consequenceOf, plainMissing } from './files.presenter';

const base: FileActionPreview = {
  action: 'undo', fileId: 'f1', fileName: 'two.xlsx', projectCode: 'i125', logType: 'MS', allowed: true, reason: null,
  previousFile: null, replacedFile: null, oldFormat: null, logBecomesEmpty: false, submittalsAffected: 51, removes: null, removesSubmittals: false, followsSharePoint: false,
};

describe('consequence text of the file actions (D32)', () => {
  it('undo names the previous file, or says the project will have no submittals', () => {
    expect(consequenceOf({ ...base, previousFile: { id: 'f0', fileName: 'one.xlsx' } })).toBe('The previous file one.xlsx will be used again.');
    expect(consequenceOf({ ...base, logBecomesEmpty: true })).toBe('Project i125 will have no Material submittals until you upload a file.');
  });

  it('delete says the submittals go for good, what comes back, and what happens to a SharePoint file', () => {
    const text = consequenceOf({ ...base, action: 'delete', removesSubmittals: true, removes: { submittals: 51, corrections: 2, comments: 0, attachments: 1 }, previousFile: { id: 'f0', fileName: 'one.xlsx' }, followsSharePoint: true });
    expect(text).toContain('two.xlsx and its 51 submittals will be deleted for good.');
    expect(text).toContain('The previous file one.xlsx will be used again.');
    expect(text).toContain('SharePoint');
    expect(consequenceOf({ ...base, action: 'delete', logType: 'SD', logBecomesEmpty: true })).toContain('Project i125 will have no Shop Drawing submittals');
  });

  it('reuse says which file becomes replaced', () => {
    expect(consequenceOf({ ...base, action: 'reuse', replacedFile: { id: 'f2', fileName: 'three.xlsx' } })).toBe(
      'two.xlsx will be used for i125 Material. three.xlsx will be kept as a replaced file.',
    );
  });

  it('missing labels are shown in plain words', () => {
    expect(plainMissing(['Rev.', 'Planned Submission Date or Date Submitted', 'Other'])).toEqual(['Rev', 'Submitted date or planned date', 'Other']);
  });
});
