import { cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { hang, renderAction, settle } from '@/shared/api/test-api';
import { useChangePassword, useLogin } from './use-auth';

afterEach(cleanup);

it('signs in once for a double submit', async () => {
  const login = vi.fn<ApiClient['login']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useLogin();
      return () => m.mutate({ email: 'a@innovogroup.com', password: 'secret-123' });
    }, { login }),
  );
  await settle();
  expect(login).toHaveBeenCalledTimes(1);
});

it('changes the password once: a second request would carry the old password and fail', async () => {
  const changePassword = vi.fn<ApiClient['changePassword']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useChangePassword();
      return () => m.mutate({ currentPassword: 'old-secret-1', newPassword: 'new-secret-12' });
    }, { changePassword }),
  );
  await settle();
  expect(changePassword).toHaveBeenCalledTimes(1);
});
