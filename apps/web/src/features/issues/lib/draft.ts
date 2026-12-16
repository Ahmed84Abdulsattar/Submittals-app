import type { Issue, IssueCreate, IssueSubmittal, IssueSubmittalRef, IssueType, IssueUpdate } from '@innovo/contracts';
import { submittalKeyOf } from '@innovo/domain';

/**
 * The edit form's state: everything is text so inputs stay controlled; `buildingCodes` and `projectIds` are comma
 * separated (the project ids come from the project checkboxes, never typed); `submittals` is the picker's list as JSON. The
 * status is not a form field (D57): it changes only through the Close issue / Reopen issue actions.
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
  projectIds: string;
  submittals: string;
  category: string;
  resolution: string;
  actionsTaken: string;
}

export type DraftKey = keyof IssueDraft;

const listOf = (text: string) => text.split(',').filter((id) => id !== '');

export const submittalsOf = (draft: IssueDraft): IssueSubmittal[] => JSON.parse(draft.submittals) as IssueSubmittal[];

/** Adds a submittal once and ticks its project too, so the project's month-end report lists the issue. */
export function withSubmittal(draft: IssueDraft, added: IssueSubmittal): Pick<IssueDraft, 'submittals' | 'projectIds'> {
  const others = submittalsOf(draft).filter((s) => submittalKeyOf(s) !== submittalKeyOf(added));
  const projects = new Set([...listOf(draft.projectIds), added.projectId]);
  return { submittals: JSON.stringify([...others, added]), projectIds: [...projects].join(',') };
}

/** What the API takes: the Ref. in its log, without the title and the row shown for it. */
const refsOf = (draft: IssueDraft): IssueSubmittalRef[] =>
  submittalsOf(draft).map(({ projectId, logType, submittalRef }) => ({ projectId, logType, submittalRef }));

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
    projectIds: issue.projectIds.join(','),
    submittals: JSON.stringify(issue.submittals),
    category: issue.category ?? '',
    resolution: issue.resolution ?? '',
    actionsTaken: issue.actionsTaken ?? '',
  };
}

/** Which fields each sheet uses (the other sheet's fields are always null, so they are not shown). */
export const FIELDS_BY_TYPE: Record<IssueType, readonly DraftKey[]> = {
  CONCERN: ['title', 'projectIds', 'submittals', 'buildingCodes', 'actionBy', 'targetDate', 'suggestion', 'actionsTaken', 'resolution'],
  IMPACT: [
    'title',
    'projectIds',
    'submittals',
    'category',
    'buildingCodes',
    'issuedAt',
    'letterReference',
    'eiNo',
    'risk',
    'affectedActivities',
    'originator',
    'actionsTaken',
    'resolution',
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
    if (key === 'submittals') patch[key] = refsOf(draft);
    else if (key === 'buildingCodes' || key === 'projectIds') patch[key] = parseCodes(draft[key]);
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
  projectIds: '',
  submittals: '[]',
  category: '',
  resolution: '',
  actionsTaken: '',
});

/** The POST body of a new issue: the sheet's fields only, blank optional fields left out; no status (starts Open, D57). */
export function toCreate(type: IssueType, draft: IssueDraft): IssueCreate {
  const body: Record<string, unknown> = { type };
  for (const key of FIELDS_BY_TYPE[type]) {
    const value = draft[key].trim();
    if (key === 'submittals') {
      const refs = refsOf(draft);
      if (refs.length > 0) body[key] = refs;
    } else if (key === 'buildingCodes') body[key] = parseCodes(draft[key]);
    else if (key === 'projectIds') {
      if (value !== '') body[key] = parseCodes(draft[key]);
    } else if (key === 'title' || value !== '') body[key] = value;
  }
  return body as IssueCreate;
}
