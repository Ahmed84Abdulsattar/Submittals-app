'use client';

import { useEffect, useRef, useState } from 'react';
import { MAX_PROJECT_IMAGE_BYTES, PROJECT_IMAGE_TYPES, type Project } from '@innovo/contracts';
import { Button, Modal, PhotoField, useToast, type FocalPoint, type PhotoFieldValue } from '@innovo/ui';
import { ApiError } from '@/shared/api';
import { useSaveProjectPhoto } from '../hooks/use-project-image';
import { DEFAULT_FOCAL_POINT, PHOTO_PLACES, planOf, toFocalPoint, type PhotoDraft, type PhotoPlan } from '../lib/photo';
import { settingsMessages } from '../messages';

const m = settingsMessages.photo;

const fallbackOf: Record<PhotoPlan['kind'], string> = {
  none: m.uploadFailed,
  upload: m.uploadFailed,
  focal: m.focusFailed,
  remove: m.removeFailed,
};

/** The server's sentence for a refusal (wrong type, too large, unreadable), else our fallback. */
const sentenceOf = (error: unknown, plan: PhotoPlan): string =>
  error instanceof ApiError && error.problem ? error.reason.message : fallbackOf[plan.kind];

/** A local preview url for the chosen file, released when replaced or when the editor closes. */
function useLocalUrl() {
  const [url, setUrl] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  const take = (file: File | null) => {
    if (current.current) URL.revokeObjectURL(current.current);
    current.current = file ? URL.createObjectURL(file) : null;
    setUrl(current.current);
  };
  useEffect(
    () => () => {
      if (current.current) URL.revokeObjectURL(current.current);
    },
    [],
  );
  return { url, take };
}

/** The draft (file, removal, focal point) and the photo the field shows for it. */
function usePhotoDraft(project: Project) {
  const image = project.image ?? null;
  const local = useLocalUrl();
  const [draft, setDraft] = useState<PhotoDraft>({
    file: null,
    removed: false,
    focal: image ? toFocalPoint(image) : DEFAULT_FOCAL_POINT,
  });
  const choose = (file: File) => {
    local.take(file);
    setDraft({ file, removed: false, focal: DEFAULT_FOCAL_POINT });
  };
  const remove = () => {
    local.take(null);
    setDraft({ file: null, removed: true, focal: DEFAULT_FOCAL_POINT });
  };
  const moveFocal = (focal: FocalPoint) => setDraft((d) => ({ ...d, focal }));
  const url = draft.file ? local.url : draft.removed ? null : (image?.url ?? null);
  const value: PhotoFieldValue | null = url ? { url, focal: draft.focal } : null;
  return { draft, value, choose, remove, moveFocal, plan: planOf(draft, image) };
}

interface Props {
  project: Project;
  onClose: () => void;
}

function Footer({ saving, onCancel, onSave }: { saving: boolean; onCancel: () => void; onSave: () => void }) {
  return (
    <>
      <Button variant="secondary" disabled={saving} onClick={onCancel}>
        {m.cancel}
      </Button>
      <Button loading={saving} onClick={onSave}>
        {m.save}
      </Button>
    </>
  );
}

/** Save sends the plan, then closes and confirms; a refusal keeps the editor open with the server's sentence. */
function useSaveDraft(project: Project, plan: PhotoPlan, onClose: () => void) {
  const toast = useToast();
  const save = useSaveProjectPhoto(project.id);
  const [error, setError] = useState<string | null>(null);
  const run = () => {
    if (plan.kind === 'none') return onClose();
    setError(null);
    save.mutate(plan, {
      onSuccess: () => {
        toast.show({ tone: 'success', title: plan.kind === 'remove' ? m.removed : m.saved });
        onClose();
      },
      onError: (e) => setError(sentenceOf(e, plan)),
    });
  };
  /** A new edit clears the last refusal. */
  const clearing =
    <A extends unknown[]>(fn: (...args: A) => void) =>
    (...args: A) => {
      setError(null);
      fn(...args);
    };
  return { run, saving: save.isPending, error, clearing };
}

/**
 * D50 photo editor: choose or drop a file, preview it in the banner crops, drag the focal point, Remove. Nothing is
 * sent until Save; Cancel (or Esc) discards the whole draft. Save closes the editor and confirms with a toast.
 */
export function PhotoEditorDialog({ project, onClose }: Props) {
  const photo = usePhotoDraft(project);
  const save = useSaveDraft(project, photo.plan, onClose);
  const close = () => {
    if (!save.saving) onClose();
  };
  return (
    <Modal
      open
      onClose={close}
      title={m.editorTitle}
      description={m.editorDescription}
      size="lg"
      closeOnScrim={!save.saving}
      closeOnEsc={!save.saving}
      footer={<Footer saving={save.saving} onCancel={close} onSave={save.run} />}
    >
      <PhotoField
        label={m.label}
        value={photo.value}
        onFileSelect={save.clearing(photo.choose)}
        onFocalChange={photo.moveFocal}
        onRemove={save.clearing(photo.remove)}
        code={project.code}
        thumbPlaces={PHOTO_PLACES}
        accept={PROJECT_IMAGE_TYPES}
        maxBytes={MAX_PROJECT_IMAGE_BYTES}
        busy={save.saving}
        busyLabel={m.saving}
        {...(save.error ? { error: save.error } : {})}
      />
      {photo.draft.removed && project.image && <p className="mt-3 text-sm text-fg-muted">{m.willRemove}</p>}
    </Modal>
  );
}
