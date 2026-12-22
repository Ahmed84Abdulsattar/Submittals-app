'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { SyncRun } from '@innovo/contracts';
import { writeProjectChoice } from '@/shared/filters';
import { useNavigate } from '@/shared/layout';
import { withProjectHref } from '@/shared/navigation';

/** The Upload Excel dialog; a finished import selects its project, and "Open register" goes there. */
export function useUploadFlow(projectId: string | null) {
  const router = useRouter();
  const navigate = useNavigate();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const select = (id: string) => {
    if (id === projectId) return;
    writeProjectChoice(id);
    router.replace(withProjectHref(pathname, id), { scroll: false });
  };
  const imported = (run: SyncRun) => {
    if (run.projectId !== null) select(run.projectId);
  };
  const openProject = (id: string, path: string) => {
    writeProjectChoice(id);
    void navigate(withProjectHref(path, id));
  };
  return { open, setOpen, imported, openProject };
}
