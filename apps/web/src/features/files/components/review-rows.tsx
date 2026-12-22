'use client';

import { useMemo, useRef, useState, type RefObject } from 'react';
import { useStableHandler } from '@/shared/react';
import type { ReviewDecision, ReviewRow, ReviewRowPage } from '@innovo/contracts';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Icon,
  SegmentedControl,
  type RowGroup,
  type TableSelection,
} from '@innovo/ui';
import { useDeferredDecisions, type Decision } from '../hooks/use-deferred-decisions';
import { useReviewRows } from '../hooks/use-files';
import { useTriageKeys } from '../hooks/use-triage-keys';
import { groupOf, optimisticCounts, rowLabel, visibleRows } from '../lib/triage';
import { reviewMessages as m } from '../messages';
import { SelectionActions } from './review-actions';
import { reviewColumns } from './review-columns';
import { busyMessageOf } from '@/shared/api';
import { LIST_PAGE_SIZE } from '@/shared/lists';

const TABS: readonly ReviewDecision[] = ['PENDING', 'ACCEPTED', 'REJECTED'];

interface Props {
  /** Rows of this file only (File detail). */
  fileId?: string;
  /** Rows of this project only (project page). */
  projectId?: string;
  /** Card title; `null` leaves it out (the page has its own heading). */
  title?: string | null;
}

function useReviewState(fileId: string | undefined, projectId: string | undefined) {
  const [tab, setTab] = useState<ReviewDecision>('PENDING');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // Another project: its first page, nothing selected. Decisions that can still be undone stay (no remount).
  const [listed, setListed] = useState(projectId);
  if (listed !== projectId) {
    setListed(projectId);
    setPage(1);
    setSelected(new Set());
  }
  const rows = useReviewRows(fileId ?? null, {
    decision: [tab],
    page,
    pageSize: LIST_PAGE_SIZE,
    ...(projectId ? { projectId } : {}),
  });
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const move = (next: ReviewDecision) => {
    setTab(next);
    setPage(1);
    setSelected(new Set());
  };
  return { tab, move, page, setPage, selected, setSelected, toggle, rows };
}

function Tabs({
  tab,
  counts,
  onChange,
}: {
  tab: ReviewDecision;
  counts: ReviewRowPage['counts'] | undefined;
  onChange: (t: ReviewDecision) => void;
}) {
  return (
    <SegmentedControl
      label={m.tabsLabel}
      value={tab}
      onValueChange={(v) => onChange(v as ReviewDecision)}
      options={TABS.map((t) => ({
        value: t,
        label: counts ? `${m.tabs[t]} (${counts[t.toLowerCase() as 'pending']})` : m.tabs[t],
      }))}
    />
  );
}

type State = ReturnType<typeof useReviewState>;

function GroupHeader({
  missing,
  rows,
  decide,
}: {
  missing: string;
  rows: readonly ReviewRow[];
  decide: (rows: readonly ReviewRow[], d: Decision) => void;
}) {
  return (
    <span className="flex flex-wrap items-center justify-between gap-2">
      <span>{m.groupTitle(missing || m.groupNothing, rows.length)}</span>
      <span className="flex gap-2 font-normal">
        <Button
          size="sm"
          variant="secondary"
          aria-label={m.acceptGroupLabel(missing)}
          onClick={() => decide(rows, 'ACCEPTED')}
        >
          {m.acceptGroup}
        </Button>
        <Button
          size="sm"
          variant="tertiary"
          aria-label={m.rejectGroupLabel(missing)}
          onClick={() => decide(rows, 'REJECTED')}
        >
          {m.rejectGroup}
        </Button>
      </span>
    </span>
  );
}

/** One line with a check when nothing waits (v4 §14.3), never a centred empty state inside a table. */
function NoRowsToReview() {
  return (
    <p className="flex items-center gap-2 text-sm">
      <Icon name="check-circle" size={18} />
      {m.allClear}
    </p>
  );
}

const EMPTY: readonly ReviewRow[] = [];

function useTriage(s: State, scope: RefObject<HTMLDivElement | null>) {
  const deferred = useDeferredDecisions();
  const pending = s.tab === 'PENDING';
  const items = s.rows.data?.items ?? EMPTY;
  const rows = useMemo(() => (pending ? visibleRows(items, deferred.hidden) : items), [pending, items, deferred.hidden]);
  const decideRows = useStableHandler((list: readonly ReviewRow[], d: Decision) => {
    deferred.run(list.map((r) => r.id), d, list.length === 1 && list[0] ? rowLabel(list[0]) : m.rowsLabel(list.length));
    s.setSelected((sel) => new Set([...sel].filter((id) => !list.some((r) => r.id === id))));
  });
  const keys = useTriageKeys({ rows, enabled: pending, scope, decide: (r, d) => decideRows([r], d), toggle: s.toggle });
  const counts = s.rows.data ? optimisticCounts(s.rows.data.counts, items, deferred.hidden) : undefined;
  return { pending, rows, decideRows, cursor: keys.cursor, counts };
}

