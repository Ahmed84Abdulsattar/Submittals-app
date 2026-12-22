import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ErrorState } from './error-state';
import { Skeleton, Spinner } from './spinner';

describe('Spinner and Skeleton', () => {
  it('announces a named status', () => {
    render(<Spinner label="Loading register" />);
    expect(screen.getByRole('status', { name: 'Loading register' })).toBeInTheDocument();
  });

  it('can be silent when a parent already announces loading', () => {
    render(<Spinner label="" />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keeps turning under reduced motion (not opted into the reduced-motion stop rule)', () => {
    const { container } = render(<Spinner />);
    const ring = container.firstElementChild as HTMLElement;
    expect(ring).not.toHaveClass('ui-motion');
    expect(ring.style.animation).toContain('ui-spin');
  });

  it('hides skeleton blocks from assistive tech', () => {
    const { container } = render(<Skeleton className="h-4 w-8" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('ErrorState', () => {
  it('is announced as an alert with message and retry', async () => {
    const onRetry = vi.fn();
    render(<ErrorState message="Could not load" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('keeps technical details collapsed behind a summary', () => {
    render(<ErrorState details="HTTP 500" />);
    expect(screen.getByText('Details')).toBeInTheDocument();
    expect(screen.getByText('HTTP 500').closest('details')).not.toHaveAttribute('open');
  });
});
