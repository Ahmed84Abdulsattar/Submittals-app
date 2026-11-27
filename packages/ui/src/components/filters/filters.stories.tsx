import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { DatePicker } from '../date-picker/date-picker';
import { Input } from '../input/input';
import { Select } from '../select/select';
import { FilterBar } from './filter-bar';

const meta = { title: 'Components/FilterBar', parameters: { layout: 'padded' } } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const projects = [
  { value: 'i128', label: 'i128 Dubai Police Academy' },
  { value: 'i130', label: 'i130 Tower B' },
];
const disciplines = [
  { value: 'ARC', label: 'Architecture' },
  { value: 'STR', label: 'Structure' },
];

function Demo({ preset }: { preset: Record<string, string> }) {
  const [filters, setFilters] = useState(preset);
  const [project, setProject] = useState('i128');
  const [from, setFrom] = useState('');
  const chips = Object.entries(filters).map(([id, value]) => ({ id, label: id, value }));
  const set = (id: string) => (value: string) =>
    setFilters((f) =>
      value
        ? { ...f, [id]: value }
        : Object.fromEntries(Object.entries(f).filter(([k]) => k !== id)),
    );
  return (
    <FilterBar
      primary={
        <>
          <Select
            label="Project"
            value={project}
            onChange={(e) => setProject(e.target.value)}
            options={projects}
          />
          <DatePicker label="From" value={from} onChange={setFrom} />
        </>
      }
      count={chips.length}
      chips={chips}
      onRemoveChip={(id) => set(id)('')}
      onClearAll={() => setFilters({})}
      panel={
        <>
          <Select
            label="Discipline"
            placeholder="All"
            value={filters.Discipline ?? ''}
            onChange={(e) => set('Discipline')(e.target.value)}
            options={disciplines}
          />
          <Input
            label="Subcontractor"
            value={filters.Subcontractor ?? ''}
            onChange={(e) => set('Subcontractor')(e.target.value)}
          />
        </>
      }
    />
  );
}

/** Project and Date stay visible; the rest sit behind "Filters (n)". Active filters are removable chips. */
export const WithActiveFilters: Story = {
  render: () => <Demo preset={{ Discipline: 'ARC', Subcontractor: 'Al Futtaim' }} />,
};

export const NoFilters: Story = { render: () => <Demo preset={{}} /> };
