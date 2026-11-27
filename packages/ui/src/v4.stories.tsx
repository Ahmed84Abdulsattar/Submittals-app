import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from './components/button/button';
import { Card } from './components/card/card';
import { DataTable } from './components/data-table/data-table';
import { EmptyLine, EmptyState } from './components/empty-state/empty-state';
import { ChartSkeleton, LedgerSkeleton } from './components/feedback/skeleton-layouts';
import { CountOf, Figure } from './components/figure/figure';
import { LifecycleTrack } from './components/lifecycle-track/lifecycle-track';
import { Modal } from './components/modal/modal';
import { RevisionRibbon } from './components/revision-ribbon/revision-ribbon';
import { TitleBlock } from './components/title-block/title-block';
import { ToastProvider, useToast } from './components/toast/toast-provider';
import { PercentBarChart } from './charts/percent-bar-chart';
import { StatusLensProvider, useLensTrigger } from './lib/status-lens';

const meta = { title: 'v4/Craft', parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** Digits in fixed slots: the width never jitters while the value rolls. Click to change it. */
export const Figures: Story = {
  render: function Render() {
    const [v, setV] = useState(0.563);
    return (
      <div className="flex flex-col items-start gap-4">
        <span className="text-ledger font-semibold">
          <Figure value={v} format="percent" animate="roll" unitClassName="text-[0.45em] text-fg-muted" />
        </span>
        <Figure value={1240} animate="tween" />
        <Figure value={-3} format="delta" />
        <CountOf value={71} base={126} />
        <Button variant="secondary" onClick={() => setV((x) => (x > 0.5 ? 0.098 : 0.873))}>
          Change value
        </Button>
      </div>
    );
  },
};

export const TitleBlockStory: Story = {
  name: 'Title block',
  render: () => (
    <TitleBlock
      overline="Project"
      code="i128"
      title="Tower Residences"
      cells={[
        { label: 'Review days', value: 'Rev 0 14 · Resub 7' },
        { label: 'Rejection target', value: '10%' },
        { label: 'Excel saved', value: 'SD 19 Oct 09:00 · MS 19 Oct 09:00' },
      ]}
      actions={<Button variant="secondary">Settings</Button>}
    />
  ),
};

export const RibbonAndTrack: Story = {
  name: 'Revision ribbon and lifecycle track',
  render: function Render() {
    const [at, setAt] = useState('use');
    const revisions = [
      { rev: '0', code: 'C', description: 'Revise and resubmit', days: 21 },
      { rev: '1', code: 'B', description: 'Approved as noted', days: 9, latest: true },
    ];
    return (
      <div className="flex max-w-xl flex-col gap-8">
        <RevisionRibbon label="Revisions of ARC-0023" revisions={revisions} />
        <RevisionRibbon label="Revisions" orientation="vertical" revisions={revisions} />
        <LifecycleTrack
          label="Life of MAT-log.xlsx"
          current={at}
          nodes={[
            { id: 'up', label: 'Uploaded', time: '19 Oct 09:00' },
            { id: 'read', label: 'Read', time: '19 Oct 09:00' },
            { id: 'use', label: 'In use', time: '19 Oct 09:01' },
            { id: 'undone', label: 'Undone' },
          ]}
        />
        <Button variant="secondary" onClick={() => setAt((x) => (x === 'use' ? 'undone' : 'use'))}>
          Undo import
        </Button>
      </div>
    );
  },
};

export const EmptyStates: Story = {
  render: () => (
    <div className="flex max-w-2xl flex-col gap-6">
      <Card flush>
        <EmptyState
          title="No submittals match these filters"
          action={<Button variant="secondary">Clear filters</Button>}
          secondaryAction={<Button variant="tertiary">Show all 24</Button>}
        />
      </Card>
      <EmptyLine>No rows to review · every row was read</EmptyLine>
    </div>
  ),
};

export const Skeletons: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      <LedgerSkeleton />
      <ChartSkeleton kind="bars" height={200} />
      <ChartSkeleton kind="rows" height={160} />
      <DataTable caption="Loading" columns={[{ id: 'a', header: 'Ref', cell: () => '' }]} rows={[]} getRowId={() => ''} loading />
    </div>
  ),
};

function LensChip({ codes }: { codes: string[] }) {
  return (
    <button type="button" className="ui-focus ui-press rounded-full bg-tint px-3 py-1" {...useLensTrigger(codes)}>
      {codes.join(' · ')}
    </button>
  );
}

/** Hover a letter or a segment: every chart dims the other statuses to 24 %. Click pins, Esc unpins. */
export const StatusLens: Story = {
  render: () => (
    <StatusLensProvider>
      <div className="mb-3 flex gap-2">
        <LensChip codes={['A', 'B']} />
        <LensChip codes={['C', 'D']} />
      </div>
      <PercentBarChart
        title="Status by discipline"
        description="Latest revisions, excludes S and X"
        series={[
          { key: 'ab', label: 'Approved', color: 'approved', code: 'A·B' },
          { key: 'cd', label: 'Revise / rejected', color: 'rejected', code: 'C·D' },
          { key: 'ur', label: 'Under review', color: 'underReview', code: 'UR' },
        ]}
        data={[
          { label: 'Architecture', total: 40, ab: 0.6, cd: 0.15, ur: 0.25 },
          { label: 'Structure', total: 22, ab: 0.4, cd: 0.3, ur: 0.3 },
        ]}
      />
    </StatusLensProvider>
  ),
};

function OverlayDemo() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex gap-3">
      <Button magnetic onClick={() => setOpen(true)}>
        Upload Excel
      </Button>
      <Button
        variant="secondary"
        onClick={() => toast.show({ title: 'Accepted MAR!34', action: { label: 'Undo', onClick: () => undefined } })}
      >
        Show undo toast
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Upload a log">
        The panel grows out of the button; its opacity lands before the scale, so nothing shows through.
      </Modal>
    </div>
  );
}

export const Overlays: Story = {
  render: () => (
    <ToastProvider>
      <OverlayDemo />
    </ToastProvider>
  ),
};
