'use client';

import { useState } from 'react';
import type { Project } from '@innovo/contracts';
import { Button, Card, CropPreview } from '@innovo/ui';
import { toFocalPoint } from '../lib/photo';
import { settingsMessages } from '../messages';
import { PhotoEditorDialog } from './photo-editor-dialog';

const m = settingsMessages.photo;

/** The one action: "Change photo" / "Add photo" for admins, a plain note for everyone else. */
function PhotoAction({ project, readOnly, onEdit }: { project: Project; readOnly: boolean; onEdit: () => void }) {
  if (readOnly) return <span className="text-xs text-fg-muted">{m.readOnly}</span>;
  return (
    <Button variant="secondary" size="sm" icon="image" onClick={onEdit}>
      {project.image ? m.change : m.add}
    </Button>
  );
}

/**
 * D43 / D50 "Project photo" section of Project settings: a read-only preview with its caption and the action on one
 * row (D54). Admins (`projects:image`) get "Change photo" (or "Add photo"), which opens the editor; everyone else is
 * told only admins can change it.
 */
export function PhotoCard({ project, readOnly }: { project: Project; readOnly: boolean }) {
  const [editing, setEditing] = useState(false);
  const image = project.image;
  const action = <PhotoAction project={project} readOnly={readOnly} onEdit={() => setEditing(true)} />;
  return (
    <Card title={m.title} description={m.description}>
      {image ? (
        <CropPreview
          crop="desktop"
          url={image.url}
          focal={toFocalPoint(image)}
          code={project.code}
          title={project.name}
          captionAction={action}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="text-sm text-fg-muted">{m.none}</p>
          {action}
        </div>
      )}
      {editing && <PhotoEditorDialog project={project} onClose={() => setEditing(false)} />}
    </Card>
  );
}
