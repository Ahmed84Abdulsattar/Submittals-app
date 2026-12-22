import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { meOf, renderWithSession } from '../session/test-utils';
import { UserMenu } from './user-menu';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ replace }) }));

afterEach(() => {
  cleanup();
  replace.mockReset();
});

describe('UserMenu', () => {
  it('shows the name, then change password and log out in a menu', async () => {
    const logout = vi.fn(() => Promise.resolve());
    renderWithSession(<UserMenu />, { getMe: () => Promise.resolve(meOf('ADMIN')), logout });
    const button = await screen.findByRole('button', { name: 'Amira Admin, Administrator, account menu' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(screen.getByRole('link', { name: 'Change password' }).getAttribute('href')).toBe('/change-password');
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    expect(logout).toHaveBeenCalled();
  });

  it('names, once, the time zone the times of the app are written in', async () => {
    renderWithSession(<UserMenu />, { getMe: () => Promise.resolve(meOf('ADMIN')) });
    expect(screen.queryByText('Times in Dubai')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /account menu$/ }));
    expect(screen.getByTestId('time-zone').textContent).toBe('Times in Dubai');
  });

  it('shows the initials of the first and last name in a solid avatar', async () => {
    renderWithSession(<UserMenu />, { getMe: () => Promise.resolve(meOf('ADMIN')) });
    const avatar = await screen.findByTestId('user-avatar');
    // Drawn by CSS from data-initials, so the button's visible label is the name and role (WCAG 2.5.3).
    expect(avatar.dataset.initials).toBe('AA');
    expect(avatar.className).toContain('before:content-[attr(data-initials)]');
    expect(avatar.textContent).toBe('');
    // Aqua on the slate panel and top bar (brand pairing); slate on slate would hide it.
    expect(avatar.className).toContain('bg-aqua');
    expect(avatar.className).not.toContain('bg-primary');
    expect(avatar.className).not.toContain('text-primary');
  });

  it('says so when signing out fails and stays on the page', async () => {
    renderWithSession(<UserMenu />, { getMe: () => Promise.resolve(meOf('VIEWER')), logout: () => Promise.reject(new Error('x')) });
    fireEvent.click(await screen.findByRole('button', { name: /Amira Admin/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect((await screen.findByRole('alert')).textContent).toContain('could not be signed out');
    expect(replace).not.toHaveBeenCalled();
  });

  it('holds the theme switch: it changes the page theme, remembers it in a cookie and offers the way back', async () => {
    renderWithSession(<UserMenu />, { getMe: () => Promise.resolve(meOf('VIEWER')) });
    fireEvent.click(await screen.findByRole('button', { name: /Amira Admin/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark theme' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.cookie).toContain('innovo.theme=dark');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.cookie).toContain('innovo.theme=light');
    document.cookie = 'innovo.theme=; path=/; max-age=0';
    delete document.documentElement.dataset.theme;
  });

  it('closes on Escape', async () => {
    renderWithSession(<UserMenu />, { getMe: () => Promise.resolve(meOf('VIEWER')) });
    fireEvent.click(await screen.findByRole('button', { name: /Amira Admin/ }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  });
});
