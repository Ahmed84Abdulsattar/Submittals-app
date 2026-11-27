import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './components/button/button';
import { IconButton } from './components/button/icon-button';
import { TextLink } from './components/button/text-link';
import { Card } from './components/card/card';
import { DataTable } from './components/data-table/data-table';
import { Disclosure } from './components/disclosure/disclosure';
import { Skeleton } from './components/feedback/spinner';
import { Input } from './components/input/input';
import { KpiTile } from './components/kpi-tile/kpi-tile';
import { Reveal } from './components/reveal/reveal';
import { SegmentedControl } from './components/segmented-control/segmented-control';
import { Select } from './components/select/select';

const meta = {
  title: 'Foundations/States (v2.2)',
  parameters: { layout: 'padded', a11y: { test: 'error' } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Row({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid items-center gap-3 sm:grid-cols-[9rem_1fr]">
      <p className="text-sm font-medium text-fg-muted">{name}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

/** Focus is forced on the first button by script (it shows the 2 px ring with 2 px offset); hover and press are live. */
function FocusedButton() {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus({ focusVisible: true } as FocusOptions);
  }, []);
  return (
    <Button ref={ref} variant="secondary">
      Focus-visible
    </Button>
  );
}

/**
 * Rest, hover, pressed, focus and disabled for every control (section 10.3 of v2-direction.md). Hover the controls
 * for the +6 % fill, press them for the 0.97 scale, Tab for the focus ring. Use the Theme toolbar for dark.
 */
export const Controls: Story = {
  render: () => (
    <div className="grid gap-6">
      <Row name="Primary">
        <Button>Rest</Button>
        <Button disabled>Disabled</Button>
      </Row>
      <Row name="Secondary">
        <Button variant="secondary">Rest</Button>
        <FocusedButton />
        <Button variant="secondary" disabled>
          Disabled
        </Button>
      </Row>
      <Row name="Tertiary (chevron)">
        <Button variant="tertiary">Show all (35)</Button>
        <Button variant="tertiary" icon="filter">
          With icon
        </Button>
        <Button variant="tertiary" disabled>
          Disabled
        </Button>
      </Row>
      <Row name="Icon button">
        <IconButton icon="table" label="Show as table" />
        <IconButton icon="table" label="Selected" pressed />
        <IconButton icon="table" label="Disabled" disabled />
      </Row>
      <Row name="Link">
        <TextLink href="#x">All files</TextLink>
        <TextLink inline href="#x">
          Inline, underlined at rest
        </TextLink>
      </Row>
      <Row name="Segmented">
        <SegmentedControl
          label="Log"
          showLabel
          info="Which submittal log to show"
          defaultValue="sd"
          options={[
            { value: 'sd', label: 'Shop drawings' },
            { value: 'ms', label: 'Material' },
            { value: 'x', label: 'Disabled', disabled: true },
          ]}
        />
      </Row>
      <Row name="Fields">
        <Input label="Search" placeholder="e.g. SC-05-MT-067" layout="inline" hint="Free text" />
        <Select label="Project" layout="inline" options={[{ value: 'a', label: 'i128' }]} />
        <Input label="Disabled" disabled layout="inline" />
      </Row>
      <Row name="Disclosure">
        <Disclosure title="Manual upload (fallback)">Upload a file by hand.</Disclosure>
      </Row>
    </div>
  ),
};

/** Clickable card and tile: arrow-up-right at rest, lift 2 px and the raised shadow on hover, 0.98 press. */
export const ClickableCards: Story = {
  render: () => (
    <div className="grid gap-6 sm:grid-cols-3">
      <Card title="Plain card" description="Glare only">
        No click action.
      </Card>
      <Card title="Lesson card" description="Opens the lesson" interactive href="#lesson">
        Interactive link card.
      </Card>
      <KpiTile label="Approved" rate={0.712} count={1207} base={1695} href="#register" />
    </div>
  ),
};

/** Table with both sort arrows always visible and a chevron column on clickable rows. */
export const Table: Story = {
  render: () => (
    <DataTable
      caption="Demo"
      columns={[
        { id: 'a', header: 'Reference', sortable: true, cell: (r: { a: string }) => r.a },
        { id: 'b', header: 'Status', cell: (r: { b: string }) => r.b },
      ]}
      rows={[
        { a: 'SD-001', b: 'A' },
        { a: 'SD-002', b: 'UR' },
      ]}
      getRowId={(r) => r.a}
      sort={{ columnId: 'a', direction: 'asc' }}
      onRowClick={() => undefined}
    />
  ),
};

/** Cards rise 12 px and fade (450 ms spring, 50 ms stagger) the first time they are 20 % in view, once. */
export const Entrance: Story = {
  render: () => (
    <div className="grid gap-6 sm:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Reveal key={i} index={i} className="h-full">
          <Card title={`Card ${i + 1}`}>Reveal index {i}</Card>
        </Reveal>
      ))}
    </div>
  ),
};

/** Placeholder blocks in the final shapes; the shimmer shows only after 200 ms. */
export const Loading: Story = {
  render: () => (
    <Card title="Loading">
      <div className="grid gap-3">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-24 w-full" />
      </div>
    </Card>
  ),
};
