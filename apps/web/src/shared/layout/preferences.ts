/** Cookie names and parsers for the saved panel state and theme. No 'use client': the root layout reads them on the server. */
export const NAV_COOKIE = 'innovo.nav';
export type NavPreference = 'expanded' | 'collapsed';
export const THEME_COOKIE = 'innovo.theme';
export type Theme = 'light' | 'dark';

export const parseNavPreference = (value: string | undefined | null): NavPreference =>
  value === 'collapsed' ? 'collapsed' : 'expanded';

export const parseTheme = (value: string | undefined | null): Theme => (value === 'dark' ? 'dark' : 'light');
