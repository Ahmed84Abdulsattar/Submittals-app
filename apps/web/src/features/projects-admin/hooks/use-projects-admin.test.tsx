import { useQuery } from '@tanstack/react-query';
import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys, type ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { hang, ok, renderAction, settle, useScreenQuery } from '@/shared/api/test-api';
import { useDeleteProject } from './use-delete-project';
import { useSaveProjectPhoto } from './use-project-image';
import { useUpdateProject } from './use-projects-admin';

afterEach(cleanup);

it('deletes a project once for a double click: the second request answers 404', async () => {
  const deleteProject = vi.fn<ApiClient['deleteProject']>(hang);
  clickTwice(renderAction(() => { const m = useDeleteProject('p1'); return () => m.mutate(); }, { deleteProject }));
  await settle();
  expect(deleteProject).toHaveBeenCalledTimes(1);
});

it('saves the photo once for a double click', async () => {
  const deleteProjectImage = vi.fn<ApiClient['deleteProjectImage']>(hang);
  clickTwice(renderAction(() => { const m = useSaveProjectPhoto('p1'); return () => m.mutate({ kind: 'remove' }); }, { deleteProjectImage }));
  await settle();
  expect(deleteProjectImage).toHaveBeenCalledTimes(1);
});

it('a saved photo waits for the project only, not for every list on screen', async () => {
  const done = vi.fn();
  const button = renderAction(() => {
    useScreenQuery(queryKeys.files());
    useScreenQuery(queryKeys.portfolioProjects());
    const m = useSaveProjectPhoto('p1');
    return () => m.mutate({ kind: 'remove' }, { onSuccess: done });
  }, { deleteProjectImage: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
});

it('a saved project change is done when the save answers, and reads again only what shows the project', async () => {
  const done = vi.fn();
  const files = vi.fn(() => Promise.resolve('files'));
  const button = renderAction(() => {
    useScreenQuery(queryKeys.adminProjects());
    useScreenQuery(queryKeys.project('p1'));
    useScreenQuery(queryKeys.portfolioProjects());
    useQuery({ queryKey: queryKeys.files(), queryFn: files });
    const m = useUpdateProject('p1');
    return () => m.mutate({ name: 'Marina Heights' }, { onSuccess: done });
  }, { updateProject: ok });
  await settle();
  button.click();
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  await settle();
  expect(files).toHaveBeenCalledTimes(1);
});
