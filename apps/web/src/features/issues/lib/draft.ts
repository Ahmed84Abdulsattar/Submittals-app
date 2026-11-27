import type { Issue, IssueCreate, IssueType, IssueUpdate } from '@innovo/contracts';

/**
 * The edit form's state: everything is text so inputs stay controlled; `buildingCodes` is comma separated. The status
 * is not a form field (D57): it changes only through the Close issue / Reopen issue actions.
 */
export interface IssueDraft {
  title: string;
  buildingCodes: string;
  actionBy: string;
  suggestion: string;
  letterReference: string;
  eiNo: string;
  risk: string;
  affectedActivities: string;
  originator: string;
  issuedAt: string;
  targetDate: string;
}

export type DraftKey = keyof IssueDraft;

export function toDraft(issue: Issue): IssueDraft {
  return {
    title: issue.title,
    buildingCodes: issue.buildingCodes.join(', '),
    actionBy: issue.actionBy ?? '',
    suggestion: issue.suggestion ?? '',
    letterReference: issue.letterReference ?? '',
    eiNo: issue.eiNo ?? '',
    risk: issue.risk ?? '',
    affectedActivities: issue.affectedActivities ?? '',
    originator: issue.originator ?? '',
    issuedAt: issue.issuedAt ?? '',
    targetDate: issue.targetDate ?? '',
  };
}

/** Which fields each sheet uses (the other sheet's fields are always null, so they are not shown). */
export const FIELDS_BY_TYPE: Record<IssueType, readonly DraftKey[]> = {
  CONCERN: ['title', 'buildingCodes', 'actionBy', 'targetDate', 'suggestion'],
  IMPACT: [
    'title',
    'buildingCodes',
    'issuedAt',
    'letterReference',
    'eiNo',
    'risk',
    'affectedActivities',
    'originator',
  ],
};

function parseCodes(text: string): string[] {
  return text
    .split(',')
    .map((code) => code.trim())
    .filter((code) => code.length > 0);
}

/** Only the fields the user changed, in the shape of the PATCH body. */
export function toPatch(issue: Issue, draft: IssueDraft): IssueUpdate {
  const before = toDraft(issue);
  const patch: Record<string, unknown> = {};
  for (const key of FIELDS_BY_TYPE[issue.type]) {
    if (before[key] === draft[key]) continue;
    if (key === 'buildingCodes') patch[key] = parseCodes(draft[key]);
    else if (key === 'title') patch[key] = draft[key].trim();
    else patch[key] = draft[key].trim() === '' ? null : draft[key].trim();
  }
  return patch as IssueUpdate;
}

export const emptyDraft = (): IssueDraft => ({
  title: '',
  buildingCodes: '',
  actionBy: '',
  suggestion: '',
  letterReference: '',
  eiNo: '',
  risk: '',
  affectedActivities: '',
  originator: '',
  issuedAt: '',
  targetDate: '',
});

/** The POST body of a new issue: the sheet's fields only, blank optional fields left out; no status (starts Open, D57). */
export function toCreate(type: IssueType, draft: IssueDraft): IssueCreate {
  const body: Record<string, unknown> = { type };
  for (const key of FIELDS_BY_TYPE[type]) {
    const value = draft[key].trim();
    if (key === 'buildingCodes') body[key] = parseCodes(draft[key]);
    else if (key === 'title' || value !== '') body[key] = value;
  }
  return body as IssueCreate;
}
