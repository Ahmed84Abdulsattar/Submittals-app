import { useQuery } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { queryKeys } from '@/shared/api';
import { concern, fakeClient, page, renderWithApi } from '../test-utils';
import { useIssues, useUpdateIssue } from './use-issues';

afterEach(cleanup);

it('a changed issue is read again in the lists and in the open month draft, and nowhere else', async () => {
  const draft = vi.fn(() => Promise.resolve('draft'));
  const figures = vi.fn(() => Promise.resolve('figures'));
  const listIssues = vi.fn(() => Promise.resolve(page([concern])));
  function Probe() {
    useIssues({ type: ['CONCERN'] });
    useQuery({ queryKey: queryKeys.monthReport('p1', '2026-11'), queryFn: draft });
    useQuery({ queryKey: queryKeys.kpis('p1', { logType: 'SD' }), queryFn: figures });
    const update = useUpdateIssue();
    return <button onClick={() => update.mutate({ issueId: 'i1', input: { status: 'CLOSED' } })}>Close</button>;
  }
  renderWithApi(<Probe />, fakeClient({ listIssues, updateIssue: () => Promise.resolve({ ...concern, status: 'CLOSED' }) }));
  await waitFor(() => expect([draft, figures, listIssues].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]));
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(draft).toHaveBeenCalledTimes(2));
  expect(listIssues).toHaveBeenCalledTimes(2);
  expect(figures).toHaveBeenCalledTimes(1);
});
