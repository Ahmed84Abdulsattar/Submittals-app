'use client';

import { Icon } from '@innovo/ui';
import { useState } from 'react';
import { navMessages } from './messages';
import { THEME_COOKIE, type Theme } from './preferences';

const shownTheme = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/**
 * "Switch to dark theme" / "Switch to light theme", a row of the user menu. It switches `<html data-theme>` and
 * remembers the choice in a cookie (read by the server, so no flash). Rendered only once the menu is open, so it reads
 * the theme in use from the document.
 */
export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>(shownTheme);
  const toDark = theme === 'light';
  const onClick = () => {
    const next: Theme = toDark ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    setTheme(next);
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className="ui-focus flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-md px-3 text-start text-sm font-medium hover:bg-hover"
    >
      <Icon name="theme" size={16} />
      {toDark ? navMessages.themeToDark : navMessages.themeToLight}
    </button>
  );
}
