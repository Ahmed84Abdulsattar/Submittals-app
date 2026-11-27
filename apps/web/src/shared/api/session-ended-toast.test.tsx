import { QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@innovo/ui';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createQueryClient } from './api-provider';
import { ApiError, SESSION_ENDED_MESSAGE } from './errors';
import { queryKeys } from './query-keys';
import { resetSessionEndedAnnouncements } from './session-end';
import { SessionEndedToast } from './session-ended-toast';

const unauthenticated = () =>
  new ApiError(401, '/projects', { type: 'about:blank', title: 'Not signed in', status: 401, code: 'UNAUTHENTICATED' });

function mount() {
  const client = createQueryClient();
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SessionEndedToast />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return client;
}

const fail = (client: ReturnType<typeof createQueryClient>, key: string) =>
  act(() =>
    client
      .fetchQuery({ queryKey: [key], queryFn: () => Promise.reject(unauthenticated()), retry: false })
      .catch(() => undefined),
  );

describe('SessionEndedToast', () => {
  afterEach(() => resetSessionEndedAnnouncements());

  it('stays silent on a signed-out first visit (the sign-in page)', async () => {
    resetSessionEndedAnnouncements();
    const client = mount();
    await act(() =>
      client
        .fetchQuery({ queryKey: queryKeys.me(), queryFn: () => Promise.reject(unauthenticated()), retry: false })
        .catch(() => undefined),
    );
    await fail(client, 'projects');
    expect(screen.queryByText(SESSION_ENDED_MESSAGE)).toBeNull();
  });

  it('shows once when a signed-in session ends and goes away when the user signs in again', async () => {
    resetSessionEndedAnnouncements();
    const client = mount();
    let meAnswer: () => Promise<unknown> = () => Promise.resolve({ id: 'u1' });
    await act(() => client.fetchQuery({ queryKey: queryKeys.me(), queryFn: () => meAnswer() }));
    meAnswer = () => Promise.reject(unauthenticated());
    client.setQueryDefaults(queryKeys.me(), { queryFn: () => meAnswer(), retry: false });
    await fail(client, 'projects');
    expect(await screen.findByText(SESSION_ENDED_MESSAGE)).toBeTruthy();
    await act(() => client.refetchQueries({ queryKey: queryKeys.me() }).catch(() => undefined));
    await waitFor(() => expect(client.getQueryState(queryKeys.me())?.status).toBe('error'));
    expect(screen.getByText(SESSION_ENDED_MESSAGE)).toBeTruthy();
    act(() => client.setQueryData(queryKeys.me(), { id: 'u1' })); // what useLogin does on success
    await waitFor(() => expect(screen.queryByText(SESSION_ENDED_MESSAGE)).toBeNull());
  });
});
