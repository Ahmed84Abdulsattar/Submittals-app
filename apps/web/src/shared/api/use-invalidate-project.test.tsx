import { useQuery } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { queryKeys } from './query-keys';
import { apiWrapper } from './test-api';
import { useInvalidateAllData, useInvalidateProject } from './use-invalidate-project';

const meCalls = vi.fn(() => Promise.resolve('me'));
const configCalls = vi.fn(() => Promise.resolve('config'));
const kpiCalls = vi.fn(() => Promise.resolve('kpis'));
const otherCalls = vi.fn(() => Promise.resolve('other'));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

interface Refresh {
  all: () => void;
  project: () => void;
}

/** The session, the settings and two projects' figures on screen, and the two refreshers. */
function renderScreen(): () => Refresh {
  let refresh: Refresh | undefined;
  function Screen() {
    useQuery({ queryKey: queryKeys.me(), queryFn: meCalls });
    useQuery({ queryKey: queryKeys.appConfig(), queryFn: configCalls });
    useQuery({ queryKey: queryKeys.kpis('p1', { logType: 'SD' }), queryFn: kpiCalls });
    useQuery({ queryKey: queryKeys.kpis('p2', { logType: 'SD' }), queryFn: otherCalls });
    refresh = { all: useInvalidateAllData(), project: useInvalidateProject('p1') };
    return null;
  }
  render(<Screen />, { wrapper: apiWrapper({}) });
  return () => refresh as Refresh;
}

it('reads every data query again after an import-wide change, but not the session or the settings', async () => {
  const refresh = renderScreen();
  await waitFor(() => expect(otherCalls).toHaveBeenCalledTimes(1));
  refresh().all();
  await waitFor(() => expect(kpiCalls).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(otherCalls).toHaveBeenCalledTimes(2));
  expect(meCalls).toHaveBeenCalledTimes(1);
  expect(configCalls).toHaveBeenCalledTimes(1);
});

it('reads one project again, not another one', async () => {
  const refresh = renderScreen();
  await waitFor(() => expect(otherCalls).toHaveBeenCalledTimes(1));
  refresh().project();
  await waitFor(() => expect(kpiCalls).toHaveBeenCalledTimes(2));
  expect(otherCalls).toHaveBeenCalledTimes(1);
  expect(meCalls).toHaveBeenCalledTimes(1);
});
