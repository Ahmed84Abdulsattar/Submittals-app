'use client';

import { useCallback, useState } from 'react';
import { Button, EmptyState, Pagination, Reveal, Skeleton } from '@innovo/ui';
import type { Lesson } from '@innovo/contracts';
import { ReportBoundary, ScreenHeader } from '@/shared/project';
import { useCan } from '@/shared/session';
import { DeleteLesson } from './components/delete-lesson';
import { LessonForm, type FormTarget } from './components/lesson-form';
import { LessonList } from './components/lesson-list';
import { LessonsToolbar, hasFilters } from './components/lessons-toolbar';
import { PAGE_SIZES, useLessonSearch } from './hooks/use-lesson-search';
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
  canWrite: boolean;
  onEdit: (lesson: Lesson) => void;
  onDelete: (lesson: Lesson) => void;
}

/** The loaded list with paging, or the empty state (which says whether a filter hides everything). */
function LessonsBody({ search, ...list }: BodyProps) {
  const { lessons, filters, paging } = search;
  const items = lessons.data?.items ?? [];
  if (items.length === 0) {
    const filtered = hasFilters(filters);
    return (
      <EmptyState
        title={filtered ? m.empty.filteredTitle : m.empty.title}
        description={filtered ? m.empty.filteredDescription : m.empty.description}
        graphic={false}
      />
    );
  }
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

interface DialogsProps {
  onDeleted: () => void;
  form: [FormTarget | null, (t: FormTarget | null) => void];
  removing: [Lesson | null, (l: Lesson | null) => void];
}

/** Admins only (`lessons:write`): the lesson form and the delete confirm. Reading needs no dialog (read in place). */
function Dialogs({
  onDeleted,
  form: [target, setTarget],
  removing: [removing, setRemoving],
}: DialogsProps) {
  return (
    <>
      <LessonForm target={target} onClose={() => setTarget(null)} />
      <DeleteLesson
        lesson={removing}
        onClose={() => setRemoving(null)}
        onDeleted={() => {
          setRemoving(null);
          onDeleted();
        }}
      />
    </>
  );
}

/** Title row; the New lesson button is for admins only. */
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

/**
 * Lessons learned `/lessons`: company-wide (D46, no project filter, field or tag), newest first, read in place; only
 * admins add, edit and delete.
 */
export function LessonsPage() {
  const canWrite = useCan('lessons:write');
  const search = useLessonSearch();
  const [openId, setOpenId] = useState<string | null>(null);
  const form = useState<FormTarget | null>(null);
  const removing = useState<Lesson | null>(null);
  const collapse = useCallback(() => setOpenId(null), []);
  const { lessons } = search;
  return (
    <div className="space-y-5">
      <Header canWrite={canWrite} onNew={() => form[1]({ kind: 'create' })} />
      <LessonsToolbar filters={search.filters} onChange={search.change} onClear={search.clear} />
      <div className="max-w-[45rem]">
        <ReportBoundary
          isLoading={lessons.isPending}
          error={lessons.error}
          onRetry={() => void lessons.refetch()}
          skeleton={<ListSkeleton />}
        >
          <LessonsBody
            {...{ search, openId, canWrite }}
            onToggle={(l) => setOpenId((id) => (id === l.id ? null : l.id))}
            onCollapse={collapse}
            onEdit={(lesson) => form[1]({ kind: 'edit', lesson })}
            onDelete={removing[1]}
          />
        </ReportBoundary>
      </div>
      {canWrite && <Dialogs onDeleted={collapse} form={form} removing={removing} />}
    </div>
  );
}
