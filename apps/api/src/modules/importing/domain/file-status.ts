/** Plain-words status of an uploaded file (D32). Pure. */
export type PlainFileStatus = 'IN_USE' | 'REPLACED' | 'UNDONE' | 'WAITING' | 'REFUSED';

export interface FileStateFacts {
  /** source_files.status. */
  readonly status: 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUPERSEDED' | 'MISSING';
  readonly undoneAt: string | null;
}

/**
 * ACTIVE (and a file that vanished from SharePoint but whose rows still stand) is In use; SUPERSEDED is Replaced; PENDING is
 * a held sync waiting for an admin; REJECTED is Undone when an admin undid it, else Refused (unreadable, or turned down).
 */
export function plainStatusOf(file: FileStateFacts): PlainFileStatus {
  switch (file.status) {
    case 'ACTIVE':
    case 'MISSING':
      return 'IN_USE';
    case 'SUPERSEDED':
      return 'REPLACED';
    case 'PENDING':
      return 'WAITING';
    case 'REJECTED':
      return file.undoneAt === null ? 'REFUSED' : 'UNDONE';
  }
}

/** Reuse needs rows to bring back: a file that was in use at some time (Replaced or Undone). */
export const canUseAgain = (status: PlainFileStatus): boolean => status === 'REPLACED' || status === 'UNDONE';
