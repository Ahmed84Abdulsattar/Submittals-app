'use client';

import dynamic from 'next/dynamic';
import { useState, type ReactNode } from 'react';
import type { Project, ProjectImage } from '@innovo/contracts';
import { Button, Card, ThumbPreview } from '@innovo/ui';
import { PHOTO_PLACES, toFocalPoint } from '../lib/photo';
import { settingsMessages } from '../messages';

const preloadEditor = () => import('./photo-editor-dialog');
/** The photo editor loads when its button is reached, not with the settings page. */
const PhotoEditorDialog = dynamic(() => preloadEditor().then((mod) => mod.PhotoEditorDialog), { ssr: false });

const m = settingsMessages.photo;

/** The one action: "Change photo" / "Add photo" for admins, a plain note for everyone else. */
function PhotoAction({ project, readOnly, onEdit }: { project: Project; readOnly: boolean; onEdit: () => void }) {
  if (readOnly) return <span className="text-xs text-fg-muted">{m.readOnly}</span>;
  return (
    <Button
      variant="secondary"
      size="sm"
      icon="image"
      onPointerEnter={() => void preloadEditor()}
      onFocus={() => void preloadEditor()}
      onClick={onEdit}
    >
      {project.image ? m.change : m.add}
    </Button>
  );
}

/** The photo whole, then the small square as the project dashboard (48 px) and the lists (28 px) show it. */
function PhotoPreview({ project, image, action }: { project: Project; image: ProjectImage; action: ReactNode }) {
  return (
    <figure className="m-0 flex flex-col gap-3">
      <img src={image.url} alt={m.photoAlt(project.name)} className="max-h-64 w-auto max-w-full self-start rounded-card" />
      <div data-testid="photo-thumbs">
        <ThumbPreview url={image.thumbUrl} focal={toFocalPoint(image)} code={project.code} places={PHOTO_PLACES} />
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-sm text-fg-muted">
        <span className="min-w-0">{m.caption}</span>
        {action}
      </figcaption>
    </figure>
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
        <PhotoPreview project={project} image={image} action={action} />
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
