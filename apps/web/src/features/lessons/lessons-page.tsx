'use client';

import { useCallback, useState } from 'react';
import { Button, EmptyState, Pagination, Reveal, Skeleton } from '@innovo/ui';
import type { Lesson } from '@innovo/contracts';
import { ReportBoundary, ScreenHeader } from '@/shared/project';
import { can, useMe } from '@/shared/session';
import { LessonDialogs } from './components/lesson-dialogs';
import { LessonList } from './components/lesson-list';
import { LessonsToolbar, hasFilters } from './components/lessons-toolbar';
import { PAGE_SIZES, useLessonSearch } from './hooks/use-lesson-search';
import { useLessonSteps } from './hooks/use-lesson-steps';
import { useWaitingCount } from './hooks/use-lessons';
import type { LessonControls, LessonDialog } from './lib/controls';
import type { LessonViewer } from './lib/review';
import { lessonsMessages as m } from './messages';

/** The list's own shape: a date column and three lines per row. */
function ListSkeleton() {
  return (
    <div aria-hidden="true" className="max-w-[45rem] space-y-6">
      {[0, 1, 2].map((i) => (
        <div key={i} className="grid grid-cols-[4rem_1fr] gap-x-4">
          <Skeleton className="h-4 w-10" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

type Search = ReturnType<typeof useLessonSearch>;

interface BodyProps {
  search: Search;
  openId: string | null;
  onToggle: (lesson: Lesson) => void;
  onCollapse: () => void;
  controls: LessonControls;
}

/** Says why the list is empty: a filter hides everything, nothing waits for review, or there is no lesson yet. */
function NoLessons({ filters }: { filters: Search['filters'] }) {
  if (hasFilters(filters))
    return <EmptyState title={m.empty.filteredTitle} description={m.empty.filteredDescription} graphic={false} />;
  if (filters.waiting)
    return <EmptyState title={m.empty.waitingTitle} description={m.empty.waitingDescription} graphic={false} />;
  return <EmptyState title={m.empty.title} description={m.empty.description} graphic={false} />;
}

/** The loaded list with paging, or the empty state. */
function LessonsBody({ search, ...list }: BodyProps) {
  const { lessons, filters, paging } = search;
  const items = lessons.data?.items ?? [];
  if (items.length === 0) return <NoLessons filters={filters} />;
  return (
    <Reveal className="space-y-4">
      <LessonList lessons={items} query={filters.q} {...list} />
      {(lessons.data?.total ?? 0) > Math.min(...PAGE_SIZES) && (
        <Pagination
          page={lessons.data?.page ?? 1}
          pageSize={paging.pageSize}
          total={lessons.data?.total ?? 0}
          pageSizeOptions={PAGE_SIZES}
          onPageChange={search.setPage}
          onPageSizeChange={search.setPageSize}
          className="border-fg/6!"
        />
      )}
    </Reveal>
  );
}

/** Title row; everyone but a viewer writes lessons (`lessons:write`). */
function Header({ canWrite, onNew }: { canWrite: boolean; onNew: () => void }) {
  return (
    <ScreenHeader
      title={m.title}
      projectName={m.subtitle}
      aside={
        canWrite && (
          <Button icon="plus" onClick={onNew}>
            {m.newLesson}
          </Button>
        )
      }
    />
  );
}

/** Who is looking; nothing but reading until the session has loaded. */
function useLessonViewer(): LessonViewer {
  const { me } = useMe();
  return { id: me?.id ?? '', canWrite: can(me, 'lessons:write'), canApprove: can(me, 'lessons:approve') };
}

/**
 * Lessons learned `/lessons`: company-wide (D46, no project filter, field or tag), newest first, read in place. With
 * management review (ADR-0022): everyone but a viewer writes, admins approve or return, approved lessons are locked and
 * take proposed changes.
 */
export function LessonsPage() {
  const viewer = useLessonViewer();
  const search = useLessonSearch();
  const steps = useLessonSteps();
  const waitingCount = useWaitingCount(viewer.canApprove);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<LessonDialog | null>(null);
  const collapse = useCallback(() => setOpenId(null), []);
  const { lessons } = search;
  const controls: LessonControls = { ...steps, viewer, onOpen: (kind, lesson) => setDialog({ kind, lesson }) };
  return (
    <div className="space-y-5">
      <Header canWrite={viewer.canWrite} onNew={() => setDialog({ kind: 'create' })} />
      <LessonsToolbar
        {...{ filters: search.filters, canApprove: viewer.canApprove, waitingCount }}
        onChange={search.change}
        onClear={search.clear}
      />
      <div className="max-w-[45rem]">
        <ReportBoundary
          isLoading={lessons.isPending}
          error={lessons.error}
          onRetry={() => void lessons.refetch()}
          skeleton={<ListSkeleton />}
        >
          <LessonsBody
            {...{ search, openId, controls }}
            onToggle={(l) => setOpenId((id) => (id === l.id ? null : l.id))}
            onCollapse={collapse}
          />
        </ReportBoundary>
      </div>
      <LessonDialogs dialog={dialog} onClose={() => setDialog(null)} onDeleted={collapse} />
    </div>
  );
}
