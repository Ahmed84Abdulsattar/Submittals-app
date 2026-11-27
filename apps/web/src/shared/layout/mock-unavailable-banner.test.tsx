import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiProvider, MockApiUnavailableError, type ApiClient } from '../api';
import { MockUnavailableBanner } from './mock-unavailable-banner';

afterEach(cleanup);

function renderBanner(health: ApiClient['health']) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={{ health } as ApiClient}>
        <MockUnavailableBanner />
      </ApiProvider>
    </QueryClientProvider>,
  );
}

describe('MockUnavailableBanner', () => {
  it('tells the user to use HTTPS or localhost on an insecure page', async () => {
    renderBanner(() => Promise.reject(new MockApiUnavailableError('INSECURE_CONTEXT')));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Demo mode needs HTTPS or localhost');
    expect(alert.textContent).toContain('http://localhost:3000');
  });

  it('explains a browser without service workers', async () => {
    renderBanner(() => Promise.reject(new MockApiUnavailableError('NO_SERVICE_WORKER')));
    expect((await screen.findByRole('alert')).textContent).toContain('service workers');
  });

  it('stays hidden for other failures', async () => {
    renderBanner(() => Promise.reject(new Error('down')));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
