import { describe, expect, it } from 'vitest';
import { sharepointRef, uploadRef, uploadStorageKey } from './source-ref';

describe('uploadStorageKey', () => {
  it('names the StoragePort key behind an upload reference', () => {
    expect(uploadStorageKey(uploadRef('3f2a'))).toBe('log-uploads/3f2a');
  });

  it('is null for a SharePoint reference and for anything that is not a reference', () => {
    expect(uploadStorageKey(sharepointRef('item-1'))).toBeNull();
    expect(uploadStorageKey('upload:')).toBeNull();
    expect(uploadStorageKey('logs/i121-sd.xlsx')).toBeNull();
  });
});
