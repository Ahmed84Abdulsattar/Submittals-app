/** After the commit: the stored bytes (attachments, kept log files). */
export interface AfterDeletion {
  /** Best effort: a key that cannot be removed is logged, never thrown (the delete is already committed). */
  removeStoredBytes(storageKeys: readonly string[]): Promise<void>;
}
export const AFTER_DELETION = Symbol('AFTER_DELETION');
