import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EmptyState } from './empty-state';

describe('EmptyState', () => {
  it('shows title, description and action', () => {
    render(
      <EmptyState
        title="Nothing here"
        description="Add one"
        action={<button type="button">Add</button>}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Nothing here' })).toBeInTheDocument();
    expect(screen.getByText('Add one')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });

  it('draws ten decorative circles hidden from assistive tech', () => {
    const { container } = render(<EmptyState title="Empty" />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg?.querySelectorAll('circle')).toHaveLength(10);
  });

  it('shows only one concentric-circle graphic at a time', () => {
    const { container } = render(
      <>
        <EmptyState title="First" />
        <EmptyState title="Second" />
      </>,
    );
    expect(container.querySelectorAll('svg')).toHaveLength(1);
  });

  it('can omit the graphic', () => {
    const { container } = render(<EmptyState title="Empty" graphic={false} />);
    expect(container.querySelector('svg')).toBeNull();
  });
});
