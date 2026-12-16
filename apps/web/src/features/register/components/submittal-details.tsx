import type { Project, Submittal } from '@innovo/contracts';
import { Tabs, Tag, type TabItem } from '@innovo/ui';
import { useState } from 'react';
import type { RegisterAccess } from '../hooks/use-access';
import type { FieldView } from '../lib/fields';
import { registerMessages } from '../messages';
import { AttachmentsPanel } from './attachments-panel';
import { CommentsPanel } from './comments-panel';
import { CorrectFieldDialog } from './correct-field-dialog';
import { CorrectionHistory } from './correction-history';
import { DrawingsList } from './drawings-list';
import { IssuesPanel } from './issues-panel';
import { ReviewTrack } from './review-track';
import { RevisionHistory } from './revision-history';
import { SubmittalFacts } from './submittal-facts';
import { SubmittalTimeline } from './submittal-timeline';

const text = registerMessages.drawer;
const facts = registerMessages.facts;

interface SubmittalDetailsProps {
  project: Project;
  submittal: Submittal;
  access: RegisterAccess;
  onOpen: (submittalId: string) => void;
}

function SourceLine({ submittal: s }: { submittal: Submittal }) {
  const { fileName, sheet, rowNumber } = s.sourceRef;
  return (
    <p className="text-sm text-fg-muted">
      <span className="font-medium">{facts.source}: </span>
      {facts.sourceValue(fileName, sheet, rowNumber)}
    </p>
  );
}

function RowWarnings({ warnings }: { warnings: Submittal['warnings'] }) {
  if (warnings.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-base font-semibold">{facts.warningsHeading}</h3>
      <ul className="flex flex-wrap gap-2">
        {warnings.map((code) => (
          <li key={code}>
            <Tag tone="notSubmitted" icon="alert">
              {code}
            </Tag>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DetailsTab(props: SubmittalDetailsProps) {
  const { project, submittal, access } = props;
  const [correcting, setCorrecting] = useState<FieldView | null>(null);
  return (
    <div className="flex flex-col gap-6">
      <ReviewTrack submittal={submittal} />
      <SubmittalFacts project={project} submittal={submittal} access={access} onCorrect={setCorrecting} />
      {submittal.logType !== 'MS' && <DrawingsList drawings={submittal.drawings} />}
      <RowWarnings warnings={submittal.warnings} />
      <SourceLine submittal={submittal} />
      {correcting && <CorrectFieldDialog submittal={submittal} field={correcting} onClose={() => setCorrecting(null)} />}
    </div>
  );
}

function tabsOf(props: SubmittalDetailsProps): TabItem[] {
  const { project, submittal, access, onOpen } = props;
  const tabs: TabItem[] = [
    { id: 'details', label: text.tabs.details, panel: <DetailsTab {...props} /> },
    {
      id: 'revisions',
      label: text.tabs.revisions,
      panel: <RevisionHistory project={project} submittalId={submittal.id} onSelect={onOpen} />,
    },
    { id: 'history', label: text.tabs.history, panel: <SubmittalTimeline submittal={submittal} /> },
    { id: 'corrections', label: text.tabs.corrections, panel: <CorrectionHistory submittal={submittal} access={access} /> },
  ];
  if (access.has('comments:read')) {
    tabs.push({
      id: 'comments',
      label: text.tabs.comments,
      panel: <CommentsPanel projectId={project.id} submittalId={submittal.id} access={access} />,
    });
  }
  if (access.has('attachments:read')) {
    tabs.push({
      id: 'attachments',
      label: text.tabs.attachments,
      panel: <AttachmentsPanel projectId={project.id} submittalId={submittal.id} access={access} />,
    });
  }
  if (access.has('issues:read')) tabs.push({ id: 'issues', label: text.tabs.issues, panel: <IssuesPanel submittalId={submittal.id} /> });
  return tabs;
}

/** One submittal's sections: Details (review track, grouped fields), Revisions, History, Corrections, Comments, Attachments, Issues. */
export function SubmittalDetails(props: SubmittalDetailsProps) {
  return <Tabs label={text.tabsLabel} items={tabsOf(props)} />;
}
