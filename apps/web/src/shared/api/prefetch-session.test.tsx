import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiProvider, usePrefetchSession } from './api-provider';
import { AppProviders } from '../providers/app-providers';
import { useProjects } from '../project/use-projects';
import { apiOf, settle } from './test-api';

vi.mock('next/navigation', () => ({ usePathname: () => '/login', useRouter: () => ({ replace: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Gate({ enabled }: { enabled: boolean }) {
  usePrefetchSession(enabled);
  return <p>page</p>;
}

it('asks for the signed-in user and the project list at once, before any screen asks', async () => {
  const getMe = vi.fn(() => new Promise<never>(() => undefined));
  const listProjects = vi.fn(() => Promise.resolve({ items: [] }));
  render(
    <ApiProvider client={apiOf({ getMe, listProjects })} prefetch>
      <Gate enabled />
    </ApiProvider>,
  );
  // `me` has not answered: the project list does not wait for it.
  await waitFor(() => expect(listProjects).toHaveBeenCalledTimes(1));
  expect(getMe).toHaveBeenCalledTimes(1);
});

it('asks for nothing on the sign-in screens: a signed-out visitor sends no refused requests', async () => {
  const getMe = vi.fn(() => Promise.resolve(undefined as never));
  const listProjects = vi.fn(() => Promise.resolve({ items: [] }));
  render(
    <ApiProvider client={apiOf({ getMe, listProjects })} prefetch>
      <Gate enabled={false} />
    </ApiProvider>,
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(getMe).not.toHaveBeenCalled();
  expect(listProjects).not.toHaveBeenCalled();
});

it('asks nothing with a test client unless told to', async () => {
  const listProjects = vi.fn(() => Promise.resolve({ items: [] }));
  render(
    <ApiProvider client={apiOf({ getMe: () => new Promise<never>(() => undefined), listProjects })}>
      <Gate enabled />
    </ApiProvider>,
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(listProjects).not.toHaveBeenCalled();
});

it('the app providers alone ask the API for nothing', async () => {
  const fetched = vi.fn(() => Promise.reject(new Error('not expected')));
  vi.stubGlobal('fetch', fetched);
  render(<AppProviders>Sign in</AppProviders>);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(fetched).not.toHaveBeenCalled();
});

function ProjectList() {
  usePrefetchSession(true);
  const projects = useProjects();
  return <p>{projects.isSuccess ? 'listed' : 'waiting'}</p>;
}

it('fills the very list the screens read, so the project list is asked once', async () => {
  const listProjects = vi.fn(() => Promise.resolve({ items: [] }));
  render(
    <ApiProvider client={apiOf({ getMe: () => new Promise<never>(() => undefined), getAppConfig: () => new Promise<never>(() => undefined), listProjects })} prefetch>
      <ProjectList />
    </ApiProvider>,
  );
  await screen.findByText('listed');
  await settle();
  expect(listProjects).toHaveBeenCalledTimes(1);
});
