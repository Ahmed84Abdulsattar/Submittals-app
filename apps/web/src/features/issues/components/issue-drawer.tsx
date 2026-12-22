'use client';

import type { ReactNode } from 'react';
import type { Issue, IssueType } from '@innovo/contracts';
import { Button, Drawer } from '@innovo/ui';
import { useCan } from '@/shared/session';
import { useIssueCreator } from '../hooks/use-issue-creator';
import { useIssueEditor } from '../hooks/use-issue-editor';
import { useIssueSaving } from '../hooks/use-issues';
import { issuesMessages as m } from '../messages';
import { FIELDS_BY_TYPE, type DraftKey, type IssueDraft } from '../lib/draft';
import { IssueForm } from './issue-form';
import { IssueStatusPanel } from './issue-status-panel';

const FORM_ID = 'issue-edit-form';

/** What the drawer shows: an existing issue to edit, or a blank form for a new issue of a sheet. */
export type DrawerTarget = { kind: 'edit'; issue: Issue } | { kind: 'create'; type: IssueType };

interface IssueDrawerProps {
  target: DrawerTarget | null;
  onClose: () => void;
}

/** The state both the edit and the create hooks hand to the form. */
interface FormState {
  draft: IssueDraft;
  errors: Partial<Record<DraftKey, string>>;
  notice: string | null;
  saving: boolean;
  change: (key: DraftKey, value: string) => void;
  save: () => void;
}

interface FormPanelProps {
  type: IssueType;
  state: FormState;
  canEdit: boolean;
  saveLabel: string;
  onClose: () => void;
  /** Above the fields: the status and its action (edit), or the "starts as Open" note (create). */
  lead: ReactNode;
}

function FormPanel({ type, state, canEdit, saveLabel, onClose, lead }: FormPanelProps) {
  const busy = useIssueSaving();
  return (
    <>
      {lead}
      <IssueForm
        id={FORM_ID}
        fields={FIELDS_BY_TYPE[type]}
        draft={state.draft}
        errors={state.errors}
        disabled={busy || !canEdit}
        onChange={state.change}
        onSubmit={state.save}
      >
        {!canEdit && <p className="text-sm text-fg-muted">{m.drawer.readOnly}</p>}
        {state.notice && (
          <p role="alert" className="text-sm font-medium">
            {state.notice}
          </p>
        )}
      </IssueForm>
      <div className="mt-6 flex flex-wrap gap-2">
        {canEdit && (
          <Button type="submit" form={FORM_ID} loading={state.saving} disabled={busy && !state.saving}>
            {saveLabel}
          </Button>
        )}
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          {canEdit ? m.drawer.cancel : m.drawer.close}
        </Button>
      </div>
    </>
  );
}

/** Keyed by issue id so the draft restarts for each row. */
function EditBody({ issue, onClose }: { issue: Issue; onClose: () => void }) {
  const state = useIssueEditor(issue, onClose);
  // Anyone who may write creates issues; only an administrator changes, closes or reopens an existing one.
  const canEdit = useCan('issues:manage');
  return (
    <FormPanel
      {...{ type: issue.type, state, canEdit, onClose }}
      saveLabel={m.drawer.save}
      lead={<IssueStatusPanel issue={issue} canEdit={canEdit} />}
    />
  );
}

function CreateBody({ type, onClose }: { type: IssueType; onClose: () => void }) {
  const state = useIssueCreator(type, onClose);
  const canCreate = useCan('issues:write');
  return (
    <FormPanel
      {...{ type, state, onClose }}
      canEdit={canCreate}
      saveLabel={m.drawer.create}
      lead={<p className="mb-4 text-sm text-fg-muted">{m.form.startsOpen}</p>}
    />
  );
}

function titleOf(target: DrawerTarget | null): string {
  if (target === null) return m.drawer.editConcern;
  const type = target.kind === 'edit' ? target.issue.type : target.type;
  if (target.kind === 'create') return type === 'IMPACT' ? m.drawer.newImpact : m.drawer.newConcern;
  return type === 'IMPACT' ? m.drawer.editImpact : m.drawer.editConcern;
}

export function IssueDrawer({ target, onClose }: IssueDrawerProps) {
  const busy = useIssueSaving();
  return (
    <Drawer
      open={target !== null}
      busy={busy}
      onClose={onClose}
      title={titleOf(target)}
      description={target?.kind === 'edit' ? target.issue.title : undefined}
    >
      {target?.kind === 'edit' && (
        <EditBody key={target.issue.id} issue={target.issue} onClose={onClose} />
      )}
      {target?.kind === 'create' && (
        <CreateBody key={target.type} type={target.type} onClose={onClose} />
      )}
    </Drawer>
  );
}
