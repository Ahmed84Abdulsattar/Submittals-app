'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApiClient, type ApiClient } from '@/shared/api';
import type { PhotoPlan } from '../lib/photo';

async function send(client: ApiClient, projectId: string, plan: PhotoPlan): Promise<void> {
  if (plan.kind === 'remove') return client.deleteProjectImage(projectId);
  if (plan.kind === 'focal') {
    await client.updateProjectImageFocal(projectId, plan.focal);
    return;
  }
  if (plan.kind !== 'upload') return;
  // The server re-encodes the file and starts it at the default focal point; a moved point follows as a PATCH.
  await client.uploadProjectImage(projectId, plan.file);
  if (plan.focal) await client.updateProjectImageFocal(projectId, plan.focal);
}

/**
 * Save the photo editor's draft (D50): upload / move the focal point / remove, in one go. A photo change shows on the
 * banner, the mosaic, the thumbnails and the palette, so every list is refreshed; Save waits for that, so the
 * settings preview never shows the old photo after the editor closes.
 */
export function useSaveProjectPhoto(projectId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (plan: PhotoPlan) => send(client, projectId, plan),
    onSettled: () => queryClient.invalidateQueries(),
  });
}
