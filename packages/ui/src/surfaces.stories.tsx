import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Canvas } from './components/canvas/canvas';
import { RingsMark } from './components/canvas/rings-mark';
import { Button } from './components/button/button';
import { Card } from './components/card/card';
import { FilterPanel } from './components/filters/filter-panel';
import { FilterChips, FilterToggle } from './components/filters/filter-parts';
import { PageHeader } from './components/page-header/page-header';

const meta = { title: 'Foundations/Surfaces', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** The page: canvas, header and a glass card. Switch the Theme toolbar to compare light and dark. */
export const Page: Story = {
  render: () => (
    <div className="min-h-screen p-6">
      <Canvas />
      <PageHeader title="Dashboard" subtitle="All active projects" actions={<Button>Export to Excel</Button>} />
      <Card title="Status split" className="mt-5 max-w-xl">
        <p className="text-sm text-fg-muted">Cards are translucent glass over the coloured canvas.</p>
      </Card>
    </div>
  ),
};

function Panel() {
  const [open, setOpen] = useState(false);
  const [chips, setChips] = useState([
    { id: 'd', label: 'Discipline', value: 'ARC' },
    { id: 'c', label: 'Category', value: 'Cladding' },
    { id: 's', label: 'Status', value: 'B' },
  ]);
  return (
    <div className="p-6">
      <FilterToggle count={chips.length} open={open} onToggle={() => setOpen(!open)} panelId="story-panel" />
      <FilterPanel id="story-panel" open={open} showFooter onClearAll={() => setChips([])} onApply={() => setOpen(false)}>
        <p className="text-sm">Fields go here.</p>
      </FilterPanel>
      <FilterChips chips={chips} onRemove={(id) => setChips(chips.filter((c) => c.id !== id))} onClearAll={() => setChips([])} />
    </div>
  );
}

/** Spring open and close (420 / 260 ms), chips scale in and out and the rest slide into place. Reduced motion is instant. */
export const FiltersPanel: Story = { render: () => <Panel /> };

export const Rings: Story = {
  render: () => (
    <div className="flex items-center gap-8 p-6 text-fg">
      <RingsMark size={160} />
      <RingsMark size={96} />
    </div>
  ),
};
