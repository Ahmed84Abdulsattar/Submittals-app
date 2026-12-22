import { cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ApiClient } from '../api';
import { clickTwice } from '../api/test-click-twice';
import { hang, renderAction, settle } from '../api/test-api';
import { useLogout } from './use-logout';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

afterEach(cleanup);

it('signs out once for a double click: the second request would answer 401 and show a failure', async () => {
  const logout = vi.fn<ApiClient['logout']>(hang);
  clickTwice(renderAction(() => { const m = useLogout(); return () => m.mutate(); }, { logout }));
  await settle();
  expect(logout).toHaveBeenCalledTimes(1);
});
