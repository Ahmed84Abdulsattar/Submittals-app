// @vitest-environment node
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { meOf } from './test-utils';
import { decideAccess } from './access';
import { APP_SECTIONS, isAppRoute, isBareRoute } from './routes';

/** Route folders of src/app that are not screens: the /api forwarder and the container probe. */
const NOT_SCREENS = ['api', 'healthz'];

describe('app sections (the 404 page of an unknown address)', () => {
  it('lists exactly the screen folders of src/app', () => {
    const appDir = fileURLToPath(new URL('../../app', import.meta.url));
    const folders = readdirSync(appDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !NOT_SCREENS.includes(entry.name) && !entry.name.startsWith('('))
      .map((entry) => entry.name)
      .sort();
    expect([...APP_SECTIONS].sort()).toEqual(folders);
  });

  it('knows the dashboard and every path under a screen, not an unknown address', () => {
    expect(isAppRoute('/')).toBe(true);
    expect(isAppRoute('/submittals/corrections')).toBe(true);
    expect(isAppRoute('/projects/i128')).toBe(true);
    expect(isAppRoute('/no-such-page')).toBe(false);
    expect(isAppRoute('/submittalsx')).toBe(false);
  });

  it('shows an unknown address bare and without a session check, signed in or not', () => {
    expect(isBareRoute('/no-such-page')).toBe(true);
    expect(isBareRoute('/login')).toBe(true);
    expect(isBareRoute('/submittals')).toBe(false);
    const signedOut = { me: undefined, isLoading: false, unauthenticated: true };
    expect(decideAccess({ pathname: '/no-such-page', ...signedOut })).toEqual({ kind: 'allow' });
    expect(decideAccess({ pathname: '/submittals', ...signedOut })).toEqual({ kind: 'redirect', to: 'login' });
    const temporary = { me: meOf('VIEWER', { mustChangePassword: true }), isLoading: false, unauthenticated: false };
    expect(decideAccess({ pathname: '/no-such-page', ...temporary })).toEqual({ kind: 'allow' });
  });
});
