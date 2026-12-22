import { render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import type { LinkComponent } from './breadcrumbs';
import { PageHeader } from './page-header';

const trail = [
  { label: 'Import and sync', href: '/import' },
  { label: 'Files', href: '/import/files' },
  { label: 'i128 SD log.xlsx' },
];

describe('PageHeader breadcrumbs', () => {
  it('draws the trail as a nav named Breadcrumb above the title, the last step being this page', () => {
    render(<PageHeader title="i128 SD log.xlsx" breadcrumbs={trail} />);
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    const steps = within(nav).getAllByRole('listitem');
    expect(steps.map((s) => s.textContent)).toEqual(['Import and sync', 'Files', 'i128 SD log.xlsx']);
    expect(within(nav).getByRole('link', { name: 'Files' })).toHaveAttribute('href', '/import/files');
    expect(within(nav).getByText('i128 SD log.xlsx')).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Import and sync' })).not.toHaveAttribute('aria-current');
    expect(nav.compareDocumentPosition(screen.getByRole('heading', { level: 1 }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('marks a linked step flagged current as the page and renders links with the given component', () => {
    const RouterLink: LinkComponent = ({ children, ...rest }) => (
      <a data-router="yes" {...rest}>
        {children}
      </a>
    );
    render(
      <PageHeader
        title="Corrections"
        linkComponent={RouterLink}
        breadcrumbs={[{ label: 'Register', href: '/submittals' }, { label: 'Corrections', href: '/submittals/corrections', current: true }]}
      />,
    );
    const current = screen.getByRole('link', { name: 'Corrections' });
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current).toHaveAttribute('data-router', 'yes');
  });

  it('leaves spacing to the page (no outer margin) and sets the subtitle at 14 px', () => {
    render(<PageHeader title="Register" subtitle="All projects" />);
    const header = screen.getByRole('banner');
    expect(header.className).not.toMatch(/\bmb-\d/);
    expect(screen.getByText('All projects')).toHaveClass('text-sm');
  });

  it('marks no step current when the trail lists only the parent pages (the H1 names the page)', () => {
    render(<PageHeader title="i128 SD log.xlsx" breadcrumbs={trail.slice(0, 2)} />);
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getAllByRole('link')).toHaveLength(2);
    expect(nav.querySelector('[aria-current]')).toBeNull();
  });

  it('has no trail on top-level pages', () => {
    render(<PageHeader title="Dashboard" />);
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});

describe('PageHeader title height', () => {
  const shape = (ui: ReactElement) => {
    const { container, unmount } = render(ui);
    const header = container.querySelector('header') as HTMLElement;
    const row = screen.getByTestId('page-header-title-row');
    const result = { header: header.className, row: row.className, first: header.firstElementChild?.firstElementChild === row };
    unmount();
    return result;
  };

  it('puts the h1 at the same height with and without a subtitle or actions', () => {
    const plain = shape(<PageHeader title="Issues" />);
    const full = shape(<PageHeader title="Import and sync" subtitle="Files and their sync" actions={<button type="button">Upload</button>} />);
    expect(full).toEqual(plain);
    // The title row is first, as tall as the action buttons, and the header does not centre it against a taller side.
    expect(plain.first).toBe(true);
    expect(plain.row.split(' ')).toEqual(expect.arrayContaining(['min-h-11', 'items-center']));
    expect(plain.header.split(' ')).toContain('sm:items-start');
    expect(plain.header).not.toContain('sm:items-center');
  });
});
