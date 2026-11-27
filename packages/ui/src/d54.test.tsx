import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CheckboxGroup } from './components/checkbox-group/checkbox-group';
import { PageHeader } from './components/page-header/page-header';
import { PhotoFacts } from './components/project-photo/photo-facts';
import { CropPreview } from './components/project-photo/photo-previews';
import { ProjectHero } from './components/project-photo/project-hero';
import { ProgressChart } from './charts/progress-chart';

/** Design drop 2 (D54): the leftovers of the drop-1 audit in packages/ui. */
describe('PageHeader meta slot', () => {
  it('puts a chip beside the h1, in the same row, before the actions', () => {
    render(
      <PageHeader
        title="Tower Residences"
        meta={<span>Active</span>}
        actions={<button type="button">Archive</button>}
      />,
    );
    const h1 = screen.getByRole('heading', { level: 1, name: 'Tower Residences' });
    const meta = screen.getByTestId('page-header-meta');
    expect(meta).toHaveTextContent('Active');
    expect(h1.parentElement).toBe(meta.parentElement);
    expect(screen.getByRole('button', { name: 'Archive' })).toBeInTheDocument();
  });

  it('renders no meta wrapper without a meta', () => {
    render(<PageHeader title="Users" />);
    expect(screen.queryByTestId('page-header-meta')).toBeNull();
  });
});

describe('CheckboxGroup flat variant', () => {
  const props = {
    legend: 'Members',
    options: [
      { value: 'a', label: 'Amira' },
      { value: 'b', label: 'Bilal' },
    ],
    value: ['a'],
    onChange: () => undefined,
  };

  it('boxed (default) keeps the field border; flat has none', () => {
    const { rerender } = render(<CheckboxGroup {...props} />);
    const grid = () => screen.getByRole('group', { name: 'Members' }).querySelector('[data-variant]');
    expect(grid()).toHaveAttribute('data-variant', 'boxed');
    expect(grid()).toHaveClass('border');
    rerender(<CheckboxGroup {...props} variant="flat" />);
    expect(grid()).toHaveAttribute('data-variant', 'flat');
    expect(grid()).not.toHaveClass('border');
    expect(grid()).not.toHaveClass('bg-field');
  });

  it('flat still marks an error with a start rule, not colour alone', () => {
    render(<CheckboxGroup {...props} variant="flat" error="Pick one" />);
    const grid = screen.getByRole('group', { name: 'Members' }).querySelector('[data-variant]');
    expect(grid).toHaveClass('border-s-2');
    expect(screen.getByText('Pick one')).toBeInTheDocument();
  });
});

describe('CropPreview caption action', () => {
  const crop = { url: '/p.jpg', focal: { x: 50, y: 50 }, code: 'i128', title: 'Tower Residences' };

  it('puts the caption and the action on one row', () => {
    render(<CropPreview crop="desktop" {...crop} captionAction={<button type="button">Change photo</button>} />);
    const caption = screen.getByText('Dashboard banner').closest('figcaption') as HTMLElement;
    expect(caption).toHaveClass('ui-photo-caption-row');
    expect(within(caption).getByRole('button', { name: 'Change photo' })).toBeInTheDocument();
  });

  it('keeps the plain caption without an action', () => {
    render(<CropPreview crop="phone" {...crop} caption="On a phone" />);
    const caption = screen.getByText('On a phone').closest('figcaption') as HTMLElement;
    expect(caption).not.toHaveClass('ui-photo-caption-row');
  });
});

describe('PhotoFacts in the banner', () => {
  it('is a labelled region inside the ProjectHero with label + value pairs', () => {
    render(
      <ProjectHero
        photoUrl={null}
        code="i128"
        title="Tower Residences"
        subtitle={
          <>
            Meridian · <strong>Shop Drawings</strong>
          </>
        }
        facts={
          <PhotoFacts
            label="Project facts"
            facts={[
              { id: 'review', label: 'Review days', value: 'Rev 0 14 · Resub 7' },
              { id: 'target', label: 'Rejection target', value: '10%', testId: 'target' },
            ]}
          />
        }
      />,
    );
    const banner = screen.getByRole('heading', { level: 1 }).closest('header') as HTMLElement;
    const facts = within(banner).getByRole('region', { name: 'Project facts' });
    expect(within(facts).getByText('Rev 0 14 · Resub 7')).toBeInTheDocument();
    expect(within(facts).getByTestId('target')).toHaveTextContent('Rejection target10%');
    expect(banner.querySelector('.ui-photo-subtitle strong')).toHaveTextContent('Shop Drawings');
  });
});

describe('ProgressChart external axis', () => {
  const data = [
    { label: 'Sep 26', submitted: 2, approved: 1, rate: 0.5 },
    { label: 'Oct 26', submitted: 3, approved: 2, rate: 0.6 },
  ];
  const series = {
    bars: [{ key: 'submitted', label: 'Submitted', color: 'shopDrawings' as const }],
    line: { key: 'rate', label: 'Cumulative approval', color: 'shopDrawings' as const },
  };

  it('renders the axis inside the card, outside the plot image, inset to the plot columns', () => {
    render(
      <ProgressChart
        title="Monthly progress"
        description="Every revision."
        data={data}
        {...series}
        axis={<div role="radiogroup" aria-label="Pick a month" />}
      />,
    );
    const axis = screen.getByRole('radiogroup', { name: 'Pick a month' });
    expect(axis.closest('figure')).not.toBeNull();
    expect(axis.closest('[role="img"]')).toBeNull();
    expect(axis.parentElement).toHaveClass('ps-12', 'pe-4');
  });
});

describe('threeLetterMonth', () => {
  it('writes September as "Sep" like every other month', async () => {
    const { threeLetterMonth, formatDate } = await import('./lib/format');
    expect(threeLetterMonth('Sept 26')).toBe('Sep 26');
    expect(threeLetterMonth('September 2026')).toBe('September 2026');
    expect(formatDate('2026-09-21')).toBe('21 Sep 2026');
  });
});

describe('Tag without an icon (D54, Issues status)', () => {
  it('renders a plain neutral text tag', async () => {
    const { Tag } = await import('./components/tags/tag');
    const { container } = render(<Tag tone="neutral">In progress</Tag>);
    expect(screen.getByText('In progress')).toBeInTheDocument();
    expect(container.querySelector('svg')).toBeNull();
  });
});

describe('FilterRow grow group (D54, Register 1440 overflow)', () => {
  it('floors the end group at its own min-content, so it wraps as a unit instead of overflowing', async () => {
    const { FilterRow } = await import('./components/filters/filter-bar');
    const { container } = render(
      <FilterRow trailingAt="grow" trailing={<button type="button">Filters</button>}>
        <span>Project</span>
      </FilterRow>,
    );
    const group = container.querySelector('[data-filter-end="grow"]') as HTMLElement;
    expect(group).toHaveClass('min-w-min', 'flex-1');
    expect(group).not.toHaveClass('min-w-80');
  });
});
