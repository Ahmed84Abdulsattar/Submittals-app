import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { apiWrapper, hang } from '@/shared/api/test-api';
import { ProjectMembers } from './project-members';

afterEach(cleanup);

const open = () => fireEvent.click(screen.getByRole('button', { name: 'Choose who can see this project' }));

it('shows that the people are loading instead of an empty picker', () => {
  render(<ProjectMembers projectId="p1" />, { wrapper: apiWrapper({ listUsers: hang }) });
  open();
  expect(screen.getByRole('combobox', { name: /Who can see this project/ }).getAttribute('aria-busy')).toBe('true');
});

it('says so when the people could not be loaded', async () => {
  render(<ProjectMembers projectId="p1" />, { wrapper: apiWrapper({ listUsers: () => Promise.reject(new Error('offline')) }) });
  open();
  expect(await screen.findByText('The people to choose from could not be loaded.', {}, { timeout: 3000 })).toBeTruthy();
});
