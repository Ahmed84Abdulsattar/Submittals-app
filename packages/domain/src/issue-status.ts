import { DomainError } from './errors';

/**
 * Issue status (D57): a fixed set. A new issue is OPEN; Close works on an open or reopened issue (-> CLOSED); Reopen
 * works on a closed issue (-> REOPENED). Every other move is refused.
 */
export const ISSUE_STATUSES = ['OPEN', 'CLOSED', 'REOPENED'] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

/** What the user asks for: the two status actions of an issue. */
export type IssueStatusAction = 'close' | 'reopen';

/** The status every new issue starts with. */
export const INITIAL_ISSUE_STATUS: IssueStatus = 'OPEN';

const TRANSITIONS: Readonly<Record<IssueStatusAction, { from: readonly IssueStatus[]; to: IssueStatus }>> = {
  close: { from: ['OPEN', 'REOPENED'], to: 'CLOSED' },
  reopen: { from: ['CLOSED'], to: 'REOPENED' },
};

export const ISSUE_STATUS_TRANSITION_MESSAGE =
  'An issue can only be closed when open or reopened, and reopened when closed.';

/**
 * A close of an issue that is not open or reopened, a reopen of one that is not closed, any other status change, or a
 * new issue that does not start OPEN (`from` null).
 */
export class IssueStatusTransitionError extends DomainError {
  readonly code = 'ISSUE_STATUS_TRANSITION_NOT_ALLOWED';

  constructor(
    readonly from: IssueStatus | null,
    readonly to: IssueStatus,
  ) {
    super(ISSUE_STATUS_TRANSITION_MESSAGE);
    this.name = 'IssueStatusTransitionError';
  }
}

/** True when `action` may be applied to an issue in status `from`. */
export function canChangeIssueStatus(from: IssueStatus, action: IssueStatusAction): boolean {
  return TRANSITIONS[action].from.includes(from);
}

/** The status after `action`; throws IssueStatusTransitionError when the move is not allowed. */
export function nextIssueStatus(from: IssueStatus, action: IssueStatusAction): IssueStatus {
  const { to } = TRANSITIONS[action];
  if (!canChangeIssueStatus(from, action)) throw new IssueStatusTransitionError(from, to);
  return to;
}

/**
 * The action that turns `from` into `to` (an edit that sets the status directly). Null when `to` is the current status:
 * no change, always allowed. Throws IssueStatusTransitionError when no allowed action does it (e.g. OPEN -> REOPENED).
 */
export function issueStatusActionFor(from: IssueStatus, to: IssueStatus): IssueStatusAction | null {
  if (from === to) return null;
  const action: IssueStatusAction = to === 'CLOSED' ? 'close' : 'reopen';
  if (TRANSITIONS[action].to !== to || !canChangeIssueStatus(from, action))
    throw new IssueStatusTransitionError(from, to);
  return action;
}

/** The status a new issue is stored with: OPEN. A request for any other start status is refused. */
export function initialIssueStatus(requested?: IssueStatus): IssueStatus {
  if (requested !== undefined && requested !== INITIAL_ISSUE_STATUS)
    throw new IssueStatusTransitionError(null, requested);
  return INITIAL_ISSUE_STATUS;
}
