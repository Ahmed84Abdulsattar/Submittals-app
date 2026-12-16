import type { ReactNode } from 'react';
import { Button } from '@innovo/ui';
import type { Idea } from '@innovo/contracts';
import { formatDateTime } from '@/shared/kpi';
import { ideasMessages as m } from '../messages';
import { IdeaComments } from './idea-comments';
import { IdeaStatusForm } from './idea-status-form';

export interface IdeaDetailProps {
  idea: Idea;
  /** `ideas:write`: the comment form (everyone except viewers). */
  canWrite: boolean;
  /** `ideas:review`: the status control (admins). */
  canReview: boolean;
  onEdit: (idea: Idea) => void;
  onDelete: (idea: Idea) => void;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h3 className="text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-fg-muted">{title}</h3>
      <p className="whitespace-pre-wrap break-words text-[0.9375rem] leading-6">{children}</p>
    </section>
  );
}

/** Edit and Delete, each only when the API says this user may do it now. */
function OwnActions({ idea, onEdit, onDelete }: Pick<IdeaDetailProps, 'idea' | 'onEdit' | 'onDelete'>) {
  if (!idea.canEdit && !idea.canDelete) return null;
  return (
    <div className="ms-auto flex gap-2">
      {idea.canEdit && (
        <Button size="sm" variant="secondary" icon="pencil" onClick={() => onEdit(idea)}>
          {m.edit}
        </Button>
      )}
      {idea.canDelete && (
        <Button size="sm" variant="danger" onClick={() => onDelete(idea)}>
          {m.delete}
        </Button>
      )}
    </div>
  );
}

/** The whole idea, read in place inside its row like a lesson: text, review note, actions, status control, comments. */
export function IdeaDetail({ idea, canWrite, canReview, onEdit, onDelete }: IdeaDetailProps) {
  return (
    <div className="space-y-4 pt-3">
      <Section title={m.detail.description}>{idea.description}</Section>
      {idea.statusNote !== null && <Section title={m.detail.note}>{idea.statusNote}</Section>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-caption text-fg-muted">{m.detail.updated(formatDateTime(idea.updatedAt))}</p>
        <OwnActions {...{ idea, onEdit, onDelete }} />
      </div>
      {/* Starts again from the stored values after each save. */}
      {canReview && <IdeaStatusForm key={`${idea.status}|${idea.statusNote ?? ''}`} idea={idea} />}
      <IdeaComments ideaId={idea.id} canComment={canWrite} />
    </div>
  );
}
