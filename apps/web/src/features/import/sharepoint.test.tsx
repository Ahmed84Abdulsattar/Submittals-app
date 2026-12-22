import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { SharePointStatus } from '@innovo/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { project, projectMethods } from '@/shared/project/test-utils';
import { ADMIN, ENGINEER, attention, renderImport, sharePointOff, sourceFile, spy } from './test-utils';

vi.mock('next/navigation', () => ({ usePathname: () => '/import', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

afterEach(cleanup);

const folders: SharePointStatus['folders'] = [
  { logType: 'SD', path: '/Submittals/SD' },
  { logType: 'MS', path: '/Submittals/MS' },
];
const signedIn: SharePointStatus = {
  enabled: true,
  auth: 'delegated',
  signIn: { state: 'SIGNED_IN', challenge: null },
  account: 'tm@innovogroup.com',
  lastPollAt: '2026-11-16T09:15:00.000Z',
  health: 'OK',
  folders,
};
const challenge = {
  userCode: 'ABCD-1234',
  verificationUri: 'https://microsoft.com/devicelogin',
  expiresInSeconds: 900,
  message: 'x',
};
const pending: SharePointStatus = {
  ...signedIn,
  signIn: { state: 'PENDING', challenge },
  account: null,
};

describe('The project of the Import page', () => {
  const file = sourceFile;
  const projects = [
    { ...project, id: 'materials', sourceFiles: { ...project.sourceFiles, MS: file } },
    { ...project, id: 'drawings', sourceFiles: { ...project.sourceFiles, SD: file } },
  ];
  const show = () => {
    const listSourceFiles = spy({ items: [] });
    renderImport(ADMIN, { ...projectMethods(projects), listSourceFiles, getSharePointStatus: () => Promise.resolve(signedIn) });
    return listSourceFiles;
  };

  it('is the first with a Shop Drawing log until one is chosen', async () => {
    const asked = show();
    await waitFor(() => expect(asked).toHaveBeenCalledWith('drawings'));
    expect(asked).not.toHaveBeenCalledWith('materials');
  });

  it('is the one chosen earlier in this tab', async () => {
    window.sessionStorage.setItem('innovo.project', 'materials');
    const asked = show();
    await waitFor(() => expect(asked).toHaveBeenCalledWith('materials'));
    window.sessionStorage.clear();
  });
});

describe('SharePoint in "Needs your attention"', () => {
  const show = (status: Partial<SharePointStatus>, notices: Parameters<typeof attention>[0] = {}) =>
    renderImport(ADMIN, {
      getSharePointStatus: () => Promise.resolve({ ...signedIn, ...status }),
      getImportAttention: () => Promise.resolve(attention(notices)),
    });

  it('is all clear while the sync runs', async () => {
    show({});
    expect(await screen.findByText('All clear')).toBeTruthy();
  });

  it('says since when SharePoint is not checked', async () => {
    show({ health: 'LATE' });
    expect(await screen.findByRole('region', { name: /^SharePoint not checked since 16 Nov 2026/ })).toBeTruthy();
    expect(screen.queryByText('All clear')).toBeNull();
  });

  it('asks for a sign-in when it is not valid, and says when nothing was checked yet', async () => {
    show({ health: 'SIGN_IN', signIn: { state: 'EXPIRED', challenge: null } });
    expect(await screen.findByRole('region', { name: 'The sign-in to SharePoint is not valid' })).toBeTruthy();
    cleanup();
    show({ health: 'NEVER', lastPollAt: null });
    expect(await screen.findByRole('region', { name: 'SharePoint has not been checked yet' })).toBeTruthy();
  });

  it('names the logs that left their folder, with a link to the file', async () => {
    const file = { id: 'f7', fileName: 'i128 MS Log.xlsx', project: { id: 'p1', code: 'i128', name: 'Project i128' }, logType: 'MS' as const, missingSince: '2026-11-15T08:00:00.000Z' };
    show({}, { missingLogs: 6, missingFiles: [file] });
    expect(await screen.findByText('The log of i128 Materials is no longer in its folder')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'i128 MS Log.xlsx' }).getAttribute('href')).toBe('/import/files/f7');
    expect(screen.getByText('and 5 more')).toBeTruthy();
  });
});

describe('SharePoint connection panel', () => {
  it('is for administrators only', async () => {
    const getSharePointStatus = vi.fn(() => Promise.resolve(signedIn));
    renderImport(ENGINEER, { getSharePointStatus });
    await screen.findByRole('heading', { name: 'Import and sync' });
    expect(screen.queryByText('SharePoint connection')).toBeNull();
    expect(getSharePointStatus).not.toHaveBeenCalled();
  });

  it('says calmly that sync is off, as one status row of its own section (D54)', async () => {
    renderImport(ADMIN, { getSharePointStatus: () => Promise.resolve(sharePointOff) });
    const line = await screen.findByText('SharePoint sync is off. Manual upload is the fallback.');
    const section = screen.getByRole('heading', { level: 2, name: 'SharePoint connection' }).closest('section') ?? document.body;
    expect(section.contains(line)).toBe(true);
    expect(line.getAttribute('role')).toBe('status');
    expect(screen.queryByRole('button', { name: 'Check now' })).toBeNull();
  });

  it('shows the account, last check and watched folders', async () => {
    renderImport(ADMIN, { getSharePointStatus: () => Promise.resolve(signedIn) });
    expect(await screen.findByText('tm@innovogroup.com')).toBeTruthy();
    expect(screen.getByText('Signed in')).toBeTruthy();
    expect(screen.getByText('/Submittals/SD')).toBeTruthy();
    expect(screen.getByText('/Submittals/MS')).toBeTruthy();
  });

  it('starts the device-code sign-in and shows the code, link and countdown', async () => {
    let current: SharePointStatus = { ...signedIn, signIn: { state: 'SIGNED_OUT', challenge: null }, account: null };
    const startSharePointSignIn = vi.fn(() => {
      current = pending;
      return Promise.resolve(challenge);
    });
    renderImport(ADMIN, { getSharePointStatus: () => Promise.resolve(current), startSharePointSignIn });
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in to SharePoint' }));
    expect(await screen.findByText('ABCD-1234')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open sign-in page' }).getAttribute('href')).toBe(
      'https://microsoft.com/devicelogin',
    );
    expect(screen.getByRole('timer').textContent).toContain('Expires in 15:00');
    expect(screen.getByRole('button', { name: 'Check now' }).hasAttribute('disabled')).toBe(true);
  });

  it('copies the code', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderImport(ADMIN, { getSharePointStatus: () => Promise.resolve(pending) });
    fireEvent.click(await screen.findByRole('button', { name: 'Copy code' }));
    expect(writeText).toHaveBeenCalledWith('ABCD-1234');
    expect(await screen.findByText('Code copied')).toBeTruthy();
  });

  it('checks now: accepted, toast, status refreshed', async () => {
    const pollSharePoint = spy({ status: 'accepted' as const });
    const getSharePointStatus = vi.fn(() => Promise.resolve(signedIn));
    renderImport(ADMIN, { getSharePointStatus, pollSharePoint });
    fireEvent.click(await screen.findByRole('button', { name: 'Check now' }));
    expect(await screen.findByText('Checking SharePoint…')).toBeTruthy();
    await waitFor(() => expect(pollSharePoint).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(getSharePointStatus.mock.calls.length).toBeGreaterThan(1));
  });

  it('keeps its card with a loading block while the connection is read', async () => {
    renderImport(ADMIN, { getSharePointStatus: () => new Promise<never>(() => undefined) });
    expect(await screen.findByRole('status', { name: 'Loading the SharePoint connection' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'SharePoint connection' })).toBeTruthy();
  });

  it('does not start a sign-in while a check runs, nor a check while a sign-in starts', async () => {
    renderImport(ADMIN, { getSharePointStatus: () => Promise.resolve(signedIn), pollSharePoint: () => new Promise<never>(() => undefined) });
    fireEvent.click(await screen.findByRole('button', { name: 'Check now' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in again' })).toHaveProperty('disabled', true));
    cleanup();
    renderImport(ADMIN, { getSharePointStatus: () => Promise.resolve(signedIn), startSharePointSignIn: () => new Promise<never>(() => undefined) });
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check now' })).toHaveProperty('disabled', true));
  });

  it('says so when the check fails', async () => {
    renderImport(ADMIN, {
      getSharePointStatus: () => Promise.resolve(signedIn),
      pollSharePoint: () => Promise.reject(new Error('x')),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Check now' }));
    expect(await screen.findByText('SharePoint could not be checked. Sign in again or try later.')).toBeTruthy();
  });
});
