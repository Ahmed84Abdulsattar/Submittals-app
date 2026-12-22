import { DEFAULT_PROJECT_IMAGE_FOCAL, type ProjectImage, type ProjectImageFocal } from '@innovo/contracts';
import type { FocalPoint, ThumbPlace } from '@innovo/ui';
import { settingsMessages } from '../messages';

/** Where the small square appears, at its size there: the card and the editor say it the same way. */
export const PHOTO_PLACES: readonly ThumbPlace[] = [
  { size: 'lg', label: settingsMessages.photo.onDashboard },
  { size: 'sm', label: settingsMessages.photo.inLists },
];

/** The API stores the focal point as fractions (0..1); the UI components speak percent (0..100). */
export const toFocalPoint = (image: Pick<ProjectImage, 'focalX' | 'focalY'>): FocalPoint => ({
  x: Math.round(image.focalX * 1000) / 10,
  y: Math.round(image.focalY * 1000) / 10,
});

const fraction = (percent: number) => Math.min(1, Math.max(0, Math.round(percent * 10) / 1000));

export const toImageFocal = (focal: FocalPoint): ProjectImageFocal => ({
  focalX: fraction(focal.x),
  focalY: fraction(focal.y),
});

/** Where a newly chosen photo's focal point starts: the server's default for a new upload. */
export const DEFAULT_FOCAL_POINT: FocalPoint = toFocalPoint(DEFAULT_PROJECT_IMAGE_FOCAL);

/** The unsaved state of the photo editor (D50): nothing reaches the server before Save. */
export interface PhotoDraft {
  /** A newly chosen file (replaces any photo on Save). */
  file: File | null;
  /** Remove was pressed (and no new file chosen since). */
  removed: boolean;
  focal: FocalPoint;
}

/** What Save sends: nothing, a DELETE, a focal PATCH, or a PUT (plus a PATCH when the focal point was moved). */
export type PhotoPlan =
  | { kind: 'none' }
  | { kind: 'remove' }
  | { kind: 'focal'; focal: ProjectImageFocal }
  | { kind: 'upload'; file: File; focal: ProjectImageFocal | null };

const sameFocal = (a: ProjectImageFocal, b: ProjectImageFocal) => a.focalX === b.focalX && a.focalY === b.focalY;

/** Turns the draft into the requests Save needs, compared with the saved photo. */
export function planOf(draft: PhotoDraft, image: ProjectImage | null | undefined): PhotoPlan {
  const focal = toImageFocal(draft.focal);
  if (draft.file) {
    return { kind: 'upload', file: draft.file, focal: sameFocal(focal, DEFAULT_PROJECT_IMAGE_FOCAL) ? null : focal };
  }
  if (!image) return { kind: 'none' };
  if (draft.removed) return { kind: 'remove' };
  return sameFocal(focal, image) ? { kind: 'none' } : { kind: 'focal', focal };
}
