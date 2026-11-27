import { projectImagePath, type ProjectImage } from '@innovo/contracts';
import { projectImageVersionTag } from '../domain';
import type { StoredProjectImage } from './project-image-ports';

/** The `image` every project shape carries: same-origin urls with the cache-buster, focal point, banner size. */
export function toProjectImage(stored: StoredProjectImage): ProjectImage {
  const v = projectImageVersionTag(stored.id, stored.version);
  return {
    url: projectImagePath(stored.projectId, 'banner', v),
    thumbUrl: projectImagePath(stored.projectId, 'thumb', v),
    focalX: stored.focalX,
    focalY: stored.focalY,
    width: stored.bannerWidth,
    height: stored.bannerHeight,
    updatedAt: stored.updatedAt.toISOString(),
  };
}

/** `image` of a project in a list: null when it has none. */
export const imageOf = (images: ReadonlyMap<string, StoredProjectImage>, projectId: string): ProjectImage | null => {
  const stored = images.get(projectId);
  return stored === undefined ? null : toProjectImage(stored);
};
