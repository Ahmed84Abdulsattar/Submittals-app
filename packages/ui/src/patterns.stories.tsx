import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { BarChart } from './charts/bar-chart';
import { Button } from './components/button/button';
import { DataTable } from './components/data-table/data-table';
import { Kbd } from './components/kbd/kbd';
import { Menu } from './components/menu/menu';
import { SegmentedControl } from './components/segmented-control/segmented-control';
import { Input } from './components/input/input';
import { ToastProvider } from './components/toast/toast-provider';
import { TypeToArm } from './components/type-to-arm/type-to-arm';
import { useUndoableAction } from './components/toast/use-undoable-action';

const meta = { title: 'Patterns/Admin and lists', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** One highlight slides between items; arrows, Home / End and first letters move. */
export const MenuWithSlidingHighlight: Story = {
  render: () => (
    <Menu
      label="More"
      items={[
        { id: 'download', label: 'Download', icon: 'download', onSelect: () => undefined },
        { id: 'history', label: 'Show history', icon: 'history', onSelect: () => undefined, shortcut: 'g f' },
        { id: 'delete', label: 'Delete file', icon: 'ban', tone: 'danger', onSelect: () => undefined },
      ]}
    />
  ),
};

interface ReviewRow {
  id: string;
  ref: string;
  missing: string;
}
const reviewRows: ReviewRow[] = [
  { id: 'MAR!34', ref: 'ARC-0023', missing: 'Date submitted' },
  { id: 'MAR!35', ref: 'ARC-0024', missing: 'Date submitted' },
  { id: 'MAR!41', ref: 'STR-0002', missing: 'Status text' },
];

/** The action bar appears only after a selection; `x` on a focused row toggles it. */
export const TableSelectionBar: Story = {
  render: function Render() {
    const [ids, setIds] = useState<string[]>([]);
    return (
      <DataTable<ReviewRow>
        caption="Rows to review"
        rows={reviewRows}
        getRowId={(r) => r.id}
        onRowClick={() => undefined}
        columns={[
          { id: 'row', header: 'Row', cell: (r) => r.id },
          { id: 'ref', header: 'Ref', cell: (r) => r.ref },
          { id: 'missing', header: 'Missing', cell: (r) => r.missing },
        ]}
        selection={{
          selectedIds: ids,
          onChange: setIds,
          rowLabel: (r) => `Select ${r.id}`,
          actions: (
            <>
              <Button size="sm">Accept</Button>
              <Button size="sm" variant="secondary">
                Reject
              </Button>
            </>
          ),
        }}
      />
    );
  },
};

function UndoDemo() {
  const [disabled, setDisabled] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const run = useUndoableAction();
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm">Palm Court user: {disabled ? 'Disabled' : 'Active'}</p>
      <Button
        variant="secondary"
        disabled={disabled}
        onClick={() =>
          run({
            apply: () => setDisabled(true),
            rollback: () => setDisabled(false),
            commit: () => setLog((l) => [...l, 'request sent']),
            title: 'User disabled',
          })
        }
      >
        Disable user
      </Button>
      <p className="text-caption text-fg-muted">Server log: {log.join(', ') || 'nothing sent'}</p>
    </div>
  );
}

/** Optimistic apply, Undo for 8 s, the request is sent when the toast closes. */
export const UndoableAction: Story = {
  render: () => (
    <ToastProvider>
      <UndoDemo />
    </ToastProvider>
  ),
};

/** fit="content": each segment as wide as its label (Register toolbar at 1440 with the panel open). */
export const SegmentedFitContent: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-3">
      <SegmentedControl label="Log" fit="content" options={[{ value: 'both', label: 'Both' }, { value: 'sd', label: 'Shop drawings' }, { value: 'ms', label: 'Material' }]} />
      <SegmentedControl label="Log" options={[{ value: 'both', label: 'Both' }, { value: 'sd', label: 'Shop drawings' }, { value: 'ms', label: 'Material' }]} />
      <span className="text-sm text-fg-muted">
        Search <Kbd shortcut="/" /> · palette <Kbd shortcut="mod+k" /> · dashboard <Kbd shortcut="g d" />
      </span>
    </div>
  ),
};

/** Bars split at the target: only the part beyond it in the rejected colour; the target line carries its label. */
export const TargetCut: Story = {
  render: () => (
    <div className="max-w-xl">
      <BarChart
        title="Rejection vs target"
        description="Latest revisions, C + D"
        horizontal
        endLabels
        sort="value"
        data={[
          { label: 'i128', rate: 14.2 },
          { label: 'i121', rate: 6.1 },
          { label: 'i130', rate: 10.8 },
          { label: 'i125', rate: 2.4 },
        ]}
        series={[{ key: 'rate', label: 'Rejected', color: 'C' }]}
        target={{ value: 10, label: 'Target 10%' }}
        emphasis={{ above: 'C', below: 'steel' }}
        valueFormatter={(v) => `${v.toFixed(1)}%`}
      />
    </div>
  ),
};

/** Danger zone: the Delete button fills 1 / n per correct character and arms when the code is complete. */
export const TypeToArmDelete: Story = {
  render: function Render() {
    const [typed, setTyped] = useState('');
    return (
      <div className="flex max-w-sm flex-col gap-3">
        <Input label="Type the project code to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <TypeToArm code="i150" typed={typed} onConfirm={() => setTyped('')} />
      </div>
    );
  },
};
