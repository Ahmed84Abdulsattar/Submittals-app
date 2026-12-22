import { cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { hang, renderAction, settle } from '@/shared/api/test-api';
import { useUpdateUser } from './use-users';

afterEach(cleanup);

it('changes an account once for a double click on Disable', async () => {
  const updateUser = vi.fn<ApiClient['updateUser']>(hang);
  clickTwice(
    renderAction(() => {
      const m = useUpdateUser();
      return () => m.mutate({ userId: 'u2', input: { status: 'DISABLED' } });
    }, { updateUser }),
  );
  await settle();
  expect(updateUser).toHaveBeenCalledTimes(1);
});
