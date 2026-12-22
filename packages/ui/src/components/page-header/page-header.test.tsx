import { render, screen, within } from '@testing-library/react';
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