type Triage = ReturnType<typeof useTriage>;

/** The group of every row, built once per list: the members of each group and its header (with Accept / Reject all). */
function useGroups(t: Triage): ((r: ReviewRow) => RowGroup) | undefined {
  const { pending, rows, decideRows } = t;
  return useMemo(() => {
    if (!pending) return undefined;
    const members = new Map<string, ReviewRow[]>();
    for (const r of rows) {
      const id = groupOf(r).id;
      const list = members.get(id);
      if (list) list.push(r);
      else members.set(id, [r]);
    }
    const groups = new Map<string, RowGroup>();
    for (const r of rows) {
      const g = groupOf(r);
      if (!groups.has(g.id)) groups.set(g.id, { id: g.id, label: <GroupHeader missing={g.missing} rows={members.get(g.id) ?? []} decide={decideRows} /> });
    }
    return (r: ReviewRow) => groups.get(groupOf(r).id) ?? { id: groupOf(r).id, label: null };
  }, [pending, rows, decideRows]);
}

const reviewRowId = (r: ReviewRow): string => r.id;

/** The ui DataTable selection: checkboxes, page select-all and the floating bar with Accept / Reject / Clear. */
function selectionOf(s: State, t: Triage): TableSelection<ReviewRow> | undefined {
  if (!t.pending) return undefined;
  const chosen = t.rows.filter((r) => s.selected.has(r.id));
  return {
    selectedIds: chosen.map((r) => r.id),
    onChange: (ids) => s.setSelected(new Set(ids)),
    rowLabel: (r) => m.selectRow(r.ref, r.rowNumber),
    countLabel: m.selectedCount,
    clearLabel: m.clear,
    selectAllLabel: m.selectAll,
    actions: <SelectionActions onDecide={(d) => t.decideRows(chosen, d)} />,
  };
}

function Queue({ s, t, showProject }: { s: State; t: Triage; showProject: boolean }) {
  const groupBy = useGroups(t);
  const { pending, decideRows } = t;
  const columns = useMemo(
    () => reviewColumns({ showProject, decide: pending ? (r: ReviewRow, d: Decision) => decideRows([r], d) : null }),
    [showProject, pending, decideRows],
  );
  if (s.rows.isError) return <ErrorState title={m.error.title} message={busyMessageOf(s.rows.error)} onRetry={() => void s.rows.refetch()} />;
  if (t.pending && !s.rows.isPending && t.rows.length === 0 && s.page === 1) return <NoRowsToReview />;
  return (
    // Edge to edge inside the section card, ending at its bottom edge (audit 2026-11-23: it was a glass card inside a
    // glass card, with a 24 px lip of the outer card under it).
    <div className="-mx-4 -mb-4 sm:-mx-6 sm:-mb-6">
      <DataTable
        surface="none"
        caption={m.caption}
        columns={columns}
        selection={selectionOf(s, t)}
        rows={t.rows}
        getRowId={reviewRowId}
        selectedRowId={t.pending ? t.cursor : null}
        loading={s.rows.isPending}
        empty={<EmptyState title={m.emptyFiltered.title} description={m.emptyFiltered.description} graphic={false} />}
        groupBy={groupBy}
        pagination={{ page: s.page, pageSize: LIST_PAGE_SIZE, total: s.rows.data?.total ?? 0, onPageChange: s.setPage }}
      />
    </div>
  );
}

/**
 * Rows held for review (D33) as a triage queue (v4 §14.3): grouped by what is missing, Accept / Reject per row and per
 * group, `j` / `k` / `a` / `r` / `x` from the keyboard, bulk actions only after a selection. Every decision is
 * optimistic with an Undo toast; the request goes when the toast closes.
 */
export function ReviewRows({ fileId, projectId, title = m.title }: Props) {
  const s = useReviewState(fileId, projectId);
  const scope = useRef<HTMLDivElement>(null);
  const t = useTriage(s, scope);
  const c = t.counts;
  // Nothing held at all: the whole section is the one line with a check (v4 §14.3), no tabs or explanation.
  if (c && t.pending && c.pending + c.accepted + c.rejected === 0) {
    return (
      <Card title={title ?? undefined}>
        <div id="review" ref={scope} className="scroll-mt-24">
          <NoRowsToReview />
        </div>
      </Card>
    );
  }
  return (
    <Card title={title ?? undefined}>
      <div id="review" ref={scope} className="scroll-mt-24 space-y-4">
        {/* The Rows to review page says it once, in its subtitle (D54). */}
        {title !== null && <p className="text-sm text-fg-muted">{m.explain}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs tab={s.tab} counts={t.counts} onChange={s.move} />
          {t.pending && t.rows.length > 0 && <p className="text-xs text-fg-muted">{m.keysHint}</p>}
        </div>
        <Queue s={s} t={t} showProject={fileId === undefined} />
      </div>
    </Card>
  );
}
